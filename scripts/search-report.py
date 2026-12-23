"""Summarize two comparable Search Console CSV exports without uploading search terms."""
import argparse
import csv
from pathlib import Path
from decimal import Decimal

def load(file):
    with file.open(encoding='utf-8-sig',newline='') as handle:
        rows = csv.DictReader(handle)
        if not rows.fieldnames or not {'Clicks','Impressions','Position'}.issubset(rows.fieldnames):
            raise SystemExit(f'Use an English Search Console Pages or Queries CSV for {file}')
        key = rows.fieldnames[0]
        if not any(term in key.lower() for term in ['page','quer']):
            raise SystemExit(f'Expected a Pages or Queries export for {file}')
        def number(s):
            return Decimal(s.replace(',','').strip())
        return key, {row[key]:(int(number(row['Clicks'])), int(number(row['Impressions'])), number(row['Position'])) for row in rows}

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('previous',type=Path)
    cli.add_argument('current',type=Path)
    args = cli.parse_args()
    key, before = load(args.previous)
    current_key, after = load(args.current)
    if key != current_key:
        raise SystemExit('Compare the same export type for both weeks.')
    rows = []
    for name in set(before)|set(after):
        old, old_views, old_pos = before.get(name,(0,0,None))
        clicks, views, pos = after.get(name,(0,0,None))
        ctr = f'{100*clicks/views:.2f}%' if views else '—'
        shift = f'{old_pos-pos:+.1f}' if old_pos is not None and pos is not None else '—'
        rows.append((views, name, clicks, ctr, clicks-old, views-old_views, pos, shift))
    print(f'# Weekly search review · {key}\n')
    print('Sorted by current impressions. Positive position change means an improvement. Deltas reflect exported rows only. Absent rows may be omitted by the platform.\n')
    print(f'| {key} | Clicks | Impressions | CTR | Click change | Impression change | Position | Position change |')
    print('|---|---:|---:|---:|---:|---:|---:|---:|')
    for views, name, clicks, ctr, change, delta, pos, shift in sorted(rows,reverse=True)[:100]:
        clean = name.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;').replace('|','&#124;').replace('\n',' ')
        print(f'| {clean} | {clicks} | {views} | {ctr} | {change:+} | {delta:+} | {pos or "—"} | {shift} |')

if __name__=='__main__':
    main()

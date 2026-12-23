// Monetary aggregates are integer cents. Confirmed profit is attributed to order date.
// Account-wide expenses reduce overall profit without arbitrary vendor allocation.
export function accruals(rules, from, to) {
  const list=[];
  for (const item of rules) {
    const start=item.expense_date, end=item.end_date && item.end_date<to ? item.end_date : to;
    if(!item.monthly){
      if(start>=from && start<=end)list.push({...item,date:start});
      continue;
    }
    const day=Number(start.slice(8));
    const cursor=new Date((start>from?start:from).slice(0,7)+'-01T00:00:00Z');
    while(cursor.toISOString().slice(0,10)<=end){
      const next=new Date(cursor);
      next.setUTCMonth(next.getUTCMonth()+1);
      const days=new Date(next.getTime()-86400000).getUTCDate();
      const date=cursor.toISOString().slice(0,8)+String(Math.min(day,days)).padStart(2,'0');
      if(date>=from && date<=end)list.push({...item,date});
      cursor.setTime(next.getTime());
    }
  }
  return list;
}

export async function finance(db,{from,to}) {
  const [expenses, series, balances, unmatched, rules]= (await db.batch([
    db.prepare('SELECT * FROM expenses WHERE expense_date<=? AND (end_date IS NULL OR end_date>=?)').bind(to.slice(0,10),from.slice(0,10)),
    db.prepare(`SELECT vendor,substr(created_at,1,10) AS day, SUM(round(commission_usd*100)) AS amount
      FROM current_orders WHERE status IN ('approved','paid') AND created_at BETWEEN ? AND ?
      GROUP BY vendor,day ORDER BY day`).bind(from,to),
    db.prepare(`SELECT vendor,SUM(amount) AS amount FROM (
      SELECT vendor, round(commission_usd*100) AS amount FROM current_orders WHERE status IN ('approved','paid')
      UNION ALL SELECT vendor,-round(amount_usd*100) FROM payouts
    ) GROUP BY vendor`),
    db.prepare(`SELECT vendor,COUNT(*) AS n, SUM(round(amount_usd*100)) AS amount
      FROM payouts p WHERE NOT EXISTS (SELECT 1 FROM payout_matches m WHERE m.payout_id=p.id)
      AND created_at BETWEEN ? AND ? GROUP BY vendor`).bind(from,to),
    db.prepare('SELECT * FROM expenses ORDER BY id DESC LIMIT 100')
  ])).map(r=>r.results);
  const costs=accruals(expenses,from.slice(0,10),to.slice(0,10));
  const byDay=new Map(),byVendor=new Map();
  function add(day,vendor,gain,cost){
    const row=byDay.get(day)||{day,gain:0,cost:0};
    row.gain+=gain;row.cost+=cost;byDay.set(day,row);
    byVendor.set(vendor,(byVendor.get(vendor)||0)+cost);
  }
  for(const s of series)add(s.day,s.vendor,s.amount,0);
  for(const e of costs)add(e.date,e.vendor,0,e.amount_cents);
  return {
    costs:byVendor, balances:new Map(balances.map(v=>[v.vendor,v.amount])), rules,
    unmatched:new Map(unmatched.map(u=>[u.vendor,u])),
    series:[...byDay.values()].sort((a,b)=>a.day.localeCompare(b.day)).map(x=>({
      day:x.day,confirmed:x.gain/100,expenses:x.cost/100,profit:(x.gain-x.cost)/100
    }))
  };
}

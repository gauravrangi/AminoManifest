// Run against a clean release checkout. Never ship private payment or commission notes.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {validateDraft} from '../src/vendor-manager.js';
import assert from 'node:assert/strict';
const edits=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert(Array.isArray(edits)&&edits.length,'No partner edits');
const file='AminoAuditor-Draft-10/assets/catalog.js';
const backup='scripts/paused-partners.json';
const catalog=readFileSync(file,'utf8');
const {products,vendors,offersBySize}=runInNewContext(catalog+'\n;({products,vendors,offersBySize})');
const paused=existsSync(backup)?JSON.parse(readFileSync(backup,'utf8')):[];
for(const {vendor,offers} of paused){vendors.push(vendor);offersBySize.push(...offers)}
const hidden=new Set(paused.map(x=>x.vendor.id));
for(const raw of edits){
  const change=validateDraft(raw);
  const v=vendors.find(v=>v.slug===change.slug);
  assert(v,'Unknown catalog vendor');
  if(change.status==='live')hidden.delete(v.id);else hidden.add(v.id);
  const reset=v.affiliate_code!==change.code||v.store_url!==change.link;
  if(reset||v.buyer_discount_pct!==change.discount)delete v.coupon_check;
  Object.assign(v,{affiliate_code:change.code,store_url:change.link,buyer_discount_pct:change.discount,status:change.status});
  for(const row of change.offers){
    const q=offersBySize.find(x=>x.product===row.product&&x.vendor===v.id&&x.size===row.size);
    assert(q,'Catalog changed. Export the latest version.');
    const today=new Date().toISOString().slice(0,10);
    const before=q.note==='Backorder'?'backorder':q.state;
    if(before!==row.state)q.stock_checked=today;
    if(q.cents!==row.cents){
      q.stock_checked??=q.reviewed||'2026-12-20';
      q.reviewed=today;
    }
    q.cents=row.cents;q.state=row.state==='out'?'out':'listed';
    if(q.note==='Backorder')delete q.note;
    if(row.state==='backorder')q.note='Backorder';
    if(reset&&q.direct&&v.slug!=='peeps-and-peps'){
      const u=new URL(q.order_url);
      const key=['aff','ref'].find(k=>u.searchParams.has(k));
      if(key){u.searchParams.set(key,change.code);q.order_url=u.href}
      else q.direct=false;
    }
    if(!q.direct&&q.state==='listed'){q.direct=false;q.order_url=v.store_url}
  }
}
const live=vendors.filter(v=>!hidden.has(v.id)),offers=offersBySize.filter(q=>!hidden.has(q.vendor));
assert(products.every(p=>offers.some(q=>p.key===q.product)),'Cannot remove the last package of a compound without a catalog review.');
const section=(name,rows)=>'const '+name+'=[\n'+rows.map(x=>' '+JSON.stringify(x)).join(',\n')+'\n];\n';
const next=section('products',products)+section('vendors',live)+section('offersBySize',offers);
try{
  writeFileSync(file,next);
  for(const script of ['audit-catalog','generate','build-manager'])execFileSync(process.execPath,['scripts/'+script+'.mjs'],{stdio:'inherit'});
  writeFileSync(backup,JSON.stringify(vendors.filter(v=>hidden.has(v.id)).map(v=>({vendor:v,offers:offersBySize.filter(q=>q.vendor===v.id)})),null,2)+'\n');
}catch(err){
  writeFileSync(file,catalog);
  for(const script of ['generate','build-manager'])execFileSync(process.execPath,['scripts/'+script+'.mjs']);
  throw err;
}

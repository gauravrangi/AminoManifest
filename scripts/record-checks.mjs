// Import dated observations from editorial review. No requests to vendors.
// Use --apply to regenerate the catalog after reviewing a dry run.
import {readFileSync,writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function review(raw,records,today,snapshot){
 const {products,vendors,offersBySize}=runInNewContext(raw+'\n;({products,vendors,offersBySize})');
 assert(Array.isArray(records)&&records.length,'Provide an array of observations.');
 let updated=0;
 for(const row of records){
  const {vendor,field,checked,value}=row;
  const v=vendors.find(x=>x.slug===vendor);
  assert(v&&['price','stock','coupon'].includes(field),'Unknown vendor or check');
  assert(typeof row.success==='boolean','Each check needs a success flag');
  if(!row.success)continue;
  assert(date(checked)&&checked<=today,'Use a real observation date');
  if(field==='coupon'){
   assert(row.code===v.affiliate_code&&checked>=(v.coupon_check?.checked||snapshot),'Wrong code or older check');
   assert(['checkout','vendor','invalid','expired','issue'].includes(value),'Unknown coupon outcome');
   if(row.expires!=null)assert(date(row.expires)&&row.expires>=checked,'Invalid end date');
   if(['checkout','vendor'].includes(value)){
    assert(Number.isInteger(row.rate)&&row.rate===v.buyer_discount_pct,'Review the current rate in the catalog before verification.');
   }
   const oldExpiry=v.coupon_check?.expires;
   v.coupon_check={state:value,checked};
   if(row.expires)v.coupon_check.expires=row.expires;
   if(value==='issue'&&oldExpiry)v.coupon_check.expires=oldExpiry;
  }else{
   const q=offersBySize.find(x=>x.vendor===v.id&&x.product===row.product&&x.size===row.size);
   assert(q,'No matching vendor, product and package');
   if(field==='price'){
    assert(checked>=(q.reviewed||snapshot)&&Number.isSafeInteger(value)&&value>0,'Stale or invalid price');
    q.stock_checked??=q.reviewed||snapshot;
    q.cents=value;q.reviewed=checked;
   }else{
    assert(checked>=(q.stock_checked||q.reviewed||snapshot)&&['out','listed','backorder'].includes(value),'Stale or invalid stock');
    q.stock_checked=checked;
    q.state=value==='out'?'out':'listed';
    if(q.note==='Backorder')delete q.note;
    if(value==='backorder'){
     assert(!q.note,'Review existing package terms before assigning backorder');
     q.note='Backorder';
    }
    if(q.state==='listed'&&!q.order_url){q.order_url=v.store_url;q.direct=false}
   }
  }
  updated++;
 }
 const section=(name,rows)=>'const '+name+'=[\n'+rows.map(x=>' '+JSON.stringify(x)).join(',\n')+'\n];\n';
 return {updated,output:updated?section('products',products)+section('vendors',vendors)+section('offersBySize',offersBySize):raw};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file='AminoAuditor-Draft-10/assets/catalog.js';
 const raw=readFileSync(file,'utf8'),records=JSON.parse(readFileSync(process.argv[2],'utf8'));
 const batch=review(raw,records,new Date().toISOString().slice(0,10),JSON.parse(readFileSync('scripts/config.json')).catalogDate);
 console.log(batch.updated+' successful observations, '+(records.length-batch.updated)+' skipped.');
 if(process.argv.includes('--apply')&&batch.updated){
  const rebuild=()=>{for(const job of ['audit-catalog','generate','build-manager'])execFileSync(process.execPath,['scripts/'+job+'.mjs'],{stdio:'inherit'})};
  try{writeFileSync(file,batch.output);rebuild()}
  catch(err){writeFileSync(file,raw);rebuild();throw err}
 }else console.log('Catalog unchanged.');
}

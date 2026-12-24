// Local consistency audit. No partner requests or live price verification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const file=p=>fs.readFileSync(new URL('../AminoAuditor-Draft-10/assets/'+p,import.meta.url),'utf8');
const {products,vendors,offersBySize:offers,priceBreakdown}=vm.runInNewContext(
  file('catalog.js')+'\n'+file('pricing.js')+'\n;({products,vendors,offersBySize,priceBreakdown})');
const seen=new Set(),rows=[];
const productByKey=new Map(products.map(p=>[p.key,p]));
const byId=new Map(vendors.map(v=>[v.id,v]));
assert.equal(byId.size,vendors.length);
assert.equal(productByKey.size,products.length);
assert.equal(new Set(vendors.map(v=>v.slug)).size,vendors.length);
const checked=(vendor,href)=>{
  const u=new URL(href), store=new URL(vendor.store_url);
  assert(u.protocol==='https:'&&!u.username&&!u.password&&!u.port,href);
  assert.equal(u.hostname,store.hostname);
  const code=vendor.affiliate_code;
  assert(code && !/gaur/i.test(code),vendor.slug);
  const value=vendor.slug==='peeps-and-peps'?'192':code;
  const tags=['ref','aff'].flatMap(k=>u.searchParams.getAll(k));
  if(tags.length){
    assert.equal(tags.length,1,href);assert.equal(tags[0].toUpperCase(),value.toUpperCase(),href);
  }else{
    assert.match(u.pathname,/^\/(r|p|ref|aff)\/[a-z0-9-]+\/?$/i);
    assert.equal(u.pathname.split('/')[2].toUpperCase(),value.toUpperCase(),href);
  }
  if(vendor.slug==='origin-research')assert.equal(u.searchParams.get('ref'),code);
  if(vendor.slug==='bench-grade-peptides')assert.equal(u.pathname,'/r/'+code);
};
for(const v of vendors){
  assert.equal(v.status,'live');
  checked(v,v.store_url);
  assert(offers.some(o=>o.vendor===v.id));
}
for(const q of offers){
  const key=[q.vendor,q.product,q.size].join('/');
  assert(!seen.has(key),'Duplicate '+key);seen.add(key);
  const v=byId.get(q.vendor),p=productByKey.get(q.product);
  assert(p&&v,key);
  assert(p.mg.map(n=>n+' mg').includes(q.size)||(q.product==='ghk-cu'&&['30 mL','60 mL'].includes(q.size)),key);
  assert(['listed','out'].includes(q.state)&&Number.isSafeInteger(q.cents)&&q.cents>0,key);
  if(q.state==='listed')checked(v,q.order_url||v.store_url);
  if(q.direct)assert(q.order_url,key);
  if(v.slug==='peeps-and-peps'){
    assert.equal(q.single_vial,true);
    assert.equal(v.first_single_pct,30);assert.equal(v.buyer_discount_pct,10);
  }
  const calc=(first,subtotal=q.cents)=>priceBreakdown(q,v,first,subtotal).est;
  const blocked=priceBreakdown(q,v).check.blocked;
  const expected=pct=>q.state==='out'||blocked||pct==null?null:Math.floor((q.cents*(100-pct)+50)/100);
  assert.equal(calc(false),expected(v.discount_first_only?0:v.buyer_discount_pct),key);
  if(v.slug==='bench-grade-peptides'){
    assert.equal(v.automatic,true);assert.equal(v.over_cents,20000);
    assert.equal(calc(true,20000),expected(0));assert.equal(calc(true,20001),expected(10));
    assert.equal(calc(false,20001),expected(0));
  }
  const rate=v.over_cents&&q.cents<=v.over_cents?0:(v.first_single_pct??v.buyer_discount_pct);
  assert.equal(calc(true),expected(rate),key);
  rows.push([v.name,p.name,q.size,q.state,(q.cents/100).toFixed(2),v.affiliate_code,
    ...[true,false].map(first=>calc(first)==null?'':(calc(first)/100).toFixed(2)),
    q.state==='out'?'Disabled':q.direct?'Product':'Store',q.order_url||v.store_url,q.reviewed||'2026-12-20',q.stock_checked||q.reviewed||'2026-12-20',priceBreakdown(q,v).check.text,'','']);
}
assert.equal(new Set(offers.map(o=>o.product)).size,products.length);
if(process.argv.includes('--csv')){
  const header=['Vendor','Compound','Size','Snapshot status','List USD','Code','First order USD (one item)','Repeat USD','Destination','Affiliate URL','Price snapshot','Availability snapshot','Discount evidence','Current price USD','Reviewer notes'];
  const cell=v=>'"'+String(v).replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"';
  console.log([header,...rows.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1]))].map(row=>row.map(cell).join(',')).join('\r\n'));
}else{
  console.log('Catalog calculations and destination formats passed. This command does not fetch prices.');
  console.table({vendors:vendors.length,products:products.length,offers:offers.length,
    listed:rows.filter(r=>r[3]==='listed').length,sold_out:rows.filter(r=>r[3]==='out').length,
    unknown_rate:rows.filter(r=>r[3]==='listed'&&!r[7]).length,product_links:rows.filter(r=>r[8]==='Product').length,
    store_links:rows.filter(r=>r[8]==='Store').length});
}

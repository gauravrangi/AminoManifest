import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {review} from '../scripts/record-checks.mjs';
const raw=readFileSync('AminoAuditor-Draft-10/assets/catalog.js','utf8');
const prices=readFileSync('AminoAuditor-Draft-10/assets/pricing.js','utf8');
const observation={vendor:'ouralus',product:'tb-500',size:'10 mg',checked:'2026-12-24',success:true};
const change=(...a)=>review(raw,a.map(item=>({...observation,...item})),'2026-12-24','2026-12-20').output;
const read=src=>vm.runInNewContext(src+'\n'+prices+'\n;({q:offersBySize.find(x=>x.product==="tb-500"&&x.size==="10 mg"&&x.vendor===4),v:vendors.find(x=>x.id===4),priceBreakdown,couponInfo})');
test('Failed observations leave all previous data unchanged',()=>{
 assert.equal(change(...['coupon','price','stock'].map(field=>({field,success:false}))),raw);
});
test('A fresh price leaves stock, code and referral unchanged',()=>{
 const orig=read(raw),{q,v}=read(change({field:'price',value:4600}));
 assert.equal(q.stock_checked,orig.q.reviewed);assert.equal(q.reviewed,observation.checked);
 assert.equal(q.cents,4600);assert.equal(q.order_url,orig.q.order_url);assert.equal(v.coupon_check,undefined);
});
test('An availability-only change keeps the original price date',()=>{
 const {q}=read(change({field:'stock',value:'out'}));
 assert.equal(q.reviewed,read(raw).q.reviewed);assert.equal(q.stock_checked,observation.checked);assert.equal(q.state,'out');
});
test('Coupon observations are date-specific and checked against their vendor',()=>{
 const row={field:'coupon',code:'AUDIT',rate:25,value:'checkout',expires:'2026-12-25'};
 const {q,v,couponInfo,priceBreakdown}=read(change(row));
 assert.equal(q.reviewed,read(raw).q.reviewed);
 assert.equal(couponInfo(v,'2026-12-25').blocked,false);
 assert.equal(couponInfo(v,'2026-12-26').blocked,true);
 assert.equal(priceBreakdown(q,{...v,coupon_check:{state:'invalid'}}).est,null);
 assert.throws(()=>change({...row,code:'AUDITOR'}));assert.throws(()=>change({...row,rate:55}));
 assert.throws(()=>change({...row,checked:'2026-12-30'}));
});

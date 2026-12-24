// Local editorial worksheet. Group equal package sizes. Do not infer checkout acceptance.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const root=new URL('../AminoAuditor-Draft-10/assets/',import.meta.url);
const load=name=>readFileSync(new URL(name,root),'utf8');
const {offersBySize,priceBreakdown,vendors,products}=runInNewContext(load('catalog.js')+'\n'+load('pricing.js')+'\n;({offersBySize,priceBreakdown,vendors,products})');
const date=process.argv[2]||offersBySize.map(q=>q.reviewed||'').sort().at(-1);
if(!/^\d{4}-\d\d-\d\d$/.test(date))throw Error('Use a review date in YYYY-MM-DD format.');
const groups=new Map();
for(const q of offersBySize){
  if(q.reviewed!==date||q.state!=='listed'||/backorder|bogo|pair/i.test(q.note||''))continue;
  const v=vendors.find(x=>x.id===q.vendor);
  if(!v||v.status!=='live'||v.buyer_discount_pct==null||priceBreakdown(q,v).check.blocked)continue;
  const name=products.find(p=>p.key===q.product).name;
  const k=name+' · '+q.size;
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push([q.cents,priceBreakdown(q,v,false).est,priceBreakdown(q,v,true).est]);
}
const rows=[...groups].filter(([,g])=>g.length>1);
function changes(g,scenario){
  const min=i=>Math.min(...g.map(r=>r[i]));
  const winners=i=>g.map((r,n)=>r[i]===min(i)?n:-1).filter(n=>n>=0);
  const list=winners(0),after=winners(scenario);
  if(list.length!==1||after.length!==1)return 'Tie';
  return list[0]===after[0]?'Same':'Changed';
}
console.log('# Price comparison worksheet · '+date+'\n');
console.log('Internal review only. List-price leader compared with the modeled leader for one package before shipping and tax. Excludes old or unreviewed prices, unknown discounts, sold-out offers, backorders and BOGO pairs. Ties are reported separately. No checkout or discount was tested.\n');
console.log(rows.length+' groups with two or more eligible listings. '+rows.reduce((a,[,g])=>a+g.length,0)+' offers in those groups.\n');
console.log('| Compound and package | Offers | Repeat order | First order |\n|---|---:|---|---|');
for(const [k,g] of rows.sort(([x],[y])=>x.localeCompare(y)))console.log('| '+k+' | '+g.length+' | '+changes(g,1)+' | '+changes(g,2)+' |');

// Staged changes use a public allowlist projection. Private terms never enter site HTML.
import {snapshot} from './catalog-data.js';
const states=['live','pending_review','awaiting_signature'];
const fields=['slug','status','code','link','discount','offers'];
function requireValue(ok,msg){if(!ok)throw new Error(msg)}
function clean(t,limit){
  requireValue(typeof t==='string'&&t.length<=limit&&!/[\u0000-\u0008]/.test(t),'Invalid or oversized text.');
  return t.trim();
}
export const releaseFields=v=>Object.fromEntries(fields.map(k=>[k,v[k]]));
export function validateDraft(d){
  requireValue(d && typeof d==="object","Invalid partner data.");
  const base=snapshot.find(v=>v.slug===d.slug);
  requireValue(base && states.includes(d.status),'Choose a known partner and status.');
  const code=clean(d.code,36),link=clean(d.link,1500);
  requireValue(/^[A-Za-z0-9_-]{2,36}$/.test(code)&&!/gaur/i.test(code),'Invalid affiliate code.');
  let url;
  try{url=new URL(link)}catch{throw new Error('Invalid store URL.')}
  const original=new URL(base.link);
  const host=x=>x.hostname.replace(/^www\./,'');
  requireValue(!/[\s\\<>"']/.test(link)&&url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&host(original)===host(url),'Use the approved HTTPS store domain.');
  const tracking=[...url.searchParams.getAll('aff'),...url.searchParams.getAll('ref')];
  const ref=tracking.length===1?tracking[0]:!tracking.length?url.pathname.match(/^\/(?:r|p|ref|aff)\/([\w-]+)\/?$/)?.[1]:'';
  requireValue(ref?.toUpperCase()===(d.slug==='peeps-and-peps'?'192':code.toUpperCase()),'Store referral must match the code or tracked partner ID.');
  if(d.slug==='origin-research')requireValue(url.searchParams.get('ref')===code,'Origin needs the ref query parameter.');
  if(d.slug==='bench-grade-peptides')requireValue(url.pathname==='/r/'+code,'Bench Grade needs its automatic referral link.');
  const discount=d.discount;
  requireValue(discount===null || Number.isInteger(discount)&&discount>=0&&discount<100,'Use a whole discount percentage or leave it blank.');
  if(['bench-grade-peptides','peeps-and-peps'].includes(d.slug))requireValue(discount===10,'The published conditional terms require 10%.');
  requireValue(Array.isArray(d.offers)&&d.offers.length===base.offers.length,'Listing set changed. Reload the vendor.');
  const offers=d.offers.map((x,i)=>{
    const o=base.offers[i];
    requireValue(x && x.product===o.product&&x.size===o.size&&Number.isSafeInteger(x.cents)&&x.cents>0&&x.cents<=99999999,'Check the package and amount.');
    requireValue(['listed','backorder','out'].includes(x.state),'Choose stock status.');
    return {product:o.product,size:o.size,cents:x.cents,state:x.state};
  });
  return {slug:d.slug,status:d.status,code,link,discount,offers,commission:clean(d.commission??'',900),payout:clean(d.payout??'',900)};
}
export async function manager(db,exportOnly=false){
  const [items,terms]=await db.batch([
    db.prepare('SELECT * FROM vendor_drafts ORDER BY slug'),
    db.prepare('SELECT * FROM vendor_terms')
  ]);
  const drafts=new Map(items.results.map(r=>[r.slug,r]));
  const rows=snapshot.map(seed=>{
    const draft=drafts.get(seed.slug);
    const data=draft?JSON.parse(draft.payload):{...seed,...terms.results.find(t=>t.slug===seed.slug)};
    return {...data,name:seed.name,version:draft?.version||0,updated:draft?.updated_at||null};
  });
  return exportOnly?rows.filter(r=>r.version).map(releaseFields):rows;
}
export async function saveDraft(db,data){
  const next=validateDraft(data);
  const version=Number(data.version);
  requireValue(Number.isSafeInteger(version)&&version>=0,'Missing draft version.');
  const result=await db.prepare(`INSERT INTO vendor_drafts(slug,version,payload) VALUES (?,1,?)
    ON CONFLICT(slug) DO UPDATE SET payload=excluded.payload,version=vendor_drafts.version+1,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE vendor_drafts.version=?`)
    .bind(next.slug,JSON.stringify(next),version).run();
  return Boolean(result.meta.changes);
}

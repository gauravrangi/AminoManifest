// Rebuild the private seed from the public data while preserving paused partners.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const root=new URL('../',import.meta.url);
const file=new URL('src/catalog-data.js',root);
const {vendors,offersBySize}=runInNewContext(readFileSync(new URL('AminoAuditor-Draft-10/assets/catalog.js',root),'utf8')+'\n;({vendors,offersBySize})');
const previous=existsSync(file)?JSON.parse(readFileSync(file,'utf8').split('export const snapshot=')[1].trim().slice(0,-1)):[];
const list=vendors.map(v=>({name:v.name,slug:v.slug,status:v.status,code:v.affiliate_code,link:v.store_url,
  discount:v.buyer_discount_pct,commission:'',payout:'',
  offers:offersBySize.filter(x=>x.vendor===v.id).map(o=>({product:o.product,size:o.size,cents:o.cents,state:o.note==='Backorder'&&o.state==='listed'?'backorder':o.state}))
}));
for(const record of previous)if(!list.some(x=>x.slug===record.slug))list.push({...record,status:'pending_review'});
const content='// Private admin seed. Generated from the reviewed catalog.\nexport const snapshot='+JSON.stringify(list,null,1)+';\n';
if(process.argv.includes('--check')){
  if(!existsSync(file)||readFileSync(file,'utf8')!==content)throw Error('Run node scripts/build-manager.mjs');
}else writeFileSync(file,content);

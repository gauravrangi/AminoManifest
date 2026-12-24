// Resolve the package before looking up a compound. Never use a blend's total
// weight as the quantity of an ingredient, or a molecular ID as a package.
const catalogSearchEngine=(()=>{
 const clean=s=>String(s).normalize('NFKD').toLowerCase().replace(/β/g,'beta').replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
 const alt={
   'ghk-cu':['copper tripeptide 1','copper peptide','ghkcu'],
   'pt-141':['bremelanotide'],'tb-500':['ac lkktetq','thymosin beta 4 fragment'],
   'cjc-1295':['mod grf 1-29','modified grf 1-29','cjc no dac'],
   'glutathione':['gsh'],'snap-8':['acetyl octapeptide 3'],
   'semaglutide':['sema','glp 1'],'tirzepatide':['tirz','glp 2t','pep t2'],
   'retatrutide':['reta','glp 3rt','r3','ort 3','pep r3'],
   'bpc-tb-5-5':['wolverine','bpc tb','bpc157 tb500'],
   'cjc-ipamorelin':['cjc ipa','cjc1295 ipamorelin']
 };
 const parts={'klow-80':['ghkcu','bpc157','tb500','kpv'],'glow-70':['ghkcu','bpc157','tb500'],'bpc-tb-5-5':['bpc157','tb500'],'cjc-ipamorelin':['cjc1295','ipamorelin']};
 function parse(input,stores){
  const sizes=new Set();
  const raw=input.trim().toLowerCase().replace(/(\d+(?:\.\d+)?)\s*(mg|ml)\b/gi,(_,n,u)=>{
   sizes.add(Number(n)+(u==='mg'?' mg':' mL'));return ' ';
  });
  let term=clean(raw);
  // Whole codes take precedence over prefix matches (AUDIT vs AUDITOR).
  const exact=stores.filter(v=>clean(v.affiliate_code)===term||clean(v.name)===term||clean(v.slug)===term);
  let matches=exact, rest=term;
  if(exact.length)rest='';
  else if(term){
   const keys=new Set(stores.flatMap(v=>[v.affiliate_code,v.name,v.slug].filter(Boolean).map(clean)));
   const full=[...keys].sort((a,b)=>b.length-a.length).find(k=>k.length>=3&&(term.startsWith(k)||term.endsWith(k)));
   if(full){
    matches=stores.filter(v=>[v.affiliate_code,v.name,v.slug].some(x=>clean(x)===full));
    rest=term.startsWith(full)?term.slice(full.length):term.slice(0,-full.length);
   }else if(term.length>=2){
    matches=stores.filter(v=>[v.name,v.slug,v.affiliate_code,new URL(v.store_url).hostname].some(x=>clean(x).includes(term)));
    if(matches.length)rest='';
   }
  }
  return {size:[...sizes][0],conflict:sizes.size>1,term:rest,vendors:matches,ids:matches.length?new Set(matches.map(v=>v.id)):null};
 }
 function match(p,query,detail){
  const {term:t}=query;
  if(!t)return 'main';
  if(t===p.num||t===String(+p.num))return 'main';
  const components=parts[p.key];
  if(components?.some(key=>key===t||(t==='bpc'&&key==='bpc157')))return 'part';
  if([p.name,p.key,...(alt[p.key]||[]),detail].some(s=>clean(s).includes(t)))return 'main';
  return '';
 }
 return {parse,match};
})();

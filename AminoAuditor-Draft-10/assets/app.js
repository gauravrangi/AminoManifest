const images = {"10":"assets/specimen-10.webp","11":"assets/specimen-11.webp","12":"assets/specimen-12.webp","13":"assets/specimen-13.webp","14":"assets/specimen-14.webp","15":"assets/specimen-15.webp","16":"assets/specimen-16.webp","17":"assets/specimen-17.webp","18":"assets/specimen-18.webp","19":"assets/specimen-19.webp","01":"assets/specimen-01.webp","02":"assets/specimen-02.webp","03":"assets/specimen-03.webp","04":"assets/specimen-04.webp","05":"assets/specimen-05.webp","06":"assets/specimen-06.webp","07":"assets/specimen-07.webp","08":"assets/specimen-08.webp","09":"assets/specimen-09.webp"};
function artwork(p){
 const placeholder='<div class="placeholder" aria-hidden="true"><i></i><b>'+p.num+'</b><i></i></div>';
 if(!images[p.num])return placeholder;
 return placeholder+'<div class="specimen-art"><img width="1280" height="720" loading="lazy" decoding="async" alt="'+p.name+' · specimen '+p.num+'" src="'+images[p.num]+'"></div>';
}
document.addEventListener('load',e=>{
 const img=e.target;
 if(img.matches?.('.specimen-art img'))img.classList.add('loaded');
},true);
document.addEventListener('error',e=>{
 const img=e.target;
 if(img.matches?.('.specimen-art img'))img.parentNode.remove();
},true);

const $=id=>document.getElementById(id);
const researchNotes=JSON.parse($('aa-notes')?.textContent || '{}');

const vendorById=new Map(vendors.map(v=>[v.id,v]));
const stores=vendors.map(v=>v.name);
// Documentation is keyed independently of pricing, rank and affiliate code.
function documentation(){
 const reports=new Map(), directories=new Map();
 function allowed(id,url,report=false){
  if(typeof url!=='string')return false;
  try{
   const host=new URL(vendorById.get(id).store_url).hostname.replace(/^www\./,'');
   const u=new URL(url);
   if(report && id===1 && /^https:\/\/mistraldiagnostics\.com\/coa\/\d+$/.test(url))return true;
   return u.protocol==='https:' && !u.username && !u.password && !u.port && !u.search && !u.hash &&
    u.href===url && u.pathname!=='/' && (u.hostname===host || u.hostname==='www.'+host);
  }catch{return false}
 }
 let data;
 try{ data=JSON.parse($('aa-coas')?.textContent || '{}') }catch{ data={} }
 for(const [id,url] of Object.entries(data?.directories||{})){
  if(allowed(+id,url))directories.set(+id,url);
 }
 for(const row of Array.isArray(data?.reports)?data.reports:[]){
  if(row && allowed(row.vendor,row.url,true))reports.set(documentKey(row),row);
 }
 return {reports,directories};
}
function documentKey(o){return [o.vendor,o.product,o.size].join('|')}
const coa=documentation();
const reportFor=o=>coa.reports.get(documentKey(o));
const documentText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function reportLink(p,o,report,label='View COA'){
 const url=report?.url || coa.directories.get(o.vendor);
 if(!url)return '';
 // A direct laboratory record is a citation. Vendor-hosted reports use the same
 // allowlisted redirect as the other store links in the dossier.
 const lab=url.startsWith('https://mistraldiagnostics.com/coa/');
 const href=lab?documentText(url):trackedVendor(url,o.slug,p,'dossier');
 const name=label+' for '+o.store+(report?' · '+p.name+' '+pack(p)+(report.lot?' · lot '+report.lot:''):'');
 return '<a class="coaLink" href="'+href+'" target="_blank" rel="noopener noreferrer nofollow" aria-label="'+documentText(name)+'">'+label+' <span aria-hidden="true">↗</span></a>';
}
function coaShortcut(p){
 const n=offersBySize.filter(o=>o.product===p.key && o.size===pack(p) && reportFor(o)).length;
 const title='Certificates of analysis for '+p.name+' '+pack(p)+' · '+n+' linked '+(n===1?'report':'reports');
 const label=n?(n===1?'1 COA':'All '+n+' COAs'):'COA lookup';
 return '<button type="button" class="coaButton" title="All vendors for this size, including sold-out offers" aria-controls="offers" aria-haspopup="dialog" data-coa="'+p.i+'" aria-label="'+documentText(title)+'">'+label+'</button>';
}



const details=['Copper tripeptide-1','Thymosin β4 (17–23) · Ac-LKKTETQ','Modified GRF (1–29)','Growth hormone secretagogue','GHRH (1–29)','Mitochondrial-derived peptide','Bremelanotide','Tuftsin analogue','ACTH (4–7) analogue','Acetyl octapeptide-3','Lys–Pro–Val','Glutamyl–cysteinyl–glycine','GLP-1 analogue','GIP / GLP-1 receptor agonist','GIP / GLP-1 / glucagon receptor agonist','GHK-Cu + BPC-157 + TB-500 + KPV','GHK-Cu + BPC-157 + TB-500','BPC-157 + TB-500 blend','CJC-1295 + ipamorelin blend'];

const returning=new Set();let saved=new Set(),only=false,table=false,first=false;
try{saved=new Set(JSON.parse(localStorage.getItem('am-spectrum-02-stars')||'[]'))}catch{}
products.forEach((p,i)=>{p.i=i;p.j=0;p.packs=p.mg.map(m=>m+' mg');if(!i)p.packs.unshift('30 mL','60 mL');if(i===6)p.name='PT-141';
 // Preserve package indices used by saved manifests and share links.
 p.available=p.packs.map((size,j)=>({size,j})).filter(({size})=>offersBySize.some(q=>q.product===p.key&&q.size===size));
 p.initial=p.j=p.packs.indexOf(p.defaultSize);
 if(p.j<0||!offersBySize.some(q=>q.product===p.key&&q.size===p.defaultSize&&q.state==='listed')){
  p.initial=p.j=p.available.find(({size})=>offersBySize.some(x=>x.product===p.key&&x.size===size&&x.state==='listed'))?.j??p.available[0]?.j??0;
 }
});
const money=c=>c==null?'—':'$'+(c/100).toFixed(2),norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,''),pack=p=>p.packs[p.j],desc=p=>details[p.i]+' · '+(!p.i&&p.j<2?'1% serum · '+pack(p):pack(p)),icon=n=>`<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;

// Card estimates are for one package. Only the builder may aggregate a store's subtotal.
function quote(q,v,subtotal=q.cents){
 return priceBreakdown(q,v,isNew(v.name),subtotal);
}
function prices(p){
 const size=pack(p);
 return offersBySize.filter(q=>q.product===p.key&&q.size===size)
  .map(q=>quote(q,vendorById.get(q.vendor)))
  .sort((a,b)=>(a.est??Infinity)-(b.est??Infinity)||Number(a.out)-Number(b.out)||(a.list??Infinity)-(b.list??Infinity)||a.vendor-b.vendor);
}
function terms(o){
 if(o.check?.blocked)return o.check.label;
 if(o.discount==null)return 'Discount unconfirmed';
 if(o.automatic)return 'Automatic 10% off first orders over $200'+(o.applies?' · Applied':' · List price shown');
 if(o.tiered)return '30% off single vials on the first order, 10% on repeats'+(o.useFirst?' · First order selected':' · Repeat order selected');
 return o.discount+'% off'+(o.firstOnly?' · First order only':'');
}
function offerFlag(o){
 return o.note==='Backorder'?'Backorder':o.note?.startsWith('BOGO pair')?'BOGO pair':'';
}
function shortTerms(o){
 if(o.out)return 'Sold out';
 if(o.check?.blocked)return o.check.label;
 if(o.discount==null)return 'Rate unknown';
 if(o.automatic)return o.applies?'10% auto':'1st >$200';
 if(o.tiered)return o.useFirst?'30% first':'10% repeat';
 return '';
}
function quoteLabel(o){
 return o.est==null?'list price, discount unconfirmed':o.automatic||o.tiered?terms(o):'after code';
}
function priceNote(o){
 const text=[offerFlag(o),shortTerms(o),o.reviewed?'':'Dec 20'].filter(Boolean).join('<br>');
 return text?`<small class="quoteNote">${text}</small>`:'';
}

function trackedVendor(url,slug,p,via='partner'){
 const params=new URLSearchParams({v:slug,p:p?.key||'',s:p?pack(p):'',u:url,via});
 const landing=globalThis.aaMeasure?.campaign() ?? new URLSearchParams();
 for(const key of ['utm_source','utm_medium','utm_campaign']){
  if(landing.get(key))params.set(key,landing.get(key).slice(0,200));
 }
 const href=location.protocol==='file:'?url:'/go?'+params;
 return href.replaceAll('&','&amp;').replaceAll('"','&quot;');
}
// Keep size-specific product URLs separate from the store's general affiliate link.
function destination(p,o,page){
 if(o.product!==p.key || o.size!==pack(p) || !selectable(o))return '';
 const url=o.order_url||o.storeUrl;
 if(!url || !url.startsWith('https://'))return '';
 return trackedVendor(url,o.slug,p,page);
}
function vendorLink(p,o,page,body){
 if(!selectable(o))return '<span>'+body+'</span>';
 const action=o.direct?(o.check.blocked?'Open product':'Copy code &amp; open product'):'Visit store';
 return `<a title="${action}" ${o.direct&&!o.check.blocked?'data-handoff="'+o.code+'"':''} href="${destination(p,o,page)}" target="_blank" rel="noopener noreferrer sponsored" class="vendor-link" aria-label="${action} · ${o.store} for ${p.name}, ${pack(p)}">${body}</a>`;
}
const star=p=>`<button class="pin" data-star="${p.i}" aria-pressed="${saved.has(p.key)}" aria-label="${saved.has(p.key)?'Unsave':'Save'} ${p.name}">${icon('mark')}</button>`,link=p=>`<button class="link" aria-controls="offers" aria-haspopup="dialog" data-open="${p.i}" aria-label="Specimen dossier and offers for ${p.name}">Dossier ${icon('right')}</button>`;
function estimate(p,o){
 if(!o||o.est==null)return '<span class="amount">—</span><span class="unit">No estimate</span>';
 const u=/ml/i.test(pack(p))?'mL':'mg', n=parseFloat(pack(p));
 // Round once in cents, before formatting fractional unit prices.
 const digits=o.est<10*n?4:2;
 const rate=Math.round(o.est*10**(digits-2)/n)/10**digits;
 return `<span class="amount">${money(o.est)}</span><span class="unit">$${rate.toFixed(digits)}/${u}</span>`
}

// Quoted list prices can be picked even when a discount hasn't been confirmed.
// Only confirmed estimates participate in automatic price comparisons.
const selectable=o=>o.state==='listed'&&o.list!=null&&!!(o.order_url||o.storeUrl);
const unitPrice=o=>o.est??o.list;
const picks=new Map();
function pickedOffer(p,offers=viewOffers(p)){
 const id=picks.get(sku(p))??existing(p)?.vendor;
 return offers.find(o=>o.vendor===id&&selectable(o))||offers.find(selectable);
}
function priceTable(p){
 const all=viewOffers(p), offers=all.filter(selectable), picked=pickedOffer(p,offers);
 const items=all.filter(o=>!o.out).slice(0,3);
 if(picked&&!items.includes(picked))items[2]=picked;
 const menu=offers.length>3?`<span class="vendorMenu">All ${offers.length}${icon('down')}
 <select data-all-vendors="${p.i}" aria-label="Choose from all ${offers.length} vendors for ${p.name} ${pack(p)}">
 ${offers.map(o=>`<option value="${o.vendor}" ${o===picked?'selected':''}>${o.store} — ${money(unitPrice(o))}${shortTerms(o)?' · '+shortTerms(o):o.est==null?' list':' after code'}${offerFlag(o)?' · '+offerFlag(o):''}</option>`).join('')}</select></span>`:'';
 const rows=items.map(o=>{
  const enabled=selectable(o);
  const name=enabled?`<div class="offerPick"><label><input type="radio" name="pick-${sku(p)}" data-pick="${p.i}" value="${o.vendor}" ${o===picked?'checked':''} aria-label="${o.store} for ${p.name} ${pack(p)}, ${money(unitPrice(o))} ${quoteLabel(o)}"><span>${o.store}<small class="lineDoc">${docLabel(o)}</small></span></label>${vendorLink(p,o,'cards',outIcon)}</div>`:vendorLink(p,o,'cards',o.store);
  return `<tr class="${o===picked?'best':''}" ${enabled?`data-choice="${o.vendor}"`:''}>
 <td>${name}</td>
 <td>${money(o.list)}</td>
 <td>${stamp(o)}</td>
 <td title="${terms(o)}"><span class="amount">${money(o.est)}</span>${priceNote(o)}</td></tr>`
 }).join('');
 return `<table class="prices" aria-label="${p.name} ${pack(p)} vendor offers">
 <thead><tr><th scope="col">Vendor${menu}</th><th scope="col">List</th><th scope="col">Code</th><th scope="col">After code</th></tr></thead>
 <tbody>${rows||'<tr><td colspan="4">'+(all.some(o=>o.out)?'Sold out for this size.':'No matching offers for this size.')+'</td></tr>'}</tbody></table>`;
}

$('cards').addEventListener('click',e=>{
 if(e.target.closest('label,input,a,button,select,.stamp'))return;
 e.target.closest('tr[data-choice]')?.querySelector('input[data-pick]').click();
});
$('cards').addEventListener('change',e=>{
 const field=e.target, i=field.dataset.pick??field.dataset.allVendors;
 if(i==null)return;
 const p=products[i], card=field.closest('article');
 const o=viewOffers(p).find(o=>selectable(o)&&o.vendor===Number(field.value));
 if(!o)return;
 picks.set(sku(p),o.vendor);
 card.querySelector('.winner').outerHTML=winningPrice(p);
 card.querySelector('.offerSummary').outerHTML=offerSummary(p);
 if(field.dataset.allVendors!=null){
  card.querySelector('.prices').outerHTML=priceTable(p);
  card.querySelector('[data-all-vendors]').focus({preventScroll:true});
 }else{
  card.querySelectorAll('tr[data-choice]').forEach(r=>r.classList.toggle('best',r.dataset.choice===field.value));
  const menu=card.querySelector('[data-all-vendors]');
  if(menu)menu.value=field.value;
 }
 syncManifest();
 $('cardFeedback').textContent=p.name+' '+pack(p)+' from '+o.store+', '+money(unitPrice(o))+' '+quoteLabel(o)+'.';
});

function packages(p,compact=false){
 if(!p.available.length)return '';
 if(p.available.length===1){
  if(compact)return `<span class="singleSize">${pack(p)}</span>`;
  return `<span class="sizes"><span class="size">${pack(p)}</span></span>`;
 }
 return `<div class="sizes${p.available.length>=4?' wideSizes':''}" role="group" aria-label="${p.name} package">${p.available.map(({size:v,j})=>`<button class="size" ${(lotOnly||stockOnly||searchState.ids)&&!viewOffers({...p,j}).length?'disabled title="No match with these filters"':''} data-pack="${p.i}"  data-j="${j}" aria-pressed="${p.j===j}">${v}</button>`).join('')}</div>`
}
const mw=['403.9','889.0','3367.9','711.9','3357.9','2174.6','1025.2','751.9','813.9','1075.2','342.4','307.3','4113.6','4813.5','4731.3'];
const signals=['#00F0B5','#FF5733','#1E40FF'];
const colors=products.map((_,i)=>signals[i%signals.length]);
const inkFor=i=>'url(#ink-'+colors[i].slice(1)+')';
function winningPrice(p){
 const o=pickedOffer(p), listOnly=o&&o.est==null;
 const price=listOnly?estimate(p,{...o,est:o.list}):estimate(p,o);
 const label=o?(listOnly?'List price':o.rate?(o.automatic?'Automatic':'After code'):'List price'):'Unavailable';
 return `<div class="winner"><strong><small class="estimateLabel">${label}</small><span class="sr">${o?o.store+' ':''}</span>${price}</strong>${packages(p)}</div>`
}
function card(p){return `<article style="--signal:${colors[p.i]};--specimen-ink:${inkFor(p.i)}" id="slot-${p.num}" data-file="${p.filename}"><div class="spec"><b>SPEC // ${p.num}</b>${coaShortcut(p)}<span title="${p.i===1?'Ac-LKKTETQ · Thymosin β4 residues 17–23 · average mass, not full-length Tβ4':p.kind==='Blend'?'Multiple components':'Approximate reference molecular weight'}">${p.kind==='Blend'?'MW · MIXTURE':'MW '+(mw[p.i]?mw[p.i]+' Da':'—')}</span><i aria-hidden="true"></i></div><div class="cardHeading"><div class="product"><div><h2>${p.i===2?"CJC-1295":p.name}</h2><p class="detail">${details[p.i]}${p.i===0&&p.j<2?" · 1% serum":""}</p></div>${star(p)}</div></div><div class="cardQuote">${winningPrice(p)}${offerSummary(p)}</div><div class="frame">${artwork(p)}</div><div class="content">${priceTable(p)}${evidenceDifference(p,viewOffers(p))}<div class="foot">${actionButton(p)}${link(p)}</div></div></article>`}

function line(p){
 const list=viewOffers(p);
 return `<tr><td>${star(p)}${p.name}</td><td>${packages(p,true)}</td>${stores.map(s=>{
  const o=list.find(x=>x.store===s);
  let contents='—';
  if(o)contents=o.out?'Sold out':vendorLink(p,o,'compare',`<span class="unit">${o.list==null?'Sign in':money(o.list)+' list'}</span><span class="amount">${money(o.est)}</span>${priceNote(o)}<small class="lineDoc">${docLabel(o)}</small>`)+stamp(o);
  return `<td data-vendor="${s}" class="${o&&o===list[0]&&o.est!=null?'best':''}">${contents}</td>`;
 }).join('')}<td>${link(p)}${actionButton(p)}</td></tr>`;
}

function draw(){
$('clearSearch').hidden=!$('q').value;
document.querySelectorAll('[data-type]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.type===$('scope').value));
document.querySelectorAll('[data-order]').forEach(b=>{let active=b.dataset.order===$('sort').value;b.setAttribute('aria-pressed',active);if(active)$('sortlabel').textContent=b.dataset.order?b.textContent:'Sort by'});
const {rows,firstPart,label}=currentResults();
for(let [id,v] of Object.entries({all:!only,saved:only,grid:!table&&!compactView,compact:compactView,compare:table,first:first&&returning.size?'mixed':first}))$(id).setAttribute('aria-pressed',v);$('saved').innerHTML=`${icon('mark')}<span class="aa-saved-label">Saved</span><span>(${saved.size})</span>`;$('saved').setAttribute('aria-label','Saved ('+saved.size+')');$('status').innerHTML=`<b>${String(rows.length).padStart(2,'0')} ${only?'saved ':''}product${rows.length===1?'':'s'}</b>`;
const filterTotal=Number(!!$('scope').value)+Number(first)+Number(stockOnly)+Number(lotOnly);
$('filterToggle').setAttribute('data-active',String(filterTotal>0));
$('filterCount').textContent=filterTotal?String(filterTotal):'';
$('sorting').querySelector('summary').setAttribute('aria-label','Sort products by '+($('sort').value?$('sortlabel').textContent:'featured order'));

$('cards').hidden=table&&!!rows.length;$('matrix').hidden=!$('cards').hidden;
$('cards').innerHTML=!rows.length?`<div class="empty">${only&&!saved.size?'Use the bookmark on a product to save it here.':'No matches. Try another name or reset the filters.'} <button data-clear>Reset</button></div>`:table?'':rows.map(p=>(p===firstPart?'<div class="groupTitle">'+label+'</div>':'')+card(p)).join('');
$('matrix').innerHTML=table&&rows.length?`<p>Lowest estimate highlighted. A dash means no matching price or confirmed discount. Excludes shipping and tax.</p><table class="prices" aria-label="Estimated prices by vendor"><thead><tr><th>Product</th><th>Package</th>${stores.map(s=>`<th>${s}</th>`).join('')}<th>Details</th></tr></thead><tbody>${rows.map(line).join('')}</tbody></table>`:'';syncManifest()}


let stampID=0;
const glass=document.querySelector('.plate'), findPart=sel=>glass.querySelector(sel), caps=[findPart('img').dataset.src,...["assets/inspector-02.webp", "assets/inspector-03.webp"]];
const featured=['GHK-Cu','TB-500','CJC-1295'];
findPart('.index').innerHTML=featured.map((name,i)=>`<button data-fig="${i}" aria-label="Inspect ${name}">0${i+1}</button>`).join('<span aria-hidden="true">/</span>');
function inspect(i){const p=products[i];glass.style.setProperty('--signal',colors[i]);glass.style.setProperty('--specimen-ink',inkFor(i));glass.style.setProperty('--tick',[20,48,76][i]+'%');findPart('.fig').innerHTML=`<strong>${featured[i]}</strong>`;if(!glass.hidden)findPart('img').src=caps[i];findPart('.ref').textContent='AM–'+p.num;const code=['110100101110010110101001011101001101','101101110010100110100101110100111011','111010010110111001010011010011101001'][i];findPart('.scan').innerHTML=`<svg viewBox="0 0 36 10" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" shape-rendering="crispEdges">${[...code].map((v,k)=>v==='1'?`<rect x="${k}" width="1" height="10" fill="#F5F5F0"/>`:'').join('')}</svg>`;glass.querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',j===i))}
glass.querySelectorAll('button').forEach((b,i)=>{b.onclick=()=>inspect(i);b.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const j=(i+(e.key==='ArrowLeft'?2:1))%3;findPart(`[data-fig="${j}"]`).focus();inspect(j)}});inspect(0);
// Index buttons remain usable on touch screens. Don't steal the selection on scroll or redraw.
function followCard(e){if(e.type==='pointerover'&&e.pointerType!=='mouse')return;const a=e.target.closest('article');if(glass.hidden||!a||a.contains(e.relatedTarget))return;const i=Number(a.id.slice(-2))-1;if(i>=0&&i<3&&!tray.open&&!findPart(`[data-fig="${i}"]`).matches('[aria-pressed=true]'))inspect(i)}
$('cards').addEventListener('pointerover',followCard);$('cards').addEventListener('focusin',followCard);

function stamp(o){
 if(o.check?.blocked)return '<span class="blockedCode">'+o.check.label+'</span>';
 const id='tip-'+(++stampID);
 return `<span class="stamp"><button type="button" class="code" data-copy="${o.code}" aria-label="Copy ${o.code} for ${o.store}" aria-describedby="${id}">${o.code}</button><span class="tip" id="${id}" role="tooltip">${terms(o)} · ${o.check?.text||''} · Copy code</span></span>`;
}

const tray=$('offers');let active;
tray.addEventListener('close',()=>{if(tray.open)return;$('drawerFeedback').replaceChildren();$('drawerFeedback').className='sr';$('offerdata').replaceChildren()});tray.addEventListener('click',e=>{if(e.target===tray&&e.clientX<tray.getBoundingClientRect().left)tray.close()});

function storePage(p,o){
 return productAction(p,o,'dossier','outpost');
}
function priceDate(o){
 return o?.reviewed ? new Date(o.reviewed+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'Dec 20, 2026';
}
function entry(p,o,k){
 const winner=k===0&&o.est!=null;
 const status=o.out?'Sold out':o.note==='Backorder'?'Backorder':o.state==='login'?'Sign in for price':'Listed';
 return `<section class="offer ${o.out?'sold':winner?'lead':''}">
 <div class="offer-top"><strong>${o.store}</strong>${winner?'<em>LOWEST EST.</em>':''}<span class="state">${status}</span></div>
 <div class="offer-mid"><div><span class="micro">List USD</span>${money(o.list)}</div>
 <div><span class="micro">${o.automatic?'Referral code':'Code'}</span>${stamp(o)}
 <span class="terms">${terms(o)}</span></div>
 <div><span class="micro">After code</span>${o.est==null?'—':estimate(p,o)}</div></div>
 <div class="offer-end"><span class="log">${o.note&&o.note!=='Backorder'?o.note+' · ':''}Price ${priceDate(o)} · ${docLabel(o)}</span>${reportFor(o)?reportLink(p,o,reportFor(o)):''}${storePage(p,o)}</div>
 <div class="stockDate">${status} · ${priceDate({reviewed:o.stock_checked||o.reviewed})}</div>
 ${reviewRow(o)}</section>`;
}

// One saved vendor per product and package. Unsubmitted card choices stay separate.
const manifestDialog=$('builder'), manifestKey='am-manifest-v5';

const sku=p=>p.i+'-'+p.j;
const shape=p=>p.i===0 && p.j<2?'1% serum':p.kind==='Blend'?'Blend vial':'Vial';
const fullPack=p=>shape(p)+' · '+pack(p);

let manifest=[], planMode='mine', pendingClear=false, storageOK=true;
const unitCount=()=>manifest.reduce((n,r)=>n+r.qty,0);
function existing(p){return manifest.find(r=>sku(r)===sku(p))}
function restoreManifest(){
 try{
 const current=localStorage.getItem(manifestKey);
 const prev=JSON.parse(current??localStorage.getItem('am-manifest-v4')??'[]');
 if(Array.isArray(prev))for(const r of prev){
  if(!r||!Number.isInteger(r.i)||!Number.isInteger(r.qty)||r.qty<1||r.qty>99)continue;
  const item=products[r.i];if(!item)continue;
  // Resolve legacy indices against Draft 9 sizes so newly inserted sizes never shift an order.
  const size=current==null?item.previous[r.j]:r.size;
  const j=item.packs.indexOf(size);
  if(j<0||existing({i:r.i,j}))continue;
  const p={...item,j};
  const vendor=Number.isInteger(r.vendor)?r.vendor:prices(p).find(selectable)?.vendor;
  manifest.push({i:r.i,j,qty:r.qty,vendor});
 }
 if(current==null&&prev.length)saveManifest();
 }catch{storageOK=false}
}
function saveManifest(){
 try{localStorage.setItem(manifestKey,JSON.stringify(manifest.map(r=>({i:r.i,size:products[r.i].packs[r.j],qty:r.qty,vendor:r.vendor}))));localStorage.removeItem('am-manifest-v4');storageOK=true}catch{storageOK=false}
}
function manifestAction(p,detail=false){
 const row=existing(p), o=pickedOffer(p);
 const pressed=!!(row&&o&&row.vendor===o.vendor);
 const name=p.name+' '+pack(p);
 const label=!o?'Unavailable':pressed?'In manifest · '+row.qty:row?'Switch vendor':detail?'＋ Add to manifest':'＋ Manifest';
 const aria=!o?'No listed price for '+name:pressed?'View manifest with '+name+' from '+o.store:
  row?'Switch '+name+' to '+o.store+' in manifest':'Add '+name+' from '+o.store+' to manifest';
 return {label,aria,pressed,disabled:!o};
}
function actionButton(p){
 const a=manifestAction(p);
 return `<button class="put" data-put="${p.i}" aria-label="${a.aria}" aria-pressed="${a.pressed}" ${a.disabled?'disabled':''}>${a.label}</button>`
}
function syncManifest(){
 const count=unitCount();
 $('mfCount').textContent=String(count).padStart(2,'0');
 $('openManifest').setAttribute('aria-label','Manifest Builder, '+count+' packages');
 $('dock').hidden=!count;
 if(count){
 const best=selectedPlan(currentPlans());
 $('dockText').textContent=prettyQty(count)+' / '+(best?money(best.delivered??best.net)+(best.unknown?' subtotal':' incl. shipping'):'Price unavailable');
 }
 document.querySelectorAll('[data-put]').forEach(b=>{
 const a=manifestAction(products[+b.dataset.put],!!b.closest('#offers'));
 b.setAttribute('aria-pressed',String(a.pressed));
 b.setAttribute('aria-label',a.aria);
 b.disabled=a.disabled;
 b.textContent=a.label;
 });
}
function changed(){
 pendingClear=false;
 saveManifest();syncManifest();
}
function include(p){
 const o=pickedOffer(p), row=existing(p);
 if(!o)return;
 if(row?.vendor===o.vendor)return openBuilder();
 if(row)row.vendor=o.vendor;
 else {manifest.push({i:p.i,j:p.j,qty:1,vendor:o.vendor});globalThis.aaMeasure?.count('manifest_add')}
 planMode='mine';
 picks.delete(sku(p));
 changed();
 const zone=tray.open?$('drawerFeedback'):$('cardFeedback');
 zone.textContent=p.name+' '+pack(p)+(row?' switched to ':' added from ')+o.store+'. '+prettyQty(unitCount())+' in manifest.';
}

// Resolve the saved vendor independently of the current card and of comparison plans.
function savedOffer(r,offers){
 return r.vendor==null?offers.find(selectable):offers.find(o=>o.vendor===r.vendor&&selectable(o));
}
let planCache=null;
function currentPlans(){
 const key=JSON.stringify([manifest,first,[...returning],stockPlans,lotPlans,[...manualFreight],new Date().toISOString().slice(0,10)]);
 if(planCache?.key!==key)planCache={key,value:computePlans()};
 return planCache.value;
}
function computePlans(rows=manifest){
 if(!rows.length)return {mine:null,best:null,single:null,singles:[]};
 const pool=rows.map(r=>{
  const p={...products[r.i],j:r.j}, offers=prices(p).filter(selectable);
  return {p,qty:r.qty,pick:savedOffer(r,offers),offers:offers.filter(o=>o.est!=null&&(!lotPlans||hasLot(o))&&(!stockPlans||o.note!=='Backorder'))};
 });
 function solve(choose){
  const choices=pool.map(choose),totals=new Map();
  if(choices.some(o=>!o))return null;
  choices.forEach((o,k)=>totals.set(o.vendor,(totals.get(o.vendor)||0)+o.list*pool[k].qty));
  const lines=[],byStore=new Map();
  let gross=0,net=0;
  for(const [k,row] of pool.entries()){
   const item=choices[k];
   const o=item.minimum?quote(item,vendorById.get(item.vendor),totals.get(item.vendor)):item;
   const line={p:row.p,qty:row.qty,o,amount:unitPrice(o)*row.qty};
   lines.push(line);
   gross+=o.list*row.qty;net+=line.amount;
   if(!byStore.has(o.store))byStore.set(o.store,{name:o.store,lines:[],net:0});
   const v=byStore.get(o.store);v.lines.push(line);v.net+=line.amount;
  }
  return finishDelivery({groups:[...byStore.values()],lines,net,gross,total:net});
 }
 const singles=stores.map(name=>({name,plan:solve(row=>row.offers.find(o=>o.store===name)),missing:pool.filter(row=>!row.offers.some(o=>o.store===name)).map(row=>row.p.name+' '+pack(row.p))}));
 singles.sort((a,b)=>(a.plan?.total??Infinity)-(b.plan?.total??Infinity));
 const single=singles[0].plan;
 let best=solve(row=>row.offers[0]);
 // A group can qualify for Bench Grade even when no individual line does.
 // Compare qualifying allocations with the cheapest per-line allocation.
 const bench=vendors.find(v=>v.over_cents);
 if(best&&bench&&isNew(bench.name)&&!couponInfo(bench).blocked){
  const goal=bench.over_cents+1;
  let states=new Map([[0,{cost:0,items:[]}]]);
  for(const row of pool){
   const options=[row.offers.find(o=>o.vendor!==bench.id),row.offers.find(o=>o.vendor===bench.id)].filter(Boolean);
   const next=new Map();
   for(const [spend,path] of states)for(const item of options){
    const atBench=item.vendor===bench.id;
    const capped=Math.min(goal,spend+(atBench?item.list*row.qty:0));
    const cost=path.cost+(atBench?Math.round(item.list*(100-bench.buyer_discount_pct)/100):item.est)*row.qty;
    if(!next.has(capped)||next.get(capped).cost>cost)next.set(capped,{cost,items:[...path.items,item]});
   }
   states=next;
  }
  const qualifying=states.get(goal);
  if(qualifying&&qualifying.cost<best.total)best=solve((_,i)=>qualifying.items[i]);
 }
 if(single&&best&&single.total<=best.total)best=single;
 const mine=solve(row=>row.pick);
 return {mine,best,single,singles,...shippingPlans(pool,solve,mine,best,singles)};
}

function comparisonOptions(plans){
 const options=[];
 for(const [key,label] of [['mine','My picks'],['shipped',plans.exhaustive?'Known shipping':'With shipping'],['best','Lowest items'],['single','One store'],['one','One shipped']]){
  const plan=plans[key];
  if(!plan||options.some(opt=>opt.plan.lines.every((l,i)=>l.o.vendor===plan.lines[i].o.vendor)))continue;
  options.push({key,label,plan});
 }
 return options;
}
function selectedPlan(plans){
 return plans[planMode]||plans.mine;
}
const prettyQty=n=>n+' package'+(n===1?'':'s');
const isNew=store=>first&&!returning.has(store);
const discountState=()=>first?(returning.size?'Selected':'On'):'Off';
function toggleFirst(){
 first=!first;returning.clear()
}
function customerSettings(){
 if(!first)return '';
 return `<div class="mfVendors" role="group" aria-label="First order at these vendors"><div class="micro">First order at</div><div>${stores.map((store,k)=>!(vendors[k].discount_first_only||vendors[k].first_single_pct)?'':`<button aria-pressed="${isNew(store)}" data-newstore="${k}">${store}</button>`).join('')}</div></div>`
}
const anyCode=()=>`<button class="switch" data-eligibility aria-pressed="${first}">First-order discounts <b>${discountState()}</b></button>`;
// An opened page is not evidence that an item was added or paid for.
const visitedItems=new Set();
const visitKey=({o,p,qty})=>o.slug+'-'+sku(p)+'-'+qty;
const codeIcon='<svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 11H2V2h9v3"/><path d="M6.5 6.5h9v9h-9z"/></svg>';
const outIcon='<svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 15 15 3M5 3h10v10"/></svg>';
function canResize(row,j){
 if(row.j===j)return true;
 const target={i:row.i,j}, found=existing(target);
 if(found&&found.vendor!==row.vendor)return false;
 return !!savedOffer(row,prices({...products[row.i],j}));
}
function packageLine(line,many=false){
 const {p,qty,o}=line, ready=selectable(o), savedRow=existing(p);
 const orderUrl=ready?destination(p,o,'manifest'):'';
 const key=visitKey(line),seen=visitedItems.has(key);
 const label=o.direct?(o.check?.blocked?'Open product':'Copy code &amp; open product'):'Visit store';
 const missing=!p.available.some(x=>x.j===p.j);
 return `<div class="mfRow" style="--signal:${colors[p.i]}">
 <div class="mfName">${images[p.num]?`<img src="${images[p.num]}" alt="">`:''}
 <div><strong>${p.name}</strong><span>${pack(p)} × ${qty}${o.note?' · '+o.note:''}</span>${ready?'<span class="mfDoc">'+(reportFor(o)?reportLink(p,o,reportFor(o),docLabel(o)):docLabel(o))+'</span>':''}</div></div>
 <div class="mfPrice">${money(line.amount)}<small>${ready?money(unitPrice(o))+(o.est==null?' list':' each'):'Unavailable'}</small></div>
 <div class="mfControls">
 ${p.available.length>1||missing?`<select class="mfSelect" aria-label="Package for ${p.name} ${pack(p)}" data-resize="${sku(p)}">${missing?`<option selected disabled value="${p.j}">${pack(p)} · Unavailable</option>`:""}${p.available.map(({size:item,j})=>`<option value="${j}" ${j===p.j?'selected':''} ${savedRow&&!canResize(savedRow,j)?'disabled':''}>${item}</option>`).join('')}</select>`:`<span class="mfFixed">${pack(p)}</span>`}
 <div class="mfQty"><button data-minus="${sku(p)}" aria-label="Decrease ${p.name} ${pack(p)}" ${qty<=1?'disabled':''}>−</button><span>${qty}</span><button data-plus="${sku(p)}" aria-label="Increase ${p.name} ${pack(p)}" ${qty>=99?'disabled':''}>+</button></div>
 <button class="mfDel" data-remove="${sku(p)}" aria-label="Remove ${p.name} ${pack(p)}">Remove</button></div>
 ${orderUrl?`<span class="mfFeedback">${o.direct?'Confirm '+pack(p)+' on the product page.':'Find '+p.name+' '+pack(p)+' on the store site.'}</span><a class="mfGo" href="${orderUrl}" rel="noopener noreferrer sponsored" target="_blank"
 data-order-product="${key}" data-promo="${o.direct&&!o.check?.blocked?o.code:''}" data-visited="${seen}" aria-label="${label} · ${p.name} ${pack(p)} at ${o.store} in a new tab">
 <span>${label}</span>${outIcon}</a>
 <span class="mfFeedback" role="status">${seen?'Opened in a new tab':''}</span>`:''}
 </div>`
}
function storeGroup(v){
 const o=v.lines[0].o;
 return `<section class="mfStore" aria-label="Order from ${v.name}">
 <div class="mfVendorHead"><div><h3>${v.name}</h3><small>${o.check.blocked?o.check.label:o.automatic?terms(o):o.tiered?(o.useFirst?'30% off · First order · Single vials':'10% off · Repeat order'):o.discount==null?'List price · Discount unconfirmed':o.discount+'% off'}${v.lines.length>1?' · '+money(v.net)+' subtotal':''}</small></div>
 ${o.check.blocked?`<span class="blockedCode">${o.check.label}</span>`:`<button class="mfCoupon" data-clip="${o.code}" aria-label="Copy ${o.code} for ${v.name}"><span>${o.code}</span>${codeIcon}</button>`}</div>${shippingLine(v)}
 ${v.lines.map(l=>packageLine(l,v.lines.length>1)).join('')}</section>`;
}
function manifestActions(){
 return `<div class="mfActions">${pendingClear?'<button data-confirm>Confirm clear</button><button data-cancel>Cancel</button>':'<button data-clear-manifest>Clear manifest</button><button data-browse>＋ Add items</button>'}</div>`;
}
function renderManifest(){
 const box=$('mfBody');
 const plans=currentPlans();
 if(!manifest.length){
 box.innerHTML=`<div class="mfEmpty"><span class="micro">00 packages</span><h3>Your manifest is empty</h3><p>Choose a size and a vendor, then tap <b>＋ Manifest</b> on a card. Your items will appear here, grouped by store.</p><button class="mfCTA" data-browse>Browse catalog ${icon('right')}</button></div>`;
 return;
 }
 const unavailable=[],matched=[];
 for(const row of manifest){
  const p={...products[row.i],j:row.j};
  if(savedOffer(row,prices(p)))matched.push(row);
  else unavailable.push({p,qty:row.qty,o:{est:null},amount:null})
 }
 const usable=unavailable.length?computePlans(matched):plans;
 const options=unavailable.length?[]:comparisonOptions(usable);
 if(!options.some(opt=>opt.key===planMode))planMode='mine';
 const plan=selectedPlan(usable),groups=plan?.groups||[];
 const multiple=groups.length>1;
 const subtotal=plan?`<div class="mfHero"><strong>${money(plan.delivered??plan.net)}</strong><span>${unavailable.length?'Priced items only':plan.unknown?'Items only':'With shipping'}<br>USD · Before tax</span></div>
 <div class="mfSum"><span>List price <b>${money(plan.gross)}</b></span><span>Discounts <b>${plan.gross>plan.net?'−'+money(plan.gross-plan.net):plan.lines.every(l=>l.o.discount==null)?'—':money(0)}</b></span><span>Shipping <b>${plan.unknown?(plan.known?money(plan.known)+' + ?':'Unknown'):money(plan.known)}</b></span></div>
 <p class="shipCaption">${money(plan.net)} in items${plan.unknown?' · '+plan.unknown+' shipping '+(plan.unknown===1?'rate':'rates')+' missing':' · Standard shipping included'} · ${plan.lines.filter(l=>hasLot(l.o)).length}/${plan.lines.length} with a lot report</p>`:'<div class="mfHero"><strong>No current price</strong></div>';
 box.innerHTML=`<div class="mfTotal"><div class="micro">${prettyQty(unitCount())}${plan?' &nbsp; // &nbsp; '+groups.length+' store'+(multiple?'s':''):''}</div>${subtotal}</div>
 ${options.length>1?`<div class="planModes" role="group" aria-label="Compare vendor totals">
 ${options.map(({key,label,plan:alt})=>`<button data-mode="${key}" aria-pressed="${planMode===key}">${label}<b>${money(alt.delivered??alt.net)}</b><small>${alt.unknown?'Items only':'Incl. shipping'}</small></button>`).join('')}</div>`:''}
 ${plan&&!unavailable.length?freightPanel(plans,plan):''}
 ${unavailable.length?`<div class="mfStrip">Unavailable</div><p class="mfWhy">Change the size or remove these items. They’re excluded from the subtotal.</p>${unavailable.map(l=>packageLine(l)).join('')}`:''}
 ${plan?`<div class="mfGuide">${multiple?'<b>Check out separately at each store.</b> ':''}${planMode!=='mine'?'<b>Comparison only. Your picks are saved.</b> ':''}${plan.lines.some(l=>!l.o.direct)?'For store links, search by product name. ':plan.lines.length>1?'Open each item in a new tab. ':''}Choose the indicated size and quantity. ${plan.lines.some(l=>l.o.check.blocked)?'Expired or rejected codes are excluded.':plan.lines.every(l=>l.o.automatic)?'Your eligible discount is automatic.':'Paste your code at checkout unless the discount is automatic.'}</div>${groups.map(storeGroup).join('')}`:''}
 ${manifestActions()}
 ${plan&&!unavailable.length?`<details class="mfAlt"><summary>Compare single-store estimates ${icon('down')}</summary>
 ${plans.singles.map(({name,plan:alt,missing})=>`<div class="mfShip"><div><b>${name}</b>${!alt?`<small>No confirmed estimate for ${missing.join(', ')}</small>`:''}</div><b>${alt?money(alt.delivered??alt.net):'—'}${alt?'<small>'+(alt.unknown?'Items only':'Incl. shipping')+'</small>':''}</b></div>`).join('')}</details>`:''}
 ${plan&&manifest.some(r=>prices({...products[r.i],j:r.j}).some(o=>o.firstOnly&&selectable(o)))?anyCode()+customerSettings():''}
 <p class="mfNote">Prices are estimates. Each store confirms discounts, availability, shipping and taxes. We may earn a commission.${storageOK?'':' Changes last for this session.'}</p>`;
}
async function copyForStore(el,isLink){
 const code=isLink?el.dataset.promo:el.dataset.clip;
 const store=el.closest('.mfStore');
 const toggle=store.querySelector('.mfCoupon');
 const feedback=isLink?el.nextElementSibling:null;
 if(isLink){
  visitedItems.add(el.dataset.orderProduct);
  el.dataset.visited='true';
  feedback.textContent='Opened in a new tab';
 }
 const label=toggle.querySelector('span');
 let success=false;
 // Wait for the clipboard promise before another page can take focus.
 function copySelection(){
  const field=document.createElement('textarea');
  field.value=code;field.readOnly=true;field.style.cssText='position:fixed;top:0;left:0;opacity:0';
  manifestDialog.append(field);
  try{field.focus({preventScroll:true});field.select();field.setSelectionRange(0,code.length);return document.execCommand('copy')}
  catch{return false}
  finally{field.remove();el.focus({preventScroll:true})}
 }
 try{await navigator.clipboard.writeText(code);success=true}
 catch{success=copySelection()}
 if(!toggle.isConnected)return;
 clearTimeout(toggle.timer);
 if(success){
  globalThis.aaMeasure?.count('code_copy');
  label.textContent='Copied';toggle.dataset.copied='yes';
  toggle.timer=setTimeout(()=>{label.textContent=code;delete toggle.dataset.copied},1500)
 }
 const note=success?code+' copied':'Copy manually · '+code;
 $('mfLive').textContent=note;
 if(feedback) feedback.textContent='Opened in a new tab · '+note;
 let fallback=store.querySelector('.mfManual');
 if(success){fallback?.remove();return}
 if(!fallback){
  fallback=document.createElement('div');fallback.className='mfManual';
  fallback.innerHTML='<label>Copy manually <input readonly aria-label="Store code" value="'+code+'"></label>';
  store.querySelector('.mfVendorHead').after(fallback);
  fallback.querySelector('input').onclick=e=>e.target.select();
 }
 if(!isLink)fallback.querySelector('input').select()
}
async function openItem(e,link){
 // Keep native browser commands (including command-click) intact.
 if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
 e.preventDefault();
 try{await copyForStore(link,true)}finally{
  if(link.isConnected){
   const tab=window.open('about:blank','_blank');
   if(tab){tab.opener=null;tab.location.replace(link.href)}
   else location.assign(link.href);
  }
 }
}


function openBuilder(){
 if(tray.open)tray.close();
 planMode='mine';pendingClear=false;renderManifest();manifestDialog.showModal();manifestDialog.scrollTop=0
}
function mfRefresh(target){
 renderManifest();syncManifest();
 const result=selectedPlan(currentPlans());
 $('mfLive').textContent=result?prettyQty(unitCount())+' · '+money(result.delivered??result.net)+(result.unknown?' before shipping':' with shipping'):manifest.length?'Missing price':'Manifest cleared';
 (manifestDialog.querySelector(target+':not(:disabled)')||manifestDialog.querySelector('[data-browse]'))?.focus({preventScroll:true})
}
$('mfBody').addEventListener('click',e=>{
 const item=e.target.closest('a[data-order-product]');
 if(item){if(item.dataset.promo)openItem(e,item);return}
 const copy=e.target.closest('button[data-clip]');
 if(copy){copyForStore(copy,false);return}
 const b=e.target.closest('button');if(!b)return;
 const d=b.dataset;let target='[data-browse]';
 if(d.browse!=null){manifestDialog.close();only=false;$('q').value='';$('scope').value='';draw();$('q').focus({preventScroll:true});$('catalogSearch').scrollIntoView({block:'center'});return}
 pendingClear=false;
 if(d.planlot!=null){lotPlans=!lotPlans;planMode='mine';target='[data-planlot]'}
 else if(d.planstock!=null){stockPlans=!stockPlans;planMode='mine';target='[data-planstock]'}
 else if(d.unquote){manualFreight.delete(d.unquote);target='[data-mode="mine"]'}
 else if(d.mode){planMode=d.mode;target='[data-mode="'+d.mode+'"]'}
 else if(d.eligibility!=null){toggleFirst();draw();target='[data-eligibility]'}
 else if(d.newstore!=null){
 const store=stores[+d.newstore];if(!store)return;
 if(returning.has(store))returning.delete(store);else returning.add(store);
 if(returning.size===vendors.filter(v=>v.discount_first_only||v.first_single_pct).length)toggleFirst();
 draw();target=first?'[data-newstore="'+d.newstore+'"]':'[data-eligibility]'
 }
 else if(d.clearManifest!=null){pendingClear=true;target='[data-confirm]'}
 else if(d.confirm!=null){manifest=[];picks.clear();visitedItems.clear();manualFreight.clear();changed();draw()}
 else if(d.cancel!=null){target='[data-clear-manifest]'}
 else{
 const id=d.plus||d.minus||d.remove;
 const row=manifest.find(r=>sku(r)===id);if(!row)return;
 if(d.remove){manifest=manifest.filter(r=>r!==row);picks.delete(id);planMode='mine';draw()}
 else{row.qty=Math.max(1,Math.min(99,row.qty+(d.plus?1:-1)));target='[data-'+(d.plus?'plus':'minus')+'="'+id+'"]'}
 changed()
 }
 mfRefresh(target)
});
$('mfBody').addEventListener('submit',e=>{
 const form=e.target.closest('.feeForm');if(!form)return;
 e.preventDefault();const input=form.querySelector('input');
 if(!form.reportValidity()||!Number.isFinite(Number(input.value)))return;
 manualFreight.set(form.dataset.key,Math.round(Number(input.value)*100));
 mfRefresh('[data-mode="mine"]');manifestDialog.scrollTop=0;
});
$('mfBody').addEventListener('change',e=>{
 const id=e.target.dataset.resize;if(!id)return;
 const row=manifest.find(r=>sku(r)===id),j=Number(e.target.value);
 if(!row||!Number.isInteger(j)||!products[row.i].packs[j]||row.j===j)return;
 if(!canResize(row,j)){e.target.value=String(row.j);$('mfError').textContent='This size is unavailable with the saved vendor. Choose a different vendor on the card.';return}
 const found=existing({i:row.i,j});
 if(found){
 if(found.qty+row.qty>99){e.target.value=String(row.j);$('mfError').textContent='Maximum 99 packages per size. Reduce the quantity first.';return}
 found.qty+=row.qty;manifest=manifest.filter(r=>r!==row)
 }else row.j=j;
 picks.delete(id);picks.delete(sku({i:row.i,j}));planMode='mine';
 $('mfError').textContent='';changed();draw();mfRefresh('[data-resize="'+row.i+'-'+j+'"]')
});
$('openManifest').onclick=openBuilder;$('dock').onclick=openBuilder;
manifestDialog.addEventListener('close',()=>{planMode='mine';syncManifest();$('mfError').textContent='';if(!document.activeElement||document.activeElement===document.body)$('openManifest').focus({preventScroll:true})});
restoreManifest();


let dPage='offers';
function infoPair(label,detail){return `<div class="dPair"><dt>${label}</dt><dd>${detail}</dd></div>`}
function identityPage(p){
 const mix=p.kind==='Blend';
 const names=mix?details[p.i].replace(/ blend$/i,'').split(' + '):[p.i===6?'Bremelanotide':p.name];
 const fields=[
 ['Catalog ID','AM–'+p.num],
 ['Category',p.kind],
 [mix?'Components':'Description',details[p.i]],
 ['Form',shape(p)],['Selected package',pack(p)],
 ['Reference mass',mix?'Mixture · no single mass':mw[p.i]+' Da'],
 ['Compared by',/mL/.test(pack(p))?'USD per mL':'USD per mg']
 ];
 return `<section class="dSheet"><h3>Specimen identity</h3><dl>${fields.map(a=>infoPair(...a)).join('')}</dl>
 <p>AminoAuditor catalog. ${mix?'The package size covers the full blend. Component quantities are unconfirmed.':'Molecular weight is an approximate catalog value. No batch measurement is available.'}</p>
 <h3>Reference searches</h3>
 ${names.map(name=>`<a class="dRef" href="https://pubchem.ncbi.nlm.nih.gov/#query=${encodeURIComponent(name)}" target="_blank" rel="noopener noreferrer"><span>${name}</span> PubChem ↗</a>`).join('')}
 <p>These links search external records. They do not verify a vendor’s product.</p></section>`
}
function evidenceSource(offer){
 for(const value of [offer?.order_url,offer?.url,offer?.storeUrl,offer?.store_url]){
  if(typeof value!=='string')continue;
  try{
   const url=new URL(value);
   if(url.protocol==='https:' && !url.username && !url.password && /^[a-z0-9.-]+$/i.test(url.hostname))return url.hostname;
  }catch{}
 }
 return 'Not supplied';
}
function evidencePage(p,focusVendor){
 const list=prices(p);
 const preferred=focusVendor??pickedOffer(p,list)?.vendor;
 // Only the exact vendor + compound + package match contributes to the count.
 const direct=list.filter(reportFor);
 const other=list.filter(o=>!reportFor(o));
 const rank=o=>(o.vendor===preferred?0:2)+(coa.directories.has(o.vendor)?0:1);
 const rows=[...direct.sort((a,b)=>rank(a)-rank(b)),...other.sort((a,b)=>rank(a)-rank(b))];
 const count=direct.length;
 const caption=count ? count+(count===1?' linked report':' linked reports') : 'No linked COA';
 const intro=count?'All vendors for this size, including unavailable listings. Compare the lot on your vial with the report. The vendor may ship a different lot.':'No report linked for this size. Check the vendor’s library for your lot.';
 return `<section class="dSheet coaSheet" aria-label="Batch documentation">
 <h3>Certificates of analysis</h3>
 <div class="coaSummary"><b>${caption}</b><span>${p.name} · <span class="coaSize">${pack(p)}</span></span></div>
 <p>${intro} AminoAuditor has not independently verified these results.</p>
 ${rows.map(o=>{
   const report=reportFor(o), library=coa.directories.get(o.vendor);
   const lot=report?.lot?'Lot '+documentText(report.lot):'No lot ID on file';
   const detail=(report?lot+' · '+documentText(report.lab):library?'Vendor library only':'No public link on file')+(o.out?' · Sold out':o.note==='Backorder'?' · Backorder':' · Listed');
   const extra=report?infoPair('Lab',documentText(report.lab))+infoPair('Report lot',report.lot?documentText(report.lot):'Not listed')+
    infoPair(documentText(report.when),documentText(report.date))+(report.as?infoPair('Report label',documentText(report.as)):''):'';
   return `<div class="coaRow" data-coa-vendor="${o.vendor}">
    <div class="coaHead"><div><strong>${documentText(o.store)}</strong><small>${detail}</small></div>
     ${report?reportLink(p,o,report):library?reportLink(p,o,null,'COA library'):''}</div>
    <details class="dLot"><summary>Batch documentation${icon('down')}</summary>
    <dl>${infoPair('Package',fullPack(p))}${extra}${infoPair('Price source',evidenceSource(o))}${infoPair('Price snapshot',priceDate(o))}</dl>
    <div class="coaMore">${report&&library?reportLink(p,o,null,'Other lots'):''}${storePage(p,o)}</div>
    </details></div>`;
 }).join('')}
 </section>`;
}
function openCertificates(p,vendor){
 dossier(p,'evidence',vendor);
 const row=vendor && tray.querySelector('[data-coa-vendor="'+vendor+'"]');
 if(row)row.querySelector('details').open=true;
 const target=tray.querySelector('.dNav');
 (row?.querySelector('.coaLink') || tray.querySelector('[data-page=evidence]')).focus({preventScroll:true});
 // Short lists can fit below the existing product header. Avoid opening mid-sentence.
 if(tray.scrollHeight-target.offsetTop < tray.clientHeight-54)tray.scrollTop=0;
 else target.scrollIntoView({block:'start'});
}


function historyPage(p){
 const best=viewOffers(p).find(o=>o.est!=null);
 return `<section class="dSheet"><h3>Price history</h3>
 <p>Only one catalog snapshot is available for ${pack(p)}.</p>
 <dl>${infoPair(priceDate(best),best?money(best.est)+' · '+best.store:'No estimate')}</dl></section>`;
}

function dossier(p,page='offers',focusVendor){
 active=p;dPage=page;
 tray.style.setProperty('--signal',colors[p.i]);tray.style.setProperty('--specimen-ink',inkFor(p.i));
 const list=viewOffers(p),best=pickedOffer(p,list);
 const tabs=[['offers','Offers'],['identity','Identity'],['history','History'],['evidence','Evidence']];
 const panel=page==='identity'?identityPage(p):page==='history'?historyPage(p):page==='evidence'?evidencePage(p,focusVendor):
 (list.length?list.map((o,k)=>entry(p,o,k)).join(''):'<p class="note">No matching offers for this size.</p>')+'<p class="note">A dash means no confirmed discount or no public price. Estimates use one code, exclude shipping and tax, and do not count free units. Check eligibility at checkout. We may earn a commission.</p>';
 $('offerdata').innerHTML=`<div class="record"><div class="micro"><b>SPEC // ${p.num}</b><span>${shape(p)} · USD</span></div>
 <h2 id="offer-name">${p.name}</h2><div class="descr">${desc(p)}</div><p class="dResearch"></p>${p.available.length>1?packages(p):""}</div>
 <div class="dBest"><div><span class="micro">${best?(best.est==null?'List price':best===list[0]?'Lowest est.':'Selected')+' · '+best.store:'No estimate'}</span><b>${money(best?unitPrice(best):null)}</b></div>${actionButton(p)}</div>
 <div class="aa-share"><a class="aa-record" href="/peptides/${p.key}/">Full comparison ↗</a>
 <button type="button" data-share aria-live="polite">Copy link</button></div>
 <div class="dNav" role="group" aria-label="Dossier sections">${tabs.map(([key,title])=>`<button data-page="${key}" aria-pressed="${page===key}">${title}</button>`).join('')}</div>
 ${page==='offers'||page==='history'?anyCode():''}${panel}`;
 const summary=tray.querySelector('.dResearch');
 summary.textContent=researchNotes[p.key]||'';
 summary.hidden=!summary.textContent;
 if(!tray.open){globalThis.aaMeasure?.count('dossier_open');tray.showModal();tray.scrollTop=0}
 syncManifest();
}
async function copyComparison(button){
 // The public page is specific to the compound. Never share campaign or vendor URLs.
 const group=button.closest('.aa-share');
 const url=new URL(group.querySelector('.aa-record').getAttribute('href'),'https://aminoauditor.com').href;
 try{
  await navigator.clipboard.writeText(url);
  button.textContent='Copied ✓';
  clearTimeout(button.reset);
  button.reset=setTimeout(()=>button.textContent='Copy link',1800);
 }catch{
  let field=group.querySelector('input');
  if(!field){
   field=document.createElement('input');field.readOnly=true;field.value=url;
   field.setAttribute('aria-label','Copy comparison link manually');
   group.append(field);
  }
  field.focus();field.select();
 }
}
$('offerdata').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.dataset.copy)return;
 const d=b.dataset;
 if(d.rate)return sendRating(b);
 if(d.share!=null)return copyComparison(b);
 if(d.put!=null)return include(active);
 if(d.page){dossier(active,d.page);tray.scrollTop=0;tray.querySelector('[data-page="'+d.page+'"]').focus({preventScroll:true});return}
 if(d.eligibility!=null)toggleFirst();else if(d.pack!=null)chooseSize(active,+d.j);else return;
 draw();dossier(active,dPage);
 tray.querySelector(d.eligibility!=null?'.switch':'[data-j="'+active.j+'"]').focus({preventScroll:true})
});


let returnTo;tray.addEventListener('close',()=>{if(returnTo&&!returnTo.isConnected)document.querySelector(`[data-${returnTo.hasAttribute('data-coa')?'coa':'open'}="${active.i}"]`)?.focus({preventScroll:true})});
$('results').addEventListener('click',e=>{const b=e.target.closest('[data-open]');if(b)returnTo=b},true);
async function copyCode(b){const code=b.dataset.copy;let ok=false;const zone=tray.open?$('drawerFeedback'):$('cardFeedback');zone.className='sr';zone.textContent='';try{await navigator.clipboard.writeText(code);ok=true}catch{const t=document.createElement('textarea');t.style.cssText='position:fixed;top:0;left:0;opacity:0';t.value=code;t.readOnly=true;(tray.open?tray:document.body).append(t);t.select();try{ok=document.execCommand('copy')}catch{}t.remove();b.focus({preventScroll:true})}if(!ok){zone.className='manual';zone.innerHTML=`Clipboard blocked. Copy manually: <input aria-label="Promo code" readonly value="${code}"><button>Dismiss</button>`;zone.querySelector('input').select();zone.querySelector('button').onclick=()=>{zone.replaceChildren();zone.className='sr';b.focus()};return}globalThis.aaMeasure?.count('code_copy');zone.textContent=code+' copied';clearTimeout(b.reset);b.dataset.state='copied';b.textContent='COPIED';b.reset=setTimeout(()=>{delete b.dataset.state;b.textContent=code},1200)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-copy]');if(b)copyCode(b)});

function reset(){inspect(0);returning.clear();stockOnly=lotOnly=compactView=only=table=first=false;$('q').value=$('scope').value=$('sort').value='';products.forEach(p=>p.j=p.initial);draw()}
$('q').oninput=$('scope').onchange=$('sort').onchange=draw;$('reset').onclick=reset;$('first').onclick=()=>{toggleFirst();draw()};$('all').onclick=()=>{only=false;draw()};$('saved').onclick=()=>{only=!only;draw()};$('grid').onclick=()=>{compactView=table=false;draw()};
$('compact').onclick=()=>{compactView=true;table=false;draw()};
$('compare').onclick=()=>{compactView=false;table=true;draw()};
$('stockOnly').onclick=()=>{stockOnly=!stockOnly;draw()};
$('lotOnly').onclick=()=>{lotOnly=!lotOnly;draw()};
document.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{$('scope').value=b.dataset.type;draw()});
document.querySelectorAll('[data-order]').forEach(b=>b.onclick=()=>{$('sort').value=b.dataset.order;$('sorting').open=false;$('sorting').querySelector('summary').focus();draw()});
document.addEventListener('click',e=>{if(!$('sorting').contains(e.target))$('sorting').open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('sorting').open){$('sorting').open=false;$('sorting').querySelector('summary').focus()}});
$('results').addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.evidence){returnTo=b;return openCertificates(products[b.dataset.item],+b.dataset.evidence)}if(b.dataset.coa!=null){returnTo=b;return openCertificates(products[b.dataset.coa])}if(b.dataset.put!=null)return include(products[b.dataset.put]);let {star,pack:idx,j,open,clear}=b.dataset;if(clear!=null)return reset();if(open!=null)return dossier(products[open]);
if(star!=null){let key=products[star].key;saved.has(key)?saved.delete(key):saved.add(key);try{localStorage.setItem('am-spectrum-02-stars',JSON.stringify([...saved]))}catch{}draw();document.querySelector(`[data-star="${star}"]`)?.focus({preventScroll:true})}if(idx!=null){chooseSize(products[idx],+j);draw();document.querySelector(`[data-pack="${idx}"][data-j="${j}"]`)?.focus({preventScroll:$('sort').value!=='low'})}});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!document.querySelector('dialog[open]')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.target!==$('q')){e.preventDefault();$('q').focus()}});draw();
document.querySelectorAll('[data-help]').forEach(btn=>btn.onclick=()=>$('help').showModal());
$('backtop').onclick=()=>{$('all').focus({preventScroll:true});window.scrollTo(0,0)};
$('viewSwitch').onclick=()=>{
 const showInspector=$('inspector').hidden;
 $('poster').setAttribute('aria-hidden',String(showInspector));
 $('poster').tabIndex=showInspector?-1:0;
 $('inspector').hidden=!showInspector;
 if(showInspector&&!findPart('img').hasAttribute('src'))inspect(0);
 $('viewSwitch').setAttribute('aria-expanded',String(showInspector));
 $('viewSwitch').textContent=showInspector?'Show photo':'Inspect vials';
};
function toggleFilters(open){
 $('refine').hidden=!open;
 $('filterToggle').setAttribute('aria-expanded',String(open));
}
$('filterToggle').onclick=()=>toggleFilters($('refine').hidden);
$('refine').addEventListener('keydown',e=>{
 if(e.key==='Escape'){toggleFilters(false);$('filterToggle').focus()}
});
$('clearSearch').onclick=()=>{$('q').value='';draw();$('q').focus({preventScroll:true})};
$('catalogSearch').onsubmit=e=>{
 if($('q').value.trim())globalThis.aaMeasure?.count('catalog_search');
 e.preventDefault();
 $('results').focus({preventScroll:true});
 $('results').scrollIntoView({block:'start'});
};


// A direct partner preview shares the same catalog and price rules as the cards.
function partnerListing(){
 const v=vendorById.get(17);
 if(!v||couponInfo(v).blocked)return '<p>This listing is unavailable.</p>';
 const offers=offersBySize.filter(q=>q.vendor===v.id);
 const ordered=products.flatMap(product=>offers.filter(q=>q.product===product.key)
   .sort((a,b)=>parseFloat(a.size)-parseFloat(b.size)).map(q=>({q,product})));
 const rows=ordered.map(({q,product})=>{
  const price=rate=>money(Math.round(q.cents*(100-rate)/100));
  const label=(q.note?.startsWith('PEP-')?product.name+' ('+q.note.split(' ')[0]+')'[0]:product.name)+' · '+q.size;
  const link=q.state==="out"?label:vendorLink({...product,j:product.packs.indexOf(q.size)},quote(q,v),"partner",label);
  return `<tr><td>${link}${q.state==='out'?'<span class="stock">Sold out</span>':''}</td><td>${money(q.cents)}</td><td>${q.state==='out'?'—':price(v.first_single_pct)}</td><td>${q.state==='out'?'—':price(v.buyer_discount_pct)}</td></tr>`;
 }).join('');
 return `<p class="micro">Research peptides · US / USD · See dossier for price dates</p>
 <p>Use <strong>${v.affiliate_code}</strong> for 30% off single vials on a first order and 10% off repeat orders. Estimates exclude shipping and tax. Other promotions are excluded.</p>
 <h3>Single-vial prices</h3><p>We may earn a commission from these links or codes.</p>
 <table class="partnerRows"><thead><tr><th>Product</th><th>List</th><th>First</th><th>Repeat</th></tr></thead><tbody>${rows}</tbody></table>
 <p><a class="vendor-link" href="${trackedVendor(v.store_url,v.slug)}" target="_blank" rel="noopener noreferrer sponsored">Visit Peeps &amp; Peps ↗</a></p>
 <p>All listed compounds are for laboratory research use only, not for human or veterinary consumption. AminoAuditor makes no dosing, injection, or medical claims.</p>`;
}
const infoDialog=$('siteInfo');
const infoTitles=new Map([['privacy','Privacy Policy'],['terms','Terms of Use'],['contact','Contact'],['peeps-and-peps','Peeps & Peps']]);
function openInfo(key){
 if(!infoTitles.has(key))return;
 $('infoTitle').textContent=infoTitles.get(key);
 if(key==='peeps-and-peps')$('infoBody').innerHTML=partnerListing();
 else $('infoBody').replaceChildren($(key).content.cloneNode(true));
 if(!infoDialog.open)infoDialog.showModal();
 infoDialog.scrollTop=0;
}
document.querySelectorAll('[data-info]').forEach(link=>link.addEventListener('click',event=>{
 if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();openInfo(link.dataset.info);
}));
$('closeInfo').onclick=()=>infoDialog.close();
infoDialog.addEventListener('close',()=>{
 if(infoTitles.has(location.hash.slice(1)))history.replaceState(null,'',location.pathname+location.search);
});
window.addEventListener('hashchange',()=>openInfo(location.hash.slice(1)));
openInfo(location.hash.slice(1));

// Static comparison pages use a fragment so campaign URLs and size filters stay out of the index.
function focusPackage(){
 const match=/^#(?:package|coa)-([0-9]{2})-([0-9]+)(?:-([0-9]+))?$/.exec(location.hash);
 if(!match)return;
 const item=products.find(p=>p.num===match[1]), index=Number(match[2]);
 if(!item)return;
 if(!item.available.some(opt=>opt.j===index)){ $('slot-'+item.num)?.scrollIntoView({block:'start'});return; }
 $('q').value=$('scope').value='';only=table=stockOnly=lotOnly=false;
 item.j=index;
 draw();
 $('slot-'+item.num)?.scrollIntoView({block:'start'});
 if(location.hash.startsWith('#coa-')){
  returnTo=document.querySelector('[data-coa="'+item.i+'"]');
  openCertificates(item,Number(match[3])||undefined);
 }
}
window.addEventListener('hashchange',focusPackage);
focusPackage();

// Catalog filters never change the saved Manifest or its stored vendor choices.
let searchState={vendors:[],ids:null,term:''},stockOnly=false,lotOnly=false,compactView=false;
function hasLot(o){return !!reportFor(o)?.lot}
function matchesOffer(o){
 return (!searchState.ids||searchState.ids.has(o.vendor))&&
   (!stockOnly||(selectable(o)&&o.note!=='Backorder'))&&(!lotOnly||hasLot(o));
}
function viewOffers(p){return prices(p).filter(matchesOffer)}
function chooseSize(p,j){
 p.j=j;
 if(searchState.size&&pack(p)!==searchState.size){
  $('q').value=$('q').value.replace(/(\d+(?:\.\d+)?)\s*(mg|ml)\b/gi,'').trim();
 }
}
function currentResults(){
 searchState=catalogSearchEngine.parse($('q').value,vendors);
 const q=searchState,scope=$('scope').value;
 const grouped={main:[],part:[]};
 if(!q.conflict)for(const p of products){
  if((only&&!saved.has(p.key))||(scope&&(p.kind==='Blend')!==(scope==='b')))continue;
  const type=catalogSearchEngine.match(p,q,details[p.i]);
  if(!type)continue;
  if(q.size||stockOnly||lotOnly||q.ids){
   const sizes=p.available.filter(opt=>(!q.size||opt.size===q.size)&&
    offersBySize.some(o=>o.product===p.key&&o.size===opt.size&&matchesOffer(quote(o,vendorById.get(o.vendor)))));
   const choice=sizes.find(opt=>opt.j===p.j)||sizes.find(opt=>opt.j===p.initial)||sizes[0];
   if(!choice)continue;
   p.j=choice.j;
  }
  grouped[type].push(p);
 }
 for(const group of Object.values(grouped)){
  if($('sort').value==='az')group.sort((a,b)=>a.name.localeCompare(b.name));
  if($('sort').value==='low')group.sort((a,b)=>(viewOffers(a)[0]?.est??Infinity)-(viewOffers(b)[0]?.est??Infinity));
 }
 const rows=[...grouped.main,...grouped.part];
 const box=$('vendorResults');
 box.hidden=!q.vendors.length;
 box.innerHTML=q.vendors.length?`<div class="vendorHits"><strong>${q.vendors.length===1?'Vendor':q.vendors.length+' vendors'}</strong>${q.vendors.map(v=>
   `<a href="/vendors/${v.slug}/"><b>${documentText(v.name)}</b><span>${v.affiliate_code} ↗</span></a>`).join('')}</div>`:'';
 const component={bpc157:'BPC-157',bpc:'BPC-157',ghkcu:'GHK-Cu',kpv:'KPV',tb500:'TB-500',cjc1295:'CJC-1295',ipamorelin:'Ipamorelin'}[q.term];
 const noSingle=['bpc157','bpc'].includes(q.term);
 const label=grouped.part.length?'Contains '+component+' · Blend weights are totals.':'';
 const notice=$('matchNote');
 notice.textContent=q.conflict?'Search one package size at a time.':noSingle?'No standalone BPC-157 listing. '+(q.size?'Size refers to the full blend.':''):table?label:'';
 notice.hidden=!notice.textContent;
 $('cards').classList.toggle('compactView',compactView);
 $('stockOnly').setAttribute('aria-pressed',stockOnly);
 $('lotOnly').setAttribute('aria-pressed',lotOnly);
 return {rows,firstPart:grouped.part[0],label};
}
function docLabel(o){
 const r=reportFor(o);
 return r?.lot?'Lot '+documentText(r.lot):r?'COA · No lot ID':coa.directories.has(o.vendor)?'Library only':'No COA link';
}
function docButton(p,o){
 return reportFor(o)||coa.directories.has(o.vendor)?
  `<button class="docTag" data-evidence="${o.vendor}" data-item="${p.i}" aria-label="Evidence for ${o.store} · ${docLabel(o)}">${docLabel(o)} ↗</button>`:
  `<span class="docTag">No COA link</span>`;
}
function evidenceDifference(p,list){
 const cheapest=list.find(o=>o.est!=null),withLot=list.find(o=>o.est!=null&&hasLot(o));
 if(!cheapest||!withLot||withLot===cheapest)return '';
 const gap=withLot.est-cheapest.est;
 return `<button class="lotCompare" data-evidence="${withLot.vendor}" data-item="${p.i}"><span>Lowest with a lot report</span><b>${money(withLot.est)} · ${gap?'+'+money(gap):'same price'} ↗</b></button>`;
}
function productAction(p,o,via,cls){
 if(!o||!selectable(o))return '';
 const copy=o.direct&&!o.check.blocked;
 const label=!o.direct?'Visit store':copy?'Copy code &amp; open product':'Open product';
 return `<a class="${cls}" href="${destination(p,o,via)}" target="_blank" rel="noopener noreferrer sponsored" ${copy?'data-handoff="'+o.code+'"':''} aria-label="${label} · ${o.store} · ${p.name} ${pack(p)}"><span>${label}</span>${outIcon}</a>`;
}
function offerSummary(p){
 const list=viewOffers(p),o=pickedOffer(p,list);
 if(!o)return '<div class="offerSummary muted">No listed price for this package</div>';
 return `<div class="offerSummary">
 <div class="pickMeta"><span><b>${o.store}</b>${o.note==='Backorder'?' · Backorder':''}</span>${docButton(p,o)}</div>
 <div class="primaryOffer">${stamp(o)}${productAction(p,o,'cards','startOrder')}</div></div>`;
}
function reviewRow(o){
 const key=o.slug+'|'+o.code;
 const done=submitted.has(key);
 return `<details class="reviewRow"><summary>${o.check.text} · <u>Code feedback</u></summary>
  <div>${o.check.blocked?'This discount is excluded from comparisons. ':''}Send the store, code and result only. Feedback does not verify a code.</div>
  <div class="vote" data-store="${o.vendor}" role="group" aria-label="Did ${o.code} work at ${o.store}?">${done?'Feedback recorded.':'<button data-rate="worked">Worked</button><button data-rate="failed">Didn’t work</button>'}</div>
  <span role="status"></span></details>`;
}
const submitted=new Set();
async function sendRating(btn){
 const wrap=btn.closest('.vote'), v=vendorById.get(+wrap.dataset.store),msg=wrap.nextElementSibling;
 const key=v.slug+'|'+v.affiliate_code;
 if(submitted.has(key)||wrap.ariaBusy==='true')return;
 wrap.ariaBusy='true';
 if(location.protocol==='file:'||document.documentElement.hasAttribute('data-preview')){
  msg.textContent='Preview only. No feedback sent.';wrap.ariaBusy='false';return;
 }
 msg.textContent='Sending…';
 try{
  const res=await fetch('/activity?coupon=1',{method:'POST',credentials:'omit',referrerPolicy:'strict-origin',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({store:v.slug,code:v.affiliate_code,result:btn.dataset.rate})});
  if(res.status!==204)throw new Error();
  submitted.add(key);wrap.replaceChildren();msg.textContent='Thanks. Feedback recorded.';
 }catch{msg.textContent='Could not send feedback. Please try again.'}
 finally{wrap.ariaBusy='false'}
}

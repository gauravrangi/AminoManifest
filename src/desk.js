export const deskCSS=`
details.panel{margin-top:16px}
details.panel>summary{cursor:pointer;font:700 14px var(--mono);text-transform:uppercase;letter-spacing:.04em;padding:16px 18px}
details.panel[open]>summary{border-bottom:1px solid var(--line)}
details.panel>summary:hover{background:var(--mint)}
.deskPad{padding:16px 18px}.deskPad .fields{max-width:850px}.deskPad p{margin:10px 0;line-height:1.4}
#manager input[type=number]{min-width:86px}.deskPad .scroll{max-height:390px;margin-top:12px}
#manager td:first-child{white-space:normal;min-width:132px}
#manager td select{min-width:125px}
#manager td,#costRows td{padding:8px 10px}
#trendProfit{max-width:870px;margin:auto}#trendProfit svg{display:block;width:100%}
#trendProfit:empty{display:none}
#orderHistory{overflow-wrap:anywhere}
#orderEditor[hidden],.deskPad [hidden]{display:none}
.deskPad output{display:block;font:600 13px var(--mono);margin-top:12px;overflow-wrap:anywhere}
#manager .fields,.deskPad label{min-width:0}
#manager .primary{margin-top:12px}
.deskPad input[type=checkbox],dialog input[type=checkbox]{width:20px;height:20px}
.deskPad .fields .primary{align-self:end}
@media(max-width:650px){.deskPad{padding:12px}.deskPad .fields{grid-template-columns:minmax(0,1fr)}.controls{grid-template-columns:repeat(5,1fr)}.controls button{padding-inline:3px}.row.actions .tools>*{min-width:92px}.actions .tools{display:flex;flex-wrap:wrap}.deskPad .tools>*{min-width:120px}}
`;
export function deskPanels(options){
 const partner='<label>Vendor<select required name="vendor">'+options+'</select></label>';
 return `
 <details class="panel" id="financePanel"><summary>Revenue, costs &amp; profit</summary>
  <div class="deskPad"><p id="moneySummary"></p>
  <div id="trendProfit"></div><p class="foot">Confirmed commissions in blue · Net profit in black · UTC</p>
  <div class="scroll"><table><thead><tr><th>Date</th><th>Confirmed</th><th>Expenses</th><th>Profit</th></tr></thead><tbody id="moneyDays"></tbody></table></div>
  <p>Shared expenses lower overall profit. Vendor totals include only directly assigned costs. A monthly charge repeats on its original day, or the last day of a shorter month.</p>
  <h2>Latest expense entries</h2><div class="scroll"><table><thead><tr><th>Start</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Schedule</th></tr></thead><tbody id="costRows"></tbody></table></div>
  <output id="costNote" aria-live="polite"></output></div>
 </details>
 <details class="panel" id="ordersPanel"><summary>Correct an order or record a refund</summary>
 <div class="deskPad"><form id="findOrder" class="fields">${partner}<label>Order reference<input required maxlength="180" name="order_ref"></label>
 <button class="primary">Load order</button></form><output id="orderInfo" aria-live="polite"></output>
 <form id="orderEditor" class="fields" hidden>
 <label>Order total ($)<input required type="number" name="order_total_usd" step=".01" min="0"></label>
 <label>Commission ($)<input required type="number" name="commission_usd" step=".01" min="0"></label>
 <label>Status<select name="status"><option value="pending">Pending</option><option value="approved">Approved</option><option value="paid">Paid</option><option value="refunded">Refunded</option></select></label>
 <label>Reason<input required maxlength="350" name="reason"></label>
 <p class="wide">Refunds remove this order from earned totals. Changes restate the original order period and may require matching the payout again.</p>
 <button class="primary">Save correction</button></form><div id="orderHistory"></div></div></details>
 <details class="panel"><summary>Match a payout</summary><div class="deskPad">
 <p>Receipts with the same vendor, reference and confirmed commission match automatically on entry. For a combined payout, enter every order reference. The approved or paid commissions must add up to the exact receipt.</p>
 <form id="matchForm" class="fields">${partner}<label>Payout reference<input name="reference" required maxlength="180"></label>
 <label class="wide">Order references, one per line<textarea name="orders" rows="4" required maxlength="9000"></textarea></label>
 <button class="primary">Match receipt</button></form><output id="matchNote" aria-live="polite"></output></div></details>
 <details class="panel" id="manager"><summary>Vendor manager</summary>
 <div class="deskPad"><p>Review partner terms and stage listing changes. Public price pages update together on your next release. Commission and payment notes stay private.</p>
 <div class="tools"><label>Partner<select id="whichVendor"></select></label>
 <a class="button" href="/api/admin/vendors/export" download="catalog-changes.json">Export public edits ↓</a></div>
 <output id="vendorNote" aria-live="polite"></output>
 <form id="vendorEditor" hidden><div class="fields">
 <label>Approval<select name="status"><option value="live">Live</option><option value="awaiting_signature">Awaiting signature</option><option value="pending_review">Pending review</option></select></label>
 <label>Affiliate code<input name="code" maxlength="36" required></label>
 <label>Store referral link<input type="url" name="link" required maxlength="1500"></label>
 <label>Standard discount (%)<input name="discount" type="number" min="0" max="99" step="1" placeholder="Unconfirmed"></label>
 <label>Commission tiers<textarea name="commission" maxlength="900" rows="3"></textarea></label>
 <label>Payout terms<textarea name="payout" maxlength="900" rows="3"></textarea></label></div>
 <p id="termsNote"></p>
 <div class="scroll"><table><thead><tr><th>Compound</th><th>Package</th><th>List ($)</th><th>Availability</th></tr></thead><tbody id="offerEditor"></tbody></table></div>
 <button class="primary">Save draft</button><output id="savedDraft" aria-live="polite"></output></form>
 </div></details>`;
}
export const deskClient=String.raw`
const formData=form=>Object.fromEntries(new FormData(form));
function notice(id,text,bad=false){const node=el(id);node.textContent=text;node.classList.toggle('error',bad)}
function financeBoard(data){
 const rows=data.profit_series;
 el('moneySummary').textContent='Referred order value '+usd(data.totals.gross)+' · Confirmed '+usd(data.totals.confirmed)+' · Expenses '+usd(data.totals.expenses)+' including '+usd(data.common_expenses)+' shared · Net '+usd(data.totals.net_profit);
 table('moneyDays',rows.slice().reverse().map(x=>[x.day,usd(x.confirmed),usd(x.expenses),usd(x.profit)]),4,'No earnings or expenses in this range.');
 const panel=el('trendProfit');panel.replaceChildren();
 if(rows.length){
   const values=rows.flatMap(x=>[x.profit,x.confirmed]),low=Math.min(0,...values),high=Math.max(1,...values);
   const first=Date.parse(rows[0].day),last=Date.parse(rows.at(-1).day);
   const X=r=>first===last?406:95+680*(Date.parse(r.day)-first)/(last-first),Y=y=>18+122*(high-y)/(high-low);
   const svg=svgNode('svg',{viewBox:'0 0 800 172',role:'img','aria-label':'Daily confirmed commissions and net profit. Exact values follow.'});
   svg.append(svgNode('line',{x1:90,x2:778,y1:Y(0),y2:Y(0),stroke:'#8b8e87'}));
   for(const v of [low,high])svg.append(svgNode('text',{x:1,y:Y(v)+4,'font-size':12},usd(v)));
   for(const [key,stroke] of [['confirmed','#1e40ff'],['profit','#0b0c0d']]){
     svg.append(svgNode('polyline',{points:rows.map(r=>X(r)+','+Y(r[key])).join(' '),fill:'none',stroke,'stroke-width':key==='profit'?2:4}));
     if(rows.length<90)for(const r of rows)svg.append(svgNode('circle',{cx:X(r),cy:Y(r[key]),r:key==='profit'?3:5,fill:stroke}));
   }
   svg.append(svgNode('text',{x:92,y:165,'font-size':12},rows[0].day));
   if(rows.length>1)svg.append(svgNode('text',{x:705,y:165,'font-size':12},rows.at(-1).day));
   panel.append(svg);
 }
 table('costRows',data.expense_rules.map(e=>[e.expense_date,e.category,e.vendor||'Shared',usd(e.amount_cents/100),!e.monthly?'Once':e.end_date?'Through '+e.end_date:'Monthly ']),5,'No costs recorded.');
 data.expense_rules.forEach((e,i)=>{
   if(!e.monthly||e.end_date)return;
   const b=document.createElement('button');b.textContent='End today';
   b.onclick=async()=>{if(!confirm('Stop future monthly charges for '+e.category+'?'))return;
     b.disabled=true;
     try{await request('expenses/stop',{id:e.id});notice('costNote','Future charges stopped.');await load(range)}
     catch(err){notice('costNote',err.message,true);b.disabled=false}};
   el('costRows').rows[i].cells[4].append(b);
 });
}
let order;
el('findOrder').oninput=()=>{el('orderEditor').hidden=true;order=null;el('orderHistory').replaceChildren();notice('orderInfo','')};
el('findOrder').onsubmit=async e=>{
 e.preventDefault();const form=e.target, lookup=new URLSearchParams(formData(form)).toString();
 form.oninput();
 try{
   const item=await request('order?'+lookup);
   if(new URLSearchParams(formData(form)).toString()!==lookup)return;
   order=item;const edit=el('orderEditor');edit.reset();
   for(const k of ['order_total_usd','commission_usd','status'])edit.elements[k].value=order[k];
   notice('orderInfo',item.vendor+' / '+item.order_ref+' · '+item.created_at.slice(0,10));edit.hidden=false;
   for(const change of item.history){const p=document.createElement('p');p.textContent=change.at.slice(0,10)+' · '+change.status+' · '+usd(change.commission_cents/100)+' · '+change.reason;el('orderHistory').append(p)}
 }catch(err){notice('orderInfo',err.message,true)}
};
el('orderEditor').onsubmit=async e=>{
 e.preventDefault();if(!order)return;
 const b=e.target.querySelector('button');b.disabled=true;
 try{await request('corrections',{...formData(e.target),vendor:order.vendor,order_ref:order.order_ref,revision:order.revision});
   el('findOrder').oninput();notice('orderInfo','Order saved. Reload to review its history.');await load(range)}
 catch(err){notice('orderInfo',err.message,true)}finally{b.disabled=false}
};
el('matchForm').onsubmit=async e=>{
 e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;
 try{const r=await request('match',formData(e.target));notice('matchNote',r.matched+' matched.');e.target.reset();await load(range)}
 catch(err){notice('matchNote',err.message,true)}finally{b.disabled=false}
};
let partnersData;
function vendorEditor(){
 const v=partnersData[el('whichVendor').selectedIndex];
 if(!v)return;
 const form=el('vendorEditor');form.hidden=false;notice('savedDraft','');
 notice('vendorNote',v.version?'Saved version '+v.version+' · '+v.updated.slice(0,10):'Published listing');
 for(const k of ['code','link','discount','commission','payout','status'])form.elements[k].value=v[k]??'';
 form.elements.discount.disabled=['peeps-and-peps','bench-grade-peptides'].includes(v.slug);
 el('termsNote').textContent=v.slug==='peeps-and-peps'?'30% on eligible first-order single vials, 10% on repeat orders.':v.slug==='bench-grade-peptides'?'Automatic 10% on first orders strictly over $200.':'';
 const t=el('offerEditor');t.replaceChildren();
 for(const o of v.offers){
   const row=t.insertRow();row.insertCell().textContent=o.product;row.insertCell().textContent=o.size;
   const price=document.createElement('input');price.type='number';price.step='0.01';price.min='0.01';price.required=true;price.value=(o.cents/100).toFixed(2);
   const stock=document.createElement('select');for(const k of ['listed','out','backorder'])stock.add(new Option(k==='out'?'Sold out':k==='listed'?'Listed':'Backorder',k));stock.value=o.state;
   for(const [node,name] of [[price,'Price'],[stock,'Stock']]){node.setAttribute('aria-label',name+' '+o.product+' '+o.size);row.insertCell().append(node)}
 }
}
el('manager').ontoggle=async()=>{
 if(!el('manager').open||partnersData)return;
 try{partnersData=await request('vendors');for(const v of partnersData)el('whichVendor').add(new Option(v.name,v.slug));vendorEditor()}
 catch(err){notice('vendorNote',err.message,true)}
};
el('whichVendor').onchange=vendorEditor;
el('vendorEditor').onsubmit=async e=>{
 e.preventDefault();const form=e.target,i=el('whichVendor').selectedIndex,v=partnersData[i];
 const draft={...v,...formData(form),discount:form.elements.discount.value===''?null:Number(form.elements.discount.value),
  offers:v.offers.map((o,k)=>({...o,cents:Math.round(Number(el('offerEditor').rows[k].querySelector('input').value)*100),
   state:el('offerEditor').rows[k].querySelector('select').value}))};
 const b=form.querySelector('button');b.disabled=true;el('whichVendor').disabled=true;
 try{await request('vendors',draft);partnersData=await request('vendors');vendorEditor();notice('savedDraft','Draft saved. Export edits for the next build.')}
 catch(err){notice('savedDraft',err.message,true)}finally{b.disabled=false;el('whichVendor').disabled=false}
};
`;

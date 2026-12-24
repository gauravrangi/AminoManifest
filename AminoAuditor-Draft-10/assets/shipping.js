// All comparisons are integer cents. An unknown fee is never a quote for $0.
const deliveryRules=JSON.parse(document.getElementById('aa-shipping')?.textContent||'{}');
const manualFreight=new Map();
let lotPlans=false,stockPlans=true;
function shippingFor(rule,gross,net,override){
 if(Number.isSafeInteger(override)&&override>=0)return {cost:override,reason:'Your quote'};
 if(!rule)return {cost:null,reason:'Rate unavailable'};
 const free=x=>rule.above?x>rule.free:x>=rule.free;
 if(rule.basis==='unspecified'&&free(net)!==free(gross)){
  return {cost:null,reason:'Confirm whether the threshold uses discounts'};
 }
 if(free(rule.basis==='gross'?gross:net))return {cost:0,reason:'Free shipping'};
 return {cost:rule.fee,reason:rule.fee==null?'Rate at checkout':'Standard shipping'};
}
function finishDelivery(plan){
 if(!plan)return null;
 let known=0,unknown=0;
 for(const g of plan.groups){
  const id=g.lines[0].o.vendor;
  // Manual checkout quotes belong to this basket, store, and set of discounts.
  g.quoteKey=id+'_'+g.lines.map(l=>[sku(l.p),l.qty,l.amount].join('.')).sort().join('_');
  g.rule=deliveryRules[id];
  g.shipping=shippingFor(g.rule,g.lines.reduce((s,l)=>s+l.o.list*l.qty,0),g.net,manualFreight.get(g.quoteKey));
  if(g.shipping.cost==null)unknown++;else known+=g.shipping.cost;
 }
 return Object.assign(plan,{known,unknown,delivered:unknown?null:plan.net+known});
}
function lowerCost(a,b){
 return a?.delivered!=null&&(!b||a.delivered<b.delivered||(a.delivered===b.delivered&&a.groups.length<b.groups.length))?a:b;
}
// Exact branch-and-bound on small baskets. A lower bound uses every eligible
// threshold discount and zero freight. A capped search never claims a minimum.
function shippingPlans(pool,solve,mine,best,singles){
 const one=singles.reduce((win,x)=>lowerCost(x.plan,win),null);
 let winner=lowerCost(best,one);
 if(!best)return {shipped:null,one,exhaustive:true};
 if(mine&&mine.lines.every((l,i)=>pool[i].offers.some(o=>o.vendor===l.o.vendor)))winner=lowerCost(mine,winner);
 const options=pool.map(({offers,qty},i)=>({i,items:offers.map(o=>{
  const estimate=o.minimum&&o.firstOrder?quote(o,vendorById.get(o.vendor),Number.MAX_SAFE_INTEGER).est:o.est;
  return {o,floor:estimate*qty};
 }).sort((a,b)=>a.floor-b.floor)})).sort((a,b)=>a.items.length-b.items.length);
 const rest=Array(pool.length+1).fill(0),choices=[];
 for(let i=pool.length-1;i>=0;i--)rest[i]=rest[i+1]+options[i].items[0].floor;
 let visits=0,exhaustive=true;
 function walk(i,sum){
  if(!exhaustive||sum+rest[i]>(winner?.delivered??Infinity))return;
  if(++visits>18000){exhaustive=false;return}
  if(i===pool.length){
   winner=lowerCost(solve((_,j)=>choices[j]),winner);return;
  }
  const {items,i:index}=options[i];
  for(const {o,floor} of items){
   if(!exhaustive||sum+floor+rest[i+1]>(winner?.delivered??Infinity))break;
   choices[index]=o;
   walk(i+1,sum+floor);
  }
 }
 walk(0,0);
 return {shipped:winner,one,exhaustive};
}
function compareFreight(best,single){
 if(!best||!single||best.groups.length===1)return '';
 const gap=single.net-best.net;
 const text=['Splitting saves '+money(gap)+' on items.'];
 if(best.delivered!=null&&single.delivered!=null){
  const diff=single.delivered-best.delivered;
  text.push(diff===0?'Both totals tie with shipping.':(diff>0?'The split':'One store')+' saves '+money(Math.abs(diff))+' with shipping.');
 }else{
  text.push('They tie if split shipping costs '+money(gap)+' more than one-store shipping.');
  if(single.delivered!=null&&best.net+best.known>single.delivered)text.push('Known fees already make the split at least '+money(best.net+best.known-single.delivered)+' more.');
 }
 return text.join(' ');
}
function shippingLine(g){
 const r=g.rule;
 const note=r?'Free '+(r.above?'over ':'at ')+money(r.free)+(r.basis==='net'?' after discounts':r.basis==='gross'?' before discounts':' · threshold basis unspecified'):'';
 const cost=g.shipping.cost;
 return `<div class="feeLine"><div class="feeHead"><span>${g.shipping.reason}</span><b>${cost==null?'Unknown':money(cost)}</b></div>
 ${r?`<a href="${r.source}" rel="noopener noreferrer nofollow" target="_blank">${note} ↗</a><small>Policy checked ${r.checked}</small>`:''}
 <details><summary>${manualFreight.has(g.quoteKey)?'Edit shipping quote':'Enter shipping from checkout'}</summary>
 <form class="feeForm" data-key="${g.quoteKey}">
 <label>Shipping in USD<input aria-label="Shipping for ${g.name} in USD" inputmode="decimal" type="text" maxlength="7" placeholder="0.00" required pattern="[0-9]{1,4}(\\.[0-9]{1,2})?" value="${manualFreight.has(g.quoteKey)?(cost/100).toFixed(2):''}"></label>
 <button type="submit">Apply</button>${manualFreight.has(g.quoteKey)?'<button type="button" data-unquote="'+g.quoteKey+'">Clear</button>':''}</form>
 <small>Applies to this store and package selection in this tab.</small></details></div>`;
}
function freightPanel(plans,current){
 const {best,single,shipped,one,exhaustive}=plans;
 const first=compareFreight(best,single);
 const summary=(label,plan,shipping)=>!plan?'':`<div class="feeHead"><span>${label} <small>${plan.groups.length===1?plan.groups[0].name:plan.groups.length+' stores'}</small></span><b>${money(shipping?plan.delivered:plan.net)}</b></div>`;
 const delta=shipped&&current?.delivered!=null?current.delivered-shipped.delivered:0;
 const lotCount=current.lines.filter(l=>hasLot(l.o)).length;
 return `<section class="freight" aria-label="Shipping comparison">
 <div class="freightTitle">Compare stores <small>Standard US · Before tax</small></div>
 <div class="planChecks"><button data-planstock aria-pressed="${stockPlans}">In stock</button><button data-planlot aria-pressed="${lotPlans}">With lot report</button></div>
 ${summary('Lowest items',best,false)}${summary('One store · items',single,false)}
 ${summary(exhaustive?'Lowest with known shipping':'Best shipping total found',shipped,true)}
 ${one&&one!==shipped?summary('One store with shipping',one,true):''}
 ${!best?'<p>No complete match for these filters. Your original picks are saved.</p>':!single?'<p>No single vendor covers every item with known discounts.</p>':''}
 ${!shipped&&best?'<p>No complete shipping quote. Enter a store’s fee below to compare.</p>':''}
 ${first?'<p class="gapNote">'+first+'</p>':''}${delta>0?'<p class="gapNote">Save '+money(delta)+' compared with this selection, including shipping.</p>':''}
 <small>${exhaustive?'':'Large basket. Only some combinations were checked. '}Shipping totals cover the contiguous US and exclude stores with unknown fees. Filters apply to alternatives. Your picks have ${plans.mine.lines.filter(l=>hasLot(l.o)).length} of ${plans.mine.lines.length} linked lot reports.</small>
 </section>`;
}

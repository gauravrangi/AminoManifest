// One calculation for generated comparisons, live cards and the Manifest.
function priceBreakdown(q,v,firstOrder=false,subtotal=q.cents){
 const tiered=!!v.first_single_pct;
 const firstOnly=v.discount_first_only||tiered;
 const meetsMinimum=!v.over_cents||subtotal>v.over_cents;
 const useFirst=tiered&&firstOrder&&q.single_vial===true;
 const applies=(!v.discount_first_only||firstOrder)&&meetsMinimum;
 const discount=useFirst?v.first_single_pct:v.buyer_discount_pct;
 const eligible=q.state==='listed'&&q.cents!=null&&discount!=null;
 const rate=applies?discount:0;
 const est=eligible?Math.round(q.cents*(100-rate)/100):null;
 return {...q,store:v.name,slug:v.slug,storeUrl:v.store_url,list:q.cents,code:v.affiliate_code,
   discount,rate,firstOnly,firstOrder,applies,est,out:q.state==='out',tiered,useFirst,
   minimum:v.over_cents,automatic:v.automatic};
}

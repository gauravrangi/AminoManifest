// Price, stock, and coupon checks are separate observations. Dates are inclusive (UTC).
function couponInfo(v,day=new Date().toISOString().slice(0,10)){
 const r=v.coupon_check||{};
 const expired=Boolean(r.expires&&r.expires<day);
 const blocked=expired||r.state==='invalid'||r.state==='expired';
 const labels={vendor:'Vendor confirmed',checkout:'Checkout tested',issue:'Issue reported',invalid:'Code rejected',expired:'Code expired'};
 const label=expired?'Code expired':labels[r.state]||(v.buyer_discount_pct==null?'Rate unconfirmed':'Listed terms');
 return {blocked,label,checked:r.checked,expires:r.expires,
   text:label+(r.checked?' · '+r.checked:' · No check on file')+(r.expires&&!expired?' · Ends '+r.expires:'')};
}
function priceBreakdown(q,v,firstOrder=false,subtotal=q.cents){
 const tiered=!!v.first_single_pct;
 const firstOnly=v.discount_first_only||tiered;
 const meetsMinimum=!v.over_cents||subtotal>v.over_cents;
 const useFirst=tiered&&firstOrder&&q.single_vial===true;
 const check=couponInfo(v);
 const applies=!check.blocked&&(!v.discount_first_only||firstOrder)&&meetsMinimum;
 const discount=check.blocked?null:useFirst?v.first_single_pct:v.buyer_discount_pct;
 const eligible=q.state==='listed'&&q.cents!=null&&discount!=null;
 const rate=applies?discount:0;
 const est=eligible?Math.round(q.cents*(100-rate)/100):null;
 return {...q,store:v.name,slug:v.slug,storeUrl:v.store_url,list:q.cents,code:v.affiliate_code,
   discount,rate,firstOnly,firstOrder,applies,est,out:q.state==='out',tiered,useFirst,check,
   minimum:v.over_cents,automatic:v.automatic};
}

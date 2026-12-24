// The anchor retains the actual referral URL. Start copying under user activation,
// without blocking navigation or replacing native modifier-click behavior.
(()=>{
 document.addEventListener('click',async event=>{
  const a=event.target.closest('a[data-handoff]');
  if(!a||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const code=a.dataset.handoff;
  if(!code)return;
  const host=a.closest('dialog')||document.body;
  let note=host.querySelector('.copyNotice');
  if(!note){
   note=document.createElement('div');note.className='copyNotice';note.setAttribute('role','status');
   host.append(note);
  }
  clearTimeout(note.timer);
  // A persistent manual fallback is visible even if the new tab prevents clipboard access.
  const text=document.createElement('span'),input=document.createElement('input'),dismiss=document.createElement('button');
  text.textContent='Copy manually';
  input.value=code;input.readOnly=true;input.setAttribute('aria-label','Discount code');
  input.onclick=()=>input.select();
  dismiss.textContent='×';dismiss.setAttribute('aria-label','Dismiss code');dismiss.onclick=()=>note.remove();
  note.replaceChildren(text,input,dismiss);
  try{
   await navigator.clipboard.writeText(code);
   globalThis.aaMeasure?.count('code_copy');
   if(text.isConnected){
    text.textContent='Code copied';note.timer=setTimeout(()=>note.remove(),3800);
   }
  }catch{/* Keep the selectable code in the original tab. */}
 });
 for(const link of document.querySelectorAll('a[data-source-link]')){
  const url=new URL(link.href);
  for(const [key,value] of globalThis.aaMeasure?.campaign()||[])if(['utm_source','utm_medium','utm_campaign'].includes(key))url.searchParams.set(key,value);
  link.href=url.href;
 }
})();

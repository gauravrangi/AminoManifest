// Analytics and Meta advertising have separate opt-ins. Neither option is required for vendor links.
(() => {
  'use strict';
  const cookie = 'aa_measure';
  const campaignKey = 'aa_campaign_v1';
  const gpc = () => navigator.globalPrivacyControl === true;
  const preference = () => {
    if (gpc()) return 'off';
    try { return document.cookie.match(/(?:^|;\s*)aa_measure=(on|off)(?:;|$)/)?.[1]; }
    catch { return 'off'; }
  };
  const enabled = () => preference() === 'on';
  const production = location.origin === 'https://aminoauditor.com';
  const adCookie = '__Host-aa_meta_ads';
  const metaAllowed = () => {
    if (!production || !enabled()) return false;
    try { return document.cookie.split(';').some(c=>c.trim()===adCookie+'=on'); }
    catch { return false; }
  };
  function rememberMeta(allow) {
    if (!production) return;
    try {
      document.cookie=adCookie+(allow && enabled()?'=on; Max-Age=15552000':'=; Max-Age=0')+
        '; Path=/; Secure; SameSite=Lax';
    } catch {}
  }
  let sendOptionalView=()=>{};
  const labels = ['utm_source', 'utm_medium', 'utm_campaign'];
  function campaign() {
    if (!enabled()) return new URLSearchParams();
    const landing = new URLSearchParams(location.search);
    const result = new URLSearchParams();
    try {
      if (!labels.some(k => landing.has(k))) {
        const saved = JSON.parse(sessionStorage.getItem(campaignKey));
        if (saved?.expires > Date.now()) return new URLSearchParams(saved.data);
        sessionStorage.removeItem(campaignKey);
      }
    } catch {}
    for (const key of labels) {
      const value = landing.get(key)?.toLowerCase();
      if (/^[a-z0-9][a-z0-9_-]{0,47}$/.test(value || '')) result.set(key,value);
    }
    try {
      sessionStorage.setItem(campaignKey,JSON.stringify({data:result.toString(),expires:Date.now()+1800000}));
    } catch {}
    return result;
  }
  function count(event) {
    if (!enabled() || location.protocol === 'file:') return;
    fetch('/activity',{method:'POST',body:event,credentials:'same-origin',keepalive:true,
      referrerPolicy:'no-referrer',headers:{'Content-Type':'text/plain'}}).catch(()=>{});
  }
  window.aaMeasure = Object.freeze({campaign, count});
  const panel = document.createElement('section');
  panel.setAttribute('aria-label','Analytics preferences');
  panel.className='aa-choice';
  panel.innerHTML=`<div><strong>Optional analytics</strong><p>Allow usage counts, campaign tracking and Google Analytics on general pages? We count store redirects separately. <a href="/privacy/">Privacy policy</a></p>
    <label class="aa-meta-choice"><input type="checkbox" autocomplete="off" data-meta-choice><span>Also share page views with Meta for advertising on the Articles index and Methodology page. Optional.</span></label></div>
    <div class="aa-buttons"><button type="button" data-choice="off">Decline all</button><button type="button" data-choice="on">Allow analytics</button></div>`;
  document.body.append(panel);
  const policyLink=panel.querySelector('a');
  const adBox=panel.querySelector('[data-meta-choice]');
  const accept=panel.querySelector('[data-choice=on]');
  const choiceLabel=()=>{accept.textContent=adBox.checked?'Allow both':'Allow analytics'};
  adBox.addEventListener('change',choiceLabel);
  function showChoice(open) {
    panel.hidden=!open;
    accept.disabled=gpc();
    adBox.disabled=gpc()||!production;
    adBox.checked=metaAllowed();
    choiceLabel();
    panel.querySelector('strong').textContent='Optional analytics';
    if (gpc()) panel.querySelector('strong').textContent='Global Privacy Control · analytics off';
    document.body.classList.toggle('aa-choosing',open);
  }
  document.querySelectorAll('[data-privacy-settings]').forEach(button=>button.onclick=()=>{
    showChoice(true);
    panel.querySelector('button').focus({preventScroll:true});
  });
  policyLink.addEventListener('click',()=>showChoice(false));
  function clearTracking() {
    rememberMeta(false);
    try { document.cookie='aa_counted=; Max-Age=0; Path=/go; Secure; SameSite=Lax'; } catch {}
    try { sessionStorage.removeItem(campaignKey); } catch {}
    try {
      for(const pair of document.cookie.split(';')) {
        const name=pair.split('=')[0].trim();
        if(!/^_ga(?:_[a-zA-Z0-9_]+)?$/.test(name))continue;
        for (const domain of ['', '; Domain=aminoauditor.com'])
          document.cookie=name+'=; Max-Age=0; Path=/'+domain;
      }
    } catch {}
  }
  panel.addEventListener('click',e=>{
    const choice=e.target.dataset.choice;
    if (!choice) return;
    const allowMeta=choice==='on' && adBox.checked && !gpc();
    try {
      document.cookie=cookie+'='+choice+'; Path=/; Max-Age=15552000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
    } catch {}
    if (!enabled()) clearTracking();
    else rememberMeta(allowMeta);
    showChoice(false);
    // Reload to remove third-party runtimes and rebuild existing redirect links.
    if (choice===preference() && location.protocol!=='file:' && choice!==initial) location.reload();
    else if (allowMeta) sendOptionalView();
  });
  const initial=preference();
  const privacyPage=location.pathname==='/privacy/';
  showChoice(!initial && !privacyPage && location.protocol!=='file:' && location.hash!=='#privacy');
  if (!enabled()) { clearTracking(); return; }
  if (privacyPage) return;
  campaign();
  count('page_view');
  if(document.body.dataset.article){
    let seconds=0;
    const timer=setInterval(()=>{
      if(!document.hidden) seconds++;
      if(seconds>=30 && innerHeight+scrollY>=.75*document.documentElement.scrollHeight){
        clearInterval(timer);count('article_read');
      }
    },1000);
  }
  // External analytics are off unless the owner supplies a reviewed property.
  // Keep the catalog, individual articles, profiles, redirects and admin completely outside Google.
  const safePages = new Map([['/articles/','Articles'],['/methodology/','How prices work']]);
  const title=safePages.get(location.pathname);
  const cleanPage=()=>production && title && !document.referrer &&
    location.href===location.origin+location.pathname && safePages.get(location.pathname)===title;
  if(!cleanPage()) return;
  const id=document.querySelector('meta[name="aa-google"]')?.content;
  if(!/^(GTM|G)-[A-Z0-9]{6,16}$/.test(id||'')) return;
  const container=id.startsWith('GTM-');
  const layer=window.dataLayer=window.dataLayer||[];
  const tag=function(){layer.push(arguments)};
  tag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
  tag('set','ads_data_redaction',true);
  tag('consent','update',{analytics_storage:'granted'});
  const fields={page_title:title,page_location:location.origin+location.pathname,page_referrer:'',
    allow_ad_personalization_signals:false,allow_google_signals:false};
  if(container){
    layer.push({'gtm.start':Date.now(),event:'gtm.js'});
    layer.push({event:'aa_public_view',...fields});
    // GTM v3 also checks the consent cookie, analytics_storage and exact public URL.
    // No Meta SDK, automatic events, or unconditional noscript fallback.
    let sent=false;
    sendOptionalView=()=>{
      if(sent || id!=='GTM-W7R888RC' || !metaAllowed() || !cleanPage())return;
      sent=true;
      layer.push({event:'aa_meta_page_view'});
    };
    sendOptionalView();
  }else{
    window.gtag=tag;
    tag('js',new Date());
    tag('config',id,{...fields,send_page_view:false,cookie_domain:'none'});
    tag('event','page_view',fields);
  }
  const script=document.createElement('script');
  script.async=true;script.referrerPolicy='no-referrer';
  script.src='https://www.googletagmanager.com/'+(container?'gtm.js':'gtag/js')+'?id='+id;
  document.head.append(script);
  const stop=()=>{if(!enabled()){clearTracking();location.reload()}};
  document.addEventListener('visibilitychange',stop);
  window.addEventListener('pageshow',stop);
})();

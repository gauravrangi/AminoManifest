// Run with Node 22+ after editing catalog.js, compounds.json, coas.json, articles.json or config.json.
import {readFileSync,writeFileSync,mkdirSync,existsSync,unlinkSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../AminoAuditor-Draft-10/',import.meta.url));
const read=path=>readFileSync(root+path,'utf8');
const calculatorFiles=['calculator.css','calculator.js'].map(name=>{
  const path='assets/'+name;
  return '/'+path+'?v='+createHash('sha256').update(read(path).replace(/\r\n/g,'\n')).digest('hex').slice(0,12);
});
const consentAssets=['assets/measurement.js','assets/launch.css'];
const versions=consentAssets.map(path=>[path,createHash('sha256').update(read(path).replace(/\r\n/g,'\n')).digest('hex').slice(0,12)]);
function versionConsent(html){
  for(const [file,version] of versions){
    const url=html.match(new RegExp(file.replace('.','\\.')+'(?:\\?v=[a-f0-9]+)?(?=")'));
    assert(url,'Missing consent asset '+file);
    html=html.replace(url[0],file+'?v='+version);
  }
  return html.replace(/assets\/(app|directory|catalog|pricing|site|reader|navigation|compare|catalog-view|search|shipping|handoff)\.(js|css)(?:\?v=[0-9a-f]+)?(?=")/g,(_,name,ext)=>{
    const path='assets/'+name+'.'+ext;
    return path+'?v='+createHash('sha256').update(read(path).replace(/\r\n/g,'\n')).digest('hex').slice(0,12);
  });
}
const config=JSON.parse(read('../scripts/config.json'));
const {entries:research,references}=JSON.parse(read('../scripts/compounds.json'));
const articles=JSON.parse(read('../scripts/articles.json')).filter(x=>!x.draft).sort((a,b)=>b.date.localeCompare(a.date));
const {products,vendors,offersBySize,priceBreakdown}=runInNewContext(
  read('assets/catalog.js')+'\n'+read('assets/pricing.js')+'\n;({products,vendors,offersBySize,priceBreakdown})');
const origin='https://aminoauditor.com';
const live=vendors.filter(v=>v.status==='live');
const byID=new Map(live.map(v=>[v.id,v]));
const productMap=new Map(products.map(p=>[p.key,p]));
const quotes=offersBySize.filter(o=>byID.has(o.vendor)).map(o=>priceBreakdown(o,byID.get(o.vendor)));
// These references describe published samples. Offers have no shipping lot IDs.
const shipping=JSON.parse(read('../scripts/shipping.json'));
for(const [id,rule] of Object.entries(shipping)){
  const v=vendors.find(v=>v.id===+id);
  if(!v)continue;
  const link=new URL(rule.source);
  assert(link.protocol==='https:'&&link.hostname.replace(/^www\./,'')===new URL(v.store_url).hostname.replace(/^www\./,''),'Invalid shipping source');
  assert(['net','gross','unspecified'].includes(rule.basis));
  assert(Number.isSafeInteger(rule.free)&&rule.free>=0);
  assert(rule.fee===null||Number.isSafeInteger(rule.fee)&&rule.fee>=0);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(rule.checked));
}
const evidence=JSON.parse(read('../scripts/coas.json'));
const reportKey=q=>[q.vendor,q.product,q.size].join('|');
const reports=new Map();
function checkDocument(id,raw,report=false){
  const v=byID.get(Number(id));
  assert(v,'Unknown or inactive COA vendor '+id);
  const u=new URL(raw);
  if(report && v.id===1 && /^https:\/\/mistraldiagnostics\.com\/coa\/\d+$/.test(raw))return;
  const host=new URL(v.store_url).hostname.replace(/^www\./,'');
  assert(u.protocol==='https:' && !u.username && !u.password && !u.port &&
    !u.search && !u.hash && u.pathname!=='/' && u.href===raw &&
    [host,'www.'+host].includes(u.hostname), 'Invalid documentation URL for '+v.name);
}
for(const [vendor,url] of Object.entries(evidence.directories))checkDocument(vendor,url);
const sources=new Set(Object.values(evidence.directories));
for(const r of evidence.reports){
  const key=reportKey(r);
  checkDocument(r.vendor,r.url,true);
  assert(quotes.some(q=>reportKey(q)===key),'No exact listing for '+key);
  assert(!reports.has(key) && !sources.has(r.url),'Duplicate COA or library URL for '+key);
  assert(r.lab && (r.lot===null || r.lot) && ['Tested','Released','Issued','Analyzed','Reported'].includes(r.when),key);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(r.date) && new Date(r.date).toISOString().slice(0,10)===r.date,key);
  reports.set(key,r);
  sources.add(r.url);
}
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const date=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-US',{dateStyle:'long',timeZone:'UTC'});
const stamp=date(config.catalogDate);
const lastReview=date(quotes.map(q=>q.reviewed||config.catalogDate).sort().at(-1));
const usd=c=>c==null?'—':'$'+(c/100).toFixed(2);
const render=(rows,fn)=>rows.map(fn).join('\n');
const slug=s=>assert.match(s,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const diagram=p=>'/assets/schematics/'+p.key+'.svg';
assert.deepEqual(Object.keys(research).sort(),Array.from(products,p=>p.key).sort());
for(const p of products){
  slug(p.key);
  const {summary,detail,refs}=research[p.key];
  assert(summary.trim() && detail.trim() && refs.length,'Missing research notes for '+p.key);
  for(const key of refs){
    const [title,url]=references[key];
    assert(title.trim() && new URL(url).protocol==='https:');
  }
  const graphic=read(diagram(p).slice(1));
  assert(graphic.includes('viewBox="0 0 96 96"') && graphic.includes('<title id="title-'+p.num+'">'),
    'Mismatched schematic for '+p.key);
}
for(const v of live)slug(v.slug);
for(const a of articles){slug(a.slug);assert.match(a.date,/^\d{4}-\d\d-\d\d$/);assert(a.related.every(k=>productMap.has(k)))}
if(config.googleTag)assert.match(config.googleTag,/^(G|GTM)-[A-Z0-9]{6,16}$/);
if(config.newsletterUrl)assert.equal(new URL(config.newsletterUrl).protocol,'https:');
const structured=data=>`<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org',...data}).replaceAll('<','\\u003c')}</script>`;
const brand={ '@type':'Organization',name:'AminoAuditor',url:origin+'/' };
const nav=[['/','Catalog'],['/peptides/','Peptides'],['/vendors/','Vendors'],['/calculator/','Calculator'],['/articles/','Articles'],['/methodology/','Method']];
const journal='The Vial Report';
const logo='<svg aria-hidden="true" viewBox="0 0 53 36"><path fill="currentColor" d="M0 33 14 3h9L9 33Zm13 0L27 3h8l11 30h-9l-7-19-8 19Z"/><path fill="currentColor" stroke="currentColor" stroke-width="1.4" d="M41 3h10v10H41z"/></svg>';
function masthead(section){
  const home=section==='/';
  const link=(url,label)=>`<a href="${url}"${url===section?' aria-current="page"':''}>${label}</a>`;
  const info=(key,label)=>`<a href="${home?'':'/'}#${key}"${home?' data-info="'+key+'" aria-haspopup="dialog"':''}>${label}</a>`;
  return `<header class="aa-header">
  <a class="brand" href="/" aria-label="AminoAuditor home">${logo}AminoAuditor</a>
  <nav id="navigation" aria-label="Main">
    ${home?'<button id="all" aria-label="Catalog, all products" aria-pressed="true">Catalog</button>':link('/','Catalog')}
    ${link('/peptides/','Peptides')}
    ${link('/vendors/','Vendors')}
    ${link('/calculator/','Calculator')}
    <details class="aa-more">
      <summary>More</summary>
      <div class="aa-panel">
        ${link('/articles/','<strong>'+journal+'</strong><span>Articles</span>')}
        ${link('/methodology/','Pricing methodology')}
        ${home?'<button type="button" data-help aria-haspopup="dialog">Catalog quick guide</button>':''}
        <div class="aa-utility">
          ${info('contact','Contact')}
          <a href="/feed.xml">RSS feed</a>
          ${info('privacy','Privacy policy')}
          ${info('terms','Terms of use')}
          <button type="button" data-privacy-settings>Analytics settings</button>
        </div>
      </div>
    </details>
    ${home?`<button id="saved" aria-pressed="false">Saved (0)</button>
    <button id="openManifest" aria-controls="builder" aria-haspopup="dialog"><span>Manifest<span class="longName"> Builder</span></span><b id="mfCount">00</b></button>`:''}
  </nav>
</header>`.replace(/^ +\n/gm,'');
}
const artLink=a=>'/articles/'+a.slug+'/';
const profile=v=>'/vendors/'+v.slug+'/';
const dossier=p=>'/peptides/'+p.key+'/';
const img=p=>'/assets/specimen-'+p.num+'.webp';
const urlLink=(path,text)=>`<a href="${path}">${escape(text)}</a>`;
const unitURL=(p,s)=>{
  const packs=p.mg.map(n=>n+' mg');
  if(p.key==='ghk-cu')packs.unshift('30 mL','60 mL');
  assert(packs.includes(s),'Catalog package missing '+p.key+' '+s);
  return '/#package-'+p.num+'-'+packs.indexOf(s);
};
const pages=new Map();
// Crawlers receive these fields in the initial HTML, even without JavaScript or cookies.
const shareCards=new Map([
  ['/', ['home','AminoAuditor logo above a tray of silver, mint, orange and blue vial caps']],
  ['/calculator/', ['home','AminoAuditor logo above a tray of silver, mint, orange and blue vial caps']],
  ['/peptides/',['peptides','AminoAuditor Peptide Index']],
  ['/vendors/',['vendors','AminoAuditor Vendor Index']],
  ['/methodology/',['methodology','AminoAuditor Pricing Method']],
  ['/articles/',['articles','The Vial Report by AminoAuditor']],
  ...products.map(p=>[dossier(p),['specimen-'+p.num,'Illustration of the AminoAuditor '+p.name+' vial']]),
  ...live.map(v=>[profile(v),['vendor-'+v.slug,v.name+' on an AminoAuditor comparison card']])
]);
function meta(path,title,description,article){
  const name=escape(title+' | AminoAuditor');
  if(path==='/privacy/') return `<title>${name}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${origin}/privacy/">
<meta name="robots" content="noindex,follow">
<meta name="referrer" content="no-referrer">`;
  const [card,alt]=shareCards.get(article?'/articles/':path);
  const src='/assets/share/'+card+'-v1.jpg';
  assert(existsSync(root+src.slice(1)),'Build missing preview via node scripts/share-cards.cjs for '+path);
  const headline=escape(path==='/'?'Compare peptide prices after discounts':title);
  const excerpt=escape(path==='/'?
    `Compare ${products.length} research compounds across ${live.length} vendors by vial size, discount code and estimated price per unit.`:description);
  return `<title>${name}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${origin+path}">
<link rel="alternate" type="application/rss+xml" title="The Vial Report | AminoAuditor" href="/feed.xml">
<meta name="referrer" content="no-referrer">
<meta property="og:site_name" content="AminoAuditor">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${headline}">
<meta property="og:description" content="${excerpt}">
<meta property="og:url" content="${origin+path}">
<meta property="og:type" content="${article?'article':'website'}">
<meta property="og:image" content="${origin+src}">
<meta property="og:image:secure_url" content="${origin+src}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${headline}">
<meta name="twitter:description" content="${excerpt}">
<meta name="twitter:image" content="${origin+src}">
<meta name="twitter:image:alt" content="${escape(alt)}">
<link rel="apple-touch-icon" sizes="180x180" href="${origin}/assets/share/touch-v1.png">
${config.googleVerification && path==='/'?'<meta name="google-site-verification" content="'+escape(config.googleVerification)+'">':''}
${config.googleTag && ['/articles/','/methodology/'].includes(path)?'<meta name="aa-google" content="'+config.googleTag+'">':''}`;
}
const homeTitle='Compare Research Peptide Prices by Vendor and Size';
const homeDescription=`Compare ${products.length} research compounds across ${live.length} US-facing vendors. Check package sizes, listed prices, discount eligibility and estimated prices after codes.`;
const replace=(html,section,content)=>{
  const open='<!-- aa:'+section+' -->',close='<!-- /aa:'+section+' -->';
  assert(html.includes(open)&&html.includes(close));
  return html.slice(0,html.indexOf(open))+open+'\n'+content+'\n'+html.slice(html.indexOf(close));
};
let home=replace(read('index.html'),'metadata',meta('/',homeTitle,homeDescription)+'\n'+structured({'@type':'WebSite',url:origin+'/',name:'AminoAuditor',publisher:brand}));
home=replace(home,'directory',`<details class="aa-index"><summary>Browse all peptide comparisons</summary>
<div>${render(products,p=>urlLink(dossier(p),p.name))} ${urlLink('/peptides/','Full index ↗')}</div></details>`);
const summaries=Object.fromEntries(products.map(p=>[p.key,research[p.key].summary]));
home=replace(home,'header',masthead('/')+'\n<script type="application/json" id="aa-notes">'+
  JSON.stringify(summaries).replaceAll('<','\\u003c')+'</script>\n<script type="application/json" id="aa-coas">'+
  JSON.stringify(evidence).replaceAll('<','\\u003c')+'</script>');
home=home.replace('<!-- /aa:header -->','<script type="application/json" id="aa-shipping">'+JSON.stringify(shipping).replaceAll('<','\\u003c')+'</script>\n<!-- /aa:header -->');
pages.set('/',home);
// Only the large vial artwork uses the homepage color filters.
const ink=home.match(/<svg [^>]*>\s*<defs>\s*<filter id="ink-[\s\S]*?<\/svg>/)[0];
const signals=['00F0B5','FF5733','1E40FF'];
const imgStyle=p=>'filter:url(#ink-'+signals[(Number(p.num)-1)%signals.length]+')';
function page({path,title,description,heading=title,section,eyebrow,image,article,body,compound,stores}){
  assert(!pages.has(path),'Duplicate path '+path);
  const crumbs=nav.filter(([link])=>link==='/'||link===section);
  if(section!==path)crumbs.push([path,heading]);
  const schema=structured({'@type':'BreadcrumbList',itemListElement:crumbs.map(([link,name],i)=>({
    '@type':'ListItem',position:i+1,name,item:origin+link
  }))});
  const articleData=article?structured({'@type':'Article',headline:title,description,mainEntityOfPage:origin+path,
    datePublished:article.date,dateModified:article.updated||article.date,
    author:{'@type':article.author==='AminoAuditor editorial team'?'Organization':'Person',name:article.author},publisher:brand}):'';
  pages.set(path,`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${meta(path,title,description,article)}
<link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="/assets/reader.css">
<link rel="stylesheet" href="/assets/launch.css">
<script defer src="/assets/navigation.js"></script>
${path==='/peptides/'?'<script defer src="/assets/directory.js"></script>':''}
${path==='/peptides/'?structured({'@type':'ItemList',name:title,numberOfItems:products.length,
  itemListElement:products.map((p,i)=>({'@type':'ListItem',position:i+1,name:p.name,url:origin+dossier(p)}))}):''}
<script defer src="/assets/measurement.js"></script>
${compound||path.startsWith('/vendors/')&&path!=='/vendors/'?'<script defer src="/assets/handoff.js"></script><link rel="stylesheet" href="/assets/handoff.css">':''}
${path==='/peptides/'||path==='/calculator/'?'<link rel="stylesheet" href="'+calculatorFiles[0]+'">\n<script defer src="'+calculatorFiles[1]+'"></script>':''}
${schema}${articleData}
</head><body${article?' data-article="true"':''}>
${image?ink+'\n':''}<div class="shell">
<div class="tape"><span>US &nbsp; // &nbsp; USD</span><b>We may earn a commission through affiliate links and codes.</b></div>
${masthead(section)}
<main>
<div class="lead"><div><span class="label">${article?urlLink('/articles/','← '+journal)+' / '+date(article.date):escape(eyebrow)}</span><h1>${escape(heading)}</h1>${compound?researchIntro(compound,stores):'<p>'+escape(description)+'</p>'}</div>
${image?`<img fetchpriority="high" width="1280" height="720" src="${image}" style="${imgStyle(compound)}" alt="Illustration of the ${escape(compound.name)} vial">`:''}</div>
${body}
</main>
<footer><b>Research use only</b><p>All listed compounds are for laboratory research use only, not for human or veterinary consumption. AminoAuditor makes no dosing, injection or medical claims.</p>
<div class="links"><a href="/articles/">${journal} · Articles</a><a href="/#privacy">Privacy policy</a><button type="button" data-privacy-settings>Analytics settings</button><a href="/#terms">Terms of use</a><a href="/#contact">Contact</a><a href="/feed.xml">RSS</a></div></footer>
</div></body></html>\n`);
}
const block=(heading,copy)=>`<section><h2>${escape(heading)}</h2>${copy}</section>`;
const list=rows=>`<div class="listing">${render(rows,([path,name,summary])=>`<a href="${path}"><strong>${escape(name)}</strong><span>${escape(summary)}</span><i aria-hidden="true">↗</i></a>`)}</div>`;
const storyList=data=>list(data.map(a=>[artLink(a),a.title,a.summary]));
const byProduct=p=>quotes.filter(q=>q.product===p.key);
const sizes=qs=>[...new Set(qs.map(q=>q.size))].sort((a,b)=>parseFloat(a)-parseFloat(b));
const terms=v=>quotes.find(o=>o.vendor===v.id)?.check.blocked?'Discount unavailable':v.first_single_pct?'30% on eligible first-order single vials, 10% on repeat orders':
  v.over_cents?'Automatic 10% on first orders over $200 at this store':v.buyer_discount_pct==null?'Discount rate unconfirmed':
  v.buyer_discount_pct+'% off'+(v.discount_first_only?' first orders':'');
const priceNote=`<p class="note">Catalog from ${stamp}. Selected prices checked through ${lastReview}. Estimates use returning-customer terms before tax and shipping. Unconfirmed discounts are excluded from estimates. Listings may have changed. <a href="/methodology/">How we calculate prices</a></p>`;
const linksFor=items=>list(items.map(p=>[dossier(p),p.name,sizes(byProduct(p)).join(' · ')]));
function calculator(inline=false){
  const entry=(field,title,units)=>`<div class="lab-entry">
    <label for="lab-${field}">${title}</label>
    <div class="lab-field">
      <input id="lab-${field}" type="text" inputmode="decimal" placeholder="0" spellcheck="false" aria-describedby="lab-error"${field==='target'?'':' required'}>
      <select id="${field}-unit" aria-label="${field==='mass'?'Mass':field==='volume'?'Volume':'Desired amount'} unit">
        ${units.map(([name,scale])=>'<option value="'+scale+'">'+name+'</option>').join('')}
      </select>
    </div></div>`;
  const form=`<div class="lab-interior">
    <form id="lab-math" autocomplete="off" novalidate hidden>
      <div class="lab-inputs">
        <div class="lab-bar"><span>Sample details</span><button class="lab-reset" type="reset">Reset</button></div>
        ${entry('mass','Total mass',[['mg',1],['µg',0.001],['g',1000]])}
        ${entry('volume','Final solution volume',[['mL',1],['µL',0.001],['L',1000]])}
        ${entry('target','Desired amount',[['µg',0.001],['mg',1]])}
        <fieldset class="lab-size">
          <legend>U-100 syringe capacity</legend>
          <div>${[30,50,100].map(n=>`<label><input type="radio" name="capacity" value="${n}"${n===100?' checked':''}><span>${n/100} mL</span></label>`).join('')}</div>
        </fieldset>
        <p id="lab-error" role="alert" hidden></p>
      </div>
      <div class="lab-answer">
        <div class="lab-reading">
          <label for="lab-draw">U-100 syringe reading</label>
          <output id="lab-draw" for="lab-mass lab-volume lab-target mass-unit volume-unit target-unit" aria-live="polite" aria-atomic="true">
            <span><b id="lab-units">—</b> <span id="lab-unit-name">units</span></span>
            <span><b id="lab-ml">—</b> mL</span>
          </output>
          <div class="lab-scale" aria-hidden="true">
            <div class="lab-track"><div id="lab-fill" hidden></div></div>
            <div id="lab-marks"></div>
          </div>
          <p id="lab-hint" role="status"></p>
        </div>
        <div class="lab-concentration">
        <label for="lab-result">Concentration</label>
        <output id="lab-result" for="lab-mass lab-volume mass-unit volume-unit" aria-live="polite" aria-atomic="true"><span><b>—</b> mg/mL</span> <span><b>—</b> µg/mL</span></output>
        <p id="lab-formula">Total mass ÷ final solution volume</p>
        </div>
      </div>
    </form>
    <noscript>Enable JavaScript to calculate concentration and volume. Divide the total mass in mg by the final volume in mL to find the concentration.</noscript>
    <p class="lab-notice"><strong>U-100 only.</strong> 100 scale units equal 1 mL. Check the markings on your syringe. Scale units measure volume, not peptide potency.</p>
    <p class="lab-notice">For laboratory research only. No dose or injection recommendations. Values stay in this browser tab.</p>
  </div>`;
  return inline?'<details id="calculator" class="lab-tool"><summary>Reconstitution calculator</summary>'+form+'</details>':'<section id="calculator" class="lab-tool" aria-label="Concentration and volume calculator">'+form+'</section>';
}
const topics=[
  ['GLP-1 receptors',['semaglutide','tirzepatide','retatrutide']],
  ['Growth hormone',['cjc-1295','sermorelin','ipamorelin','cjc-ipamorelin']],
  ['Cell repair',['ghk-cu','tb-500','bpc-tb-5-5','glow-70','klow-80']],
  ['Cell stress & inflammation',['kpv','glutathione','klow-80']],
  ['Nerve signaling',['selank','semax','pt-141']],
  ['Skin research',['snap-8','ghk-cu']],
  ['Energy metabolism',['mots-c','retatrutide','semaglutide','tirzepatide']]
];
const topicIDs=p=>topics.flatMap(([,keys],i)=>keys.includes(p.key)?[i]:[]);
for (const p of products) assert(topicIDs(p).length,p.key);
for (const [,keys] of topics) assert(keys.every(k=>productMap.has(k)));
function otherCompounds(p){
  const keys=new Set(topicIDs(p).flatMap(i=>topics[i][1]));
  keys.delete(p.key);
  return linksFor([...keys].slice(0,3).map(k=>productMap.get(k)));
}
function peptideDirectory(){
  return `<div id="index-tools" hidden>
    <div class="index-bar">
      <label class="index-search"><span aria-hidden="true"></span><input id="index-search" aria-label="Search compounds" placeholder="Search by name, topic or size" type="search" maxlength="80" autocomplete="off"></label>
      <select id="index-topic" aria-label="Research topic"><option value="">All research topics</option>${topics.map(([label],i)=>'<option value="'+i+'">'+escape(label)+'</option>').join('')}</select>
    </div>
    <div class="index-controls"><div role="group" aria-label="Compound type">
      <button type="button" data-kind="all" aria-pressed="true">All</button><button type="button" data-kind="single" aria-pressed="false">Singles</button><button type="button" data-kind="blend" aria-pressed="false">Blends</button>
    </div><span id="index-count" role="status"></span><button type="button" id="clear-index" hidden>Clear</button></div>
    <p id="no-compounds" hidden>No matches. Try a different name or clear your filters.</p></div>
  <ul class="peptide-index" role="list" aria-label="Research peptide index">${render(products,p=>`<li><a href="${dossier(p)}">
    <img width="80" height="80" ${Number(p.num)>4?'loading="lazy" ':''}decoding="async" src="${diagram(p)}" alt="">
    <strong>${escape(p.name)}</strong>
    <span class="focus-summary" data-type="${p.kind==='Blend'?'blend':'single'}" data-topics="${topicIDs(p).join(' ')}">${escape(research[p.key].summary)}</span>
    <span class="index-sizes">${sizes(byProduct(p)).map(s=>'<span>'+escape(s)+'</span>').join('')}</span>
    <i aria-hidden="true">↗</i>
  </a></li>`)}</ul>
  <p class="note diagram-note">For laboratory research only. Diagrams illustrate research concepts. Sizes refer to listed packages. Blend summaries describe the individual ingredients.</p>`;
}
function researchIntro(p,stores){
  const {summary,detail}=research[p.key];
  return `<p class="research-summary">${escape(summary)}</p>
    <p class="research-detail">${escape(detail)}</p>
    <div class="links research-links"><a href="#research">${p.kind==='Blend'?'Ingredient studies':'Research sources'} ↓</a>
    <a href="#prices">Compare ${stores} ${stores===1?'vendor':'vendors'} ↓</a></div>
    <div class="package-nav" role="navigation" aria-label="Jump to package price">${sizes(byProduct(p)).map((size,i)=>'<a href="#size-'+i+'">'+escape(size)+'</a>').join('')}</div>`;
}
function bibliography(p){
  const blend=p.kind==='Blend';
  const scope=blend?'These studies examine individual ingredients. They do not establish the effects of the blend.':
    'These sources describe the compound. They do not verify the identity, purity or effects of any vendor’s product.';
  return `<section id="research" class="research-sources"><h2>${blend?'Ingredient studies':'Research sources'}</h2>
    <p>${scope} All listings are for laboratory research only.</p>
    <ul>${render(research[p.key].refs,key=>{
      const [name,url]=references[key];
      return `<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(name)} <span aria-hidden="true">↗</span></a></li>`;
    })}</ul></section>`;
}
function transfer(q,v){
 if(q.state!=='listed')return '';
 const ref=new URLSearchParams({v:v.slug,p:q.product,s:q.size,u:q.order_url||v.store_url,via:'dossier'});
 const shouldCopy=q.direct&&!q.check.blocked;
 const label=!q.direct?'Visit store':shouldCopy?'Copy code &amp; open product':'Open product';
 return `<a class="jump" data-source-link href="/go?${escape(ref.toString())}" target="_blank" rel="noopener noreferrer sponsored" ${shouldCopy?'data-handoff="'+escape(v.affiliate_code)+'"':''}>${label} ↗</a>`;
}
const table=(rows,product)=>`<div class="scroll" tabindex="0" role="region" aria-label="Prices by package"><table><thead><tr><th>${product?'Vendor':'Compound'}</th><th>Size</th><th>List</th><th>Code</th><th>After code</th><th>Destination</th></tr></thead><tbody>
${render(rows,q=>{
  const v=byID.get(q.vendor),p=productMap.get(q.product);
  const report=reports.get(reportKey(q));
  const evidenceURL=unitURL(p,q.size).replace('#package-','#coa-')+'-'+v.id;
  const source=report?'<small>'+urlLink(evidenceURL,report.lot?'COA · Lot '+report.lot:'COA · No lot ID')+'</small>':evidence.directories[v.id]?'<small>'+urlLink(evidenceURL,'Library only')+'</small>':'<small>No COA link</small>';
  return `<tr><td>${product?urlLink(profile(v),v.name):urlLink(dossier(p)+"#size-"+sizes(byProduct(p)).indexOf(q.size),p.name)}${q.note?'<small>'+escape(q.note)+'</small>':''}<small>${q.reviewed?'Price '+date(q.reviewed):'Snapshot '+stamp}</small><small>${q.out?'Sold out':q.note==='Backorder'?'Backorder':'Listed'} · ${date(q.stock_checked||q.reviewed||config.catalogDate)}</small>${source}</td><td>${escape(q.size)}</td><td>${usd(q.cents)}</td><td>${q.check.blocked?'—':escape(v.affiliate_code||'—')}<small>${escape(q.check.text)}</small></td><td>${q.out?'Sold out':q.est==null?'Unconfirmed':usd(q.est)}</td><td>${transfer(q,v)}</td></tr>`;
})}</tbody></table></div>`;
page({path:'/calculator/',section:'/calculator/',eyebrow:'AminoAuditor // Lab tools',title:'Reconstitution calculator',
  description:'Calculate concentration and convert a desired amount to mL and U-100 syringe units.',
  body:calculator()});
page({path:'/peptides/',section:'/peptides/',eyebrow:'Index // '+products.length+' compounds',title:'Research Peptide Price Index',
  description:'See what researchers study each compound for. Select a name to explore the evidence and compare prices by vial size.',
  body:calculator(true)+peptideDirectory()+priceNote});
page({path:'/vendors/',section:'/vendors/',eyebrow:'Directory // '+live.length+' vendors',title:'Research Peptide Vendors and Discount Terms',
  description:'Compare store-specific discount rules, first-order restrictions and price listings. Inclusion in this directory does not establish batch quality.',
  body:list(live.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(v=>[profile(v),v.name,terms(v)]))+priceNote});
for(const p of products){
  const qs=byProduct(p), packs=sizes(qs), stores=new Set(qs.map(q=>q.vendor)).size;
  const related=articles.filter(a=>a.related.includes(p.key));
  const rows=packs.map((size,i)=>{
    const subset=qs.filter(q=>q.size===size).sort((a,b)=>(a.est??Infinity)-(b.est??Infinity)||a.cents-b.cents);
    const best=subset.find(q=>q.est!=null);
    const summary=best?`Lowest estimate ${usd(best.est)} · ${escape(best.store)}`:'No confirmed estimate';
    return `<section id="size-${i}"><h2>${escape(size)}</h2><div class="actions"><p>${summary}</p><a class="cta" href="${unitURL(p,size)}">Compare in catalog →</a></div>${table(subset,true)}</section>`;
  }).join('\n');
  page({path:dossier(p),section:'/peptides/',title:p.name+' Price Comparison',heading:p.name+' prices',image:img(p),compound:p,stores,
    description:`Compare ${p.name} listings from ${stores} ${stores===1?'vendor':'vendors'} for ${packs.join(', ')}. See list prices, codes and estimates for each package.`,
    eyebrow:'Spec // '+p.num+' · '+p.kind,body:'<div id="prices">'+priceNote+rows+'</div>'+bibliography(p)+
      block('Certificates of analysis',`<p>Compare the product, size and lot on your vial with the original COA. A published report covers the sample tested. The vendor may ship a different lot.</p>`+
        list(packs.map(size=>{
          const count=qs.filter(q=>q.size===size && reports.has(reportKey(q))).length;
          return [unitURL(p,size).replace('#package-','#coa-'),p.name+' · '+size,count?count+' published '+(count===1?'report':'reports')+' →':'Check vendor sources →'];
        })))+
      block('Related comparisons',otherCompounds(p))+
      (related.length?block('Related reading',storyList(related)):block(journal,'<p>'+urlLink('/articles/','Read about pricing, discount rules and evidence')+'</p>'))});
}
for(const v of live){
  const qs=quotes.filter(q=>q.vendor===v.id);
  const items=products.filter(p=>qs.some(q=>q.product===p.key));
  const prices=items.flatMap(p=>qs.filter(q=>q.product===p.key).sort((a,b)=>parseFloat(a.size)-parseFloat(b.size)));
  page({path:profile(v),section:'/vendors/',title:v.name+' Prices and Discount Code',heading:v.name,
    description:`${v.name} · ${v.affiliate_code} · ${terms(v)}. Compare ${qs.length} package listings across ${items.length} ${items.length===1?'compound':'compounds'}.`,
    eyebrow:'Vendor // '+new URL(v.store_url).hostname,
    body:priceNote+block('Package prices',table(prices,false))+block('Compare vendors','<p>Choose a compound above to compare prices across stores. Open the catalog to select a vendor or build a Manifest. '+urlLink('/vendors/','All vendor terms')+'</p>')});
}
page({path:'/methodology/',section:'/methodology/',eyebrow:'Method // Pricing',title:'How AminoAuditor Compares Peptide Prices',
  description:'How we use posted prices, calculate discounts, rank eligible offers and handle missing documentation.',
  body:'<div class="copy">'+[
    ['01 · Match the package',`Our catalog has ${quotes.length} entries from ${live.length} affiliate vendors. We group matching packages. We compare mass separately from volume and keep blends distinct from their individual ingredients. We do not claim to cover every market or vendor.`],
    ['02 · Calculate the estimate','Apply one eligible discount to the listed order unit and round to the nearest cent. For example, $34.99 at 20% off rounds to $27.99. Divide the rounded result by the listed amount for a unit cost. Catalog prices exclude tax, shipping, code stacking and free units. Manifest compares standard shipping for the contiguous US. If the threshold basis is unspecified and gross and discounted totals give different answers, the fee remains unknown. A quote you enter applies only to that store and basket.'],
    ['03 · Compare like orders','These pages use returning-customer rates. In the catalog, enable first-order terms only if eligible. The Manifest checks minimums by store. Sold-out listings and unconfirmed or expired discounts have no ranked estimate. A price observation does not verify a coupon. Code feedback is a signal for review. Only reports with a lot identifier qualify for the lot filter. We have not verified all offers at checkout.'],
    ['04 · Disclose commercial relationships','AminoAuditor may earn commissions on affiliate links and codes. The price sort uses estimated prices, without a commission factor. A vendor listing is not a certification of product quality.'],
    ['05 · Publish corrections','Our articles distinguish dated catalog observations from hypothetical calculations. We identify the author and revision date. For a correction, send the public listing, size and date to holisticagrangi@gmail.com. Please leave out health, payment and order information.']
  ].map(([h,t])=>block(h,'<p>'+escape(t)+'</p>')).join('')+'</div>'+block('Further reading',storyList(articles))});
page({path:'/articles/',section:'/articles/',eyebrow:'AminoAuditor // Articles',heading:journal,title:journal+' | Peptide Prices and Vendor Comparisons',
  description:'Discussions about price differences, discount rules and the evidence behind research listings, based on the AminoAuditor catalog.',
  body:storyList(articles)+block('Follow '+journal,`<div class="links"><a href="/feed.xml">RSS feed</a><a href="/methodology/">Editorial and pricing method</a>${config.newsletterUrl?'<a rel="noopener noreferrer" href="'+escape(config.newsletterUrl)+'">Subscribe by email</a>':''}</div>`)});
for(const a of articles){
  page({path:artLink(a),section:'/articles/',article:a,eyebrow:journal+' // '+date(a.date),title:a.title,description:a.summary,
    body:`<div class="copy"><p class="note">By ${escape(a.author)} · ${a.updated?'Updated '+date(a.updated):'Published '+date(a.date)}</p>
    ${render(a.sections,([head,...paragraphs])=>block(head,render(paragraphs,p=>'<p>'+escape(p)+'</p>')))}
    ${block('Source and disclosure','<p>Source: AminoAuditor catalog, '+date(a.snapshot||a.date)+'. We may earn commissions through vendor links and codes. '+urlLink('/methodology/','Read our methodology')+'</p>')}</div>
    ${block('Related comparisons',linksFor(a.related.map(k=>productMap.get(k))))}
    ${block('More from '+journal,storyList(articles.filter(b=>b!==a).slice(0,3)))}`});
}
function save(file,content) {
  const target=root+file;
  if(process.argv.includes('--check')){
    assert(existsSync(target) && read(file)===content,'Regenerate '+file);
  }else{
    mkdirSync(target.slice(0,target.lastIndexOf('/')),{recursive:true});
    writeFileSync(target,content);
  }
}
// The banner links to a shareable, script-independent copy of the same policy as the home dialog.
const policy=home.match(/<template id="privacy">([\s\S]*?)<\/template>/)?.[1];
assert(policy?.includes('Optional Meta advertising'),'Missing privacy policy');
page({path:'/privacy/',section:'/privacy/',title:'Privacy Policy',eyebrow:'AminoAuditor // Privacy',
  description:'You can change your analytics and advertising choices at any time. Store links work either way.',
  body:'<section class="links"><button type="button" data-privacy-settings>Analytics settings</button></section><section class="copy">'+
    policy.replaceAll('<h3>','</section><section class="copy"><h2>').replaceAll('</h3>','</h2>')+'</section>'});
save('privacy/index.html',versionConsent(pages.get('/privacy/')));
pages.delete('/privacy/');
const oldMap=existsSync(root+'sitemap.xml')?read('sitemap.xml'):'';
for(const [url,html] of pages)save(url.slice(1)+'index.html',versionConsent(html));
for(const [,url] of oldMap.matchAll(/<loc>https:\/\/aminoauditor\.com(\/(?:peptides|vendors|articles)\/[a-z0-9-]+\/)<\/loc>/g)){
  const file=url.slice(1)+'index.html';
  if(!pages.has(url)&&existsSync(root+file)&&read(file).includes('<div class="shell">')){
    assert(!process.argv.includes('--check'),'Stale page '+file);
    unlinkSync(root+file);
  }
}
save('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${render([...pages.keys()],path=>'<url><loc>'+origin+path+'</loc></url>')}
</urlset>\n`);
save('robots.txt',`User-agent: *
Allow: /
Disallow: /api/
Disallow: /activity
Disallow: /admin
Disallow: /go?
Sitemap: ${origin}/sitemap.xml
`);
save('feed.xml',`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${journal} | AminoAuditor</title><link>${origin}/articles/</link>
<atom:link href="${origin}/feed.xml" rel="self" type="application/rss+xml"/>
<description>Price comparisons and catalog research.</description>
${render(articles,a=>`<item><title>${escape(a.title)}</title><link>${origin+artLink(a)}</link><guid>${origin+artLink(a)}</guid><description>${escape(a.summary)}</description><pubDate>${new Date(a.date+'T00:00:00Z').toUTCString()}</pubDate></item>`)}
</channel></rss>\n`);
console.log(pages.size+' public pages, '+quotes.length+' listings, '+articles.length+' articles.');

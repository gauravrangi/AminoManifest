// Run with Node 24 after installing Wrangler 4 locally. No account or live credentials needed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { createServer } from 'node:net';
import { runInNewContext } from 'node:vm';

const dir = mkdtempSync(join(tmpdir(), 'aa-worker-'));
const cli = join(process.cwd(), 'node_modules/wrangler/bin/wrangler.js');
const token = crypto.randomUUID(), partnerKey=crypto.randomUUID();
const bearer = { Authorization:'Bearer ' + token };
const env = { ...process.env, NODE_ENV:'test', WRANGLER_SEND_METRICS:'false', WRANGLER_HIDE_BANNER:'true' };
for (const k in env) if (/^(CLOUDFLARE_|CF_|ADMIN_TOKEN)/.test(k)) delete env[k];
const options = { cwd:dir, env, stdio:'pipe' };
const run = (...args) => execFileSync(process.execPath, [cli, ...args], options);
const file = path => readFileSync(path, 'utf8');
let origin, server, logs = '';
const get = (path, headers = {}, init = {}) => fetch(origin + path, { redirect:'manual', headers, ...init });
const post = (path, data, headers = bearer) => get('/api/admin/' + path,
  { 'Content-Type':'application/json', ...headers }, { method:'POST', body:JSON.stringify(data) });
const go = (v,u,params={}) => '/go?' + new URLSearchParams({ v, u, ...params });
const metrics = async (range='all') => (await get('/api/admin/metrics?range=' + range,bearer)).json();
async function freePort() {
  const s=createServer();
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  const port=s.address().port;
  await new Promise(resolve=>s.close(resolve));
  return port;
}
before(async()=>{
  for (const path of ['wrangler.jsonc','src','AminoAuditor-Draft-10','schema.sql']) {
    cpSync(path, join(dir,path), {recursive:true});
  }
  writeFileSync(join(dir,'.dev.vars'),'ADMIN_TOKEN='+token+'\n',{mode:0o600});
  const cfg=JSON.parse(file('wrangler.jsonc'));
  cfg.vars={PARTNER_WEBHOOK_KEYS:JSON.stringify({'veratis-bio':partnerKey}),PARTNER_SUBIDS:{'vng-labs':'subid'}};
  writeFileSync(join(dir,'wrangler.jsonc'),JSON.stringify(cfg));
  for (let i=0; i<2; i++) run('d1','execute','DB','--local','--file=schema.sql');
  const port = await freePort();
  origin='http://127.0.0.1:'+port;
  server=spawn(process.execPath,[cli,'dev','--local','--port',String(port),'--ip','127.0.0.1',
    '--inspector-port',String(await freePort()),'--no-show-interactive-dev-session'],options);
  for (const stream of [server.stdout,server.stderr]) stream.on('data',buf=>logs+=buf);
  for (let i=0;i<150 && server.exitCode===null;i++) {
    try { if ((await get('/')).ok) return; } catch {}
    await wait(200);
  }
  throw new Error(logs.slice(-1500));
});
after(async()=>{
  if (server && server.exitCode===null) {
    const done = new Promise(resolve=>server.once('close',resolve));
    server.kill('SIGTERM');
    await done;
  }
  rmSync(dir,{recursive:true,force:true});
});

test('static files and the complete offer matrix preserve vendor destinations and UTM data',async()=>{
  const root='AminoAuditor-Draft-10/';
  for(const path of ['','assets/app.js','assets/catalog.js','assets/site.css']){
    assert.equal(await (await get('/'+path)).text(),file(root+(path||'index.html')));
  }
  const app=file(root+'assets/app.js');
  const catalog=file(root+'assets/catalog.js');
  const code=app.slice(app.indexOf('function trackedVendor'),app.indexOf('function vendorLink'));
  const {vendors,offersBySize,destination}=runInNewContext(catalog+'\n'+code+
    '\n;({vendors,offersBySize,destination})',{
      pack:p=>p.size,selectable:o=>o.state==='listed',URLSearchParams,
      aaMeasure:{campaign:()=> new URLSearchParams('utm_source=qa_test&utm_medium=email&utm_campaign=a-b')},location:{protocol:'https:',search:'?utm_source=qa%20test&utm_medium=email&utm_campaign=A%26B&keep=private'}
    });
  for (const q of offersBySize){
    const v=vendors.find(v=>v.id===q.vendor);
    const o={...q,slug:v.slug,storeUrl:v.store_url};
    const p={key:q.product,size:q.size};
    for (const page of ['cards','compare','dossier','manifest']){
      const href=destination(p,o,page);
      if(q.state!=='listed'){assert.equal(href,''); continue;}
      const url=new URL(href.replaceAll('&amp;','&'),origin);
      assert.equal(url.pathname,'/go');
      const params=Object.fromEntries(url.searchParams);
      assert.deepEqual(params,{v:v.slug,p:q.product,s:q.size,via:page,u:q.order_url||v.store_url,
        utm_source:'qa_test',utm_medium:'email',utm_campaign:'a-b'});
    }
  }
  assert.equal((app.match(/rel="noopener noreferrer sponsored"/g)||[]).length,3);
  assert.match(file(root+'assets/catalog-view.js'),/rel="noopener noreferrer sponsored"/);
});
test('private login, signed session, origin checks, logout and bearer API',async()=>{
  const login=await get('/admin');
  assert.equal(login.headers.get('x-robots-tag'),'noindex, nofollow');
  assert.match(login.headers.get('cache-control'),/no-store/);
  assert.equal(login.headers.get('referrer-policy'),'same-origin');
  assert.doesNotMatch(await login.text(),/Vendor leaderboard/);
  for(const path of ['metrics','conversions','payouts','clicks.csv','conversions.csv','import','import/preview']){
    assert.equal((await get('/api/admin/'+path)).status,401);
  }
  const attempt = value => get('/admin/login',{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},
    {method:'POST',body:new URLSearchParams({token:value})});
  assert.equal((await attempt('wrong')).status,401);
  const ok=await attempt(token);
  assert.equal(ok.status,303);
  const cookie=ok.headers.get('set-cookie');
  assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);
  assert.ok(!cookie.includes(token));
  const Cookie=cookie.split(';')[0];
  assert.match(await (await get('/admin',{Cookie})).text(),/Vendor leaderboard/);
  assert.equal((await get('/api/admin/metrics',{Cookie})).status,200);
  assert.equal((await get('/api/admin/metrics',{Cookie:Cookie.slice(0,-4)+'abb='})).status,401);
  assert.equal((await get('/api/admin/metrics',{Cookie, Authorization:'Bearer wrong'})).status,401);
  assert.equal((await post('payouts',{}, {Cookie,Origin:'https://external.invalid'})).status,403);
  const logout=await get('/admin/logout',{Cookie,Origin:origin},{method:'POST'});
  assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await get('/api/admin/metrics?range=invalid',bearer)).status,400);
});
test('invalid partners, schemes and ambiguous destinations give 400',async()=>{
  for(const u of ['https://other.invalid','https://vnglabs.com.other.invalid','http://vnglabs.com',
    'https://sub.vnglabs.com','https://user@vnglabs.com','https://vnglabs.com:9999','not a URL','//vnglabs.com','']){
    const r=await get(go('vng-labs',u));
    assert.equal(r.status,400);
    assert.equal(r.headers.get('location'),null);
    assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');
  }
  assert.equal((await get(go('ouralus','https://vnglabs.com'))).status,400);
  assert.equal((await get(go('vng-labs','https://vnglabs.com')+'&u=https://vnglabs.com')).status,400);
  assert.equal((await metrics()).totals.clicks,0);
});
test('all 19 domains and www variants log one event and retain attribution',async()=>{
  const inputs=[
    ['arctic-lab-supply','arcticlabsupply.com'],['peeps-and-peps','peepsandpeps.com'],['zova-labs','zovalabs.co'],
    ['bench-grade-peptides','benchgradepeptides.com'],['peptide-express','peptide.express'],['arizen-bio-labs','arizenbiolabs.com'],
    ['origin-research','originlabsresearch.com'],['ouralus','ouralus.com'],['validated-peptides','validatedpeptides.com'],
    ['veratis-bio','veratisbio.com'],['vng-labs','vnglabs.com'],['void-research','voidresearch.shop'],
    ['giga-compounds','gigacompounds.com'],['nexa-labs','nexalabs.shop'],['one-aminos','oneaminos.com'],
    ['ignite-peptides','ignitepeptides.com'],['nura-peptide','nurapeptide.com'],['peptriva','peptriva.com'],['biolinx-labs','biolinxlabs.com']
  ];
  for (const [v,host] of inputs) for (const sub of ['','www.']){
    const target='https://'+sub+host+'/item/?ref=A%26B&size=5&subid=already-set#details';
    const r=await get(go(v,target,{p:'spec',s:'5 mg',utm_source:'test',utm_medium:'email',utm_campaign:'QA'}),
      {Cookie:'aa_measure=on','User-Agent':'Test Mobile',Referer:'https://example.org/page?secret=private'});
    assert.equal(r.status,302);
    assert.equal(r.headers.get('location'),target);
    assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');
  }
  for(let i=0;i<40&&(await metrics()).totals.clicks!==38;i++)await wait(50);
  const m=await metrics();
  assert.equal(m.totals.clicks,38);
  assert.equal(m.vendors.length,19);
  assert.equal(m.products[0].share_pct,100);
  assert.equal(m.daily.reduce((n,v)=>n+v.clicks,0),38);
  const csv=await (await get('/api/admin/clicks.csv?range=all',bearer)).text();
  assert.match(csv,/"https:\/\/example.org","test","email","qa"/);
  assert.match(csv,/"mobile"/);
  assert.doesNotMatch(csv,/secret=private/);
});
test('manual API, invalid input, duplicate protection and range accounting',async()=>{
  const sale={vendor:'VNG Labs',order_ref:'S-1',commission_usd:10.25,order_total_usd:'$101.50',status:'approved'};
  const payout={vendor:'vng-labs',amount_usd:'6.20',method:'Cash App',reference:'P-1'};
  for (const value of [-1,'bad','0.001',null]) assert.equal((await post('conversions',{...sale,commission_usd:value})).status,400);
  assert.equal((await post('conversions',{...sale,created_at:'2025-02-30'})).status,400);
  assert.equal((await post('conversions',sale)).status,201);
  assert.equal((await post('conversions',sale)).status,409);
  assert.equal((await post('payouts',payout)).status,201);
  assert.equal((await post('payouts',payout)).status,409);
  const row=(await metrics()).vendors.find(v=>v.vendor==='vng-labs');
  assert.equal(row.balance,4.05);assert.equal(row.epc,5.125);assert.equal(row.conversion_pct,50);
  assert.equal((await post('conversions',{...sale,order_ref:'S-2',created_at:'2001-09-01'})).status,201);
  for(const range of ['today','7d','30d'])assert.equal((await metrics(range)).totals.sales,1);
  assert.equal((await metrics()).totals.sales,2);
});
test('mapped CSV, quoted fields, rejected batch, repeat import and safe export',async()=>{
  const csv='\ufeffRef#,Gross,Reward,Notes,Date\r\nx1,"$1,200.50",40.10,"line 1,\nline ""2""",02/03/2026\r\nx2,25,1.99,=1+1,2026-02-04';
  const preview=await (await post('import/preview',{csv})).json();
  assert.equal(preview.count,2);
  const data={csv,mapping:{order_ref:0,order_total_usd:1,commission_usd:2},vendor:'ouralus'};
  assert.equal((await post('import',{...data,csv:csv.replace('1.99','no')})).status,400);
  assert.equal((await metrics()).totals.sales,2);
  assert.deepEqual(await (await post('import',data)).json(),{inserted:2,duplicates:0});
  assert.deepEqual(await (await post('import',data)).json(),{inserted:0,duplicates:2});
  const totals=(await metrics()).totals;
  assert.equal(totals.commission,62.59);assert.equal(totals.balance,56.39);assert.equal(totals.pending,42.09);
  const csvOut=await (await get('/api/admin/conversions.csv?range=all',bearer)).text();
  assert.match(csvOut,/"api"/);assert.match(csvOut,/"csv"/);assert.match(csvOut,/"'=1\+1"/);
  assert.match(csvOut,/line 1,\nline ""2""/);
});

test('vendor credits stay separate and a 500-row import streams across CSV pages',async()=>{
  const before=(await metrics()).totals;
  const payout={vendor:'zova-labs',amount_usd:100,method:'Bank',reference:'cash'};
  assert.equal((await post('payouts',payout)).status,201);
  const afterPayout=(await metrics()).totals;
  assert.equal(afterPayout.balance,-43.61);
  assert.equal(afterPayout.outstanding,before.outstanding);
  const fields='order_ref,order_total_usd,commission_usd';
  const rows=Array.from({length:500},(_,i)=>'B-'+i+',0.15,0.01');
  const csv=[fields,...rows].join('\n');
  assert.equal((await post('import',{vendor:'vng-labs',csv:csv+'\nextra,0.15,0.01'})).status,400);
  const r=await get('/api/admin/import?vendor=vng-labs',{...bearer,'Content-Type':'text/csv'},{method:'POST',body:csv});
  assert.deepEqual(await r.json(),{inserted:500,duplicates:0});
  const out=await (await get('/api/admin/conversions.csv?range=all',bearer)).text();
  assert.equal((out.match(/"B-\d+"/g)||[]).length,500);
  assert.equal((await metrics()).totals.commission,67.59);
});

test('site events need consent, a recognized name and a matching origin',async()=>{
  const postEvent=(event,headers)=>get('/activity',headers,{method:'POST',body:event});
  const headers={Origin:origin,Cookie:'aa_measure=on'};
  assert.equal((await postEvent('page_view',{Origin:origin})).status,403);
  assert.equal((await postEvent('page_view',{...headers,'Sec-GPC':'1'})).status,403);
  assert.equal((await postEvent('page_view',{...headers,Origin:'https://example.com'})).status,403);
  assert.equal((await postEvent('query=private',headers)).status,400);
  for(const event of ['page_view','code_copy','code_copy'])assert.equal((await postEvent(event,headers)).status,204);
  for(let i=0;i<40 && (await metrics()).actions[0]?.total!==2;i++)await wait(50);
  assert.deepEqual((await metrics()).actions,[{action:'code_copy',total:2},{action:'page_view',total:1}]);
});
test('optional partner pilot, consent, campaign matching, CSV, mismatches and replay',async()=>{
  const path=go('vng-labs','https://vnglabs.com/?ref=AUDIT',{utm_campaign:'Launch_1',utm_source:'journal',utm_medium:'email',p:'kpv'});
  const cookie={Cookie:'aa_measure=on'};
  for(const headers of [{},{Cookie:'aa_measure=off'},{...cookie,'Sec-GPC':'1'}]){
    assert.equal((await get(path,headers)).headers.get('location'),'https://vnglabs.com/?ref=AUDIT');
  }
  const redirect=await get(path,cookie);
  const dest=new URL(redirect.headers.get('location'));
  const click_ref=dest.searchParams.get('subid');
  assert.equal(dest.searchParams.get('ref'),'AUDIT');
  assert.match(click_ref,/^[0-9a-f-]{36}$/);
  const sale={vendor:'vng-labs',order_ref:'AA-77',order_total_usd:90,commission_usd:15,status:'approved',click_ref};
  assert.equal((await post('conversions',{...sale,click_ref:'not-an-id'})).status,400);
  assert.equal((await post('conversions',sale)).status,201);
  assert.equal((await post('conversions',{...sale,click_ref:crypto.randomUUID()})).status,409);
  assert.equal((await post('conversions',{...sale,vendor:'zova-labs'})).status,201);
  const csv='vendor,order_ref,order_total_usd,commission_usd,status,subid\nvng-labs,AA-78,50,9,paid,'+click_ref+'\nvng-labs,AA-79,50,5,pending,'+click_ref;
  assert.deepEqual(await (await post('import',{csv})).json(),{inserted:2,duplicates:0});
  assert.deepEqual(await (await post('import',{csv})).json(),{inserted:0,duplicates:2});
  const campaigns=()=>metrics().then(m=>m.campaigns.find(r=>r.utm_campaign==='launch_1'));
  for(let i=0;i<20 && !(await campaigns());i++)await wait(50);
  assert.deepEqual(await campaigns(),{utm_campaign:'launch_1',utm_source:'journal',utm_medium:'email',clicks:1,sales:3,confirmed_cents:2400});
  for(const name of ['clicks','conversions']){
    const csvText=await (await get('/api/admin/'+name+'.csv?range=all',bearer)).text();
    assert(csvText.includes(click_ref));assert(csvText.includes('click_ref'));
    if(name==='clicks')assert.equal(csvText.split('\n').filter(line=>line.includes('"kpv"')).length,1);
  }
});
test('generated sitemap and all catalog pages resolve as canonical HTML',async()=>{
  const xml=await (await get('/sitemap.xml')).text();
  const urls=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
  const titles=new Set(),descriptions=new Set();
  assert(urls.includes('https://aminoauditor.com/calculator/'));
  assert.equal(new Set(urls).size,urls.length);
  assert.equal(urls.filter(url=>url.includes('/peptides/')).length,20);
  assert.equal(urls.filter(url=>url.includes('/vendors/')).length,16);
  for(const canonical of urls){
    const path=new URL(canonical).pathname;
    const res=await get(path);
    assert.equal(res.status,200,path);
    const html=await res.text();
    assert(html.includes('rel="canonical" href="'+canonical+'"'),path);
    assert.equal((html.match(/<h1\b/g)||[]).length,1);
    assert(html.includes('href="/calculator/"'),path);
    if (path==='/calculator/' || path==='/peptides/') {
      assert(html.includes('id="lab-math"'));
      for(const ext of ['css','js']){
        const asset=html.match(new RegExp('/assets/calculator[.]'+ext+'[?]v=[0-9a-f]{12}'));
        assert(asset);
        assert.equal((await get(asset[0])).status,200);
      }
    }
    const title=html.match(/<title>([^<]+)<\/title>/)?.[1];
    const description=html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert(title && !titles.has(title),path+' missing or duplicate title');
    assert(description && !descriptions.has(description),path+' missing or duplicate description');
    titles.add(title);descriptions.add(description);
    const schema=[...html.matchAll(/<script type="application\/ld\+json">(.+?)<\/script>/g)].map(m=>JSON.parse(m[1]));
    assert(schema.length && schema.every(item=>item['@context']==='https://schema.org'));
    if(path==='/peptides/'){
      const index=schema.find(item=>item['@type']==='ItemList');
      assert.equal(index.numberOfItems,19);
      assert.deepEqual(index.itemListElement.map(e=>e.url),urls.filter(url=>url.match(/\/peptides\/[^/]+\/$/)));
    }
    if(/^\/peptides\/[^/]+\/$/.test(path)){
      assert(html.includes('Related comparisons'));
      for(const [,id] of html.matchAll(/href="#(size-\d+)"/g))assert(html.includes('id="'+id+'"'));
    }
    for(const [,dest] of html.matchAll(/<a [^>]*href="(\/[^"#?]*)/g)){
      if(dest==='/go'){
        assert.match(html,/data-source-link href="\/go\?v=[a-z0-9-]+&amp;p=[a-z0-9-]+&amp;s=[0-9]+\+mg&amp;u=https%3A%2F%2F/);
        continue;
      }
      if(dest!=='/feed.xml')assert(urls.includes('https://aminoauditor.com'+dest),path+' broken link '+dest);
    }
    assert(!html.includes('undefined'));
    assert(!path.startsWith('/admin')&&!path.startsWith('/go'));
  }
  assert.match(await (await get('/robots.txt')).text(),/Sitemap: https:\/\/aminoauditor.com\/sitemap.xml/);
  assert.match(await (await get('/feed.xml')).text(),/<item>/);
  assert.equal((await get('/peptides/missing/')).status,404);
});
test('the directory, product summaries and research sources correspond to each catalog ID',async()=>{
  const {entries,references}=JSON.parse(file('scripts/compounds.json'));
  const {products}=runInNewContext(file('AminoAuditor-Draft-10/assets/catalog.js')+'\n;({products})');
  const index=await (await get('/peptides/')).text();
  const home=await (await get('/')).text();
  const notes=JSON.parse(home.match(/id="aa-notes">([^<]+)<\/script>/)[1]);
  const links=[...index.matchAll(/<li><a href="(\/peptides\/[^"]+\/)">([\s\S]*?)<\/a><\/li>/g)];
  assert.equal(links.length,products.length);
  for(const [i,p] of products.entries()){
    const [,path,row]=links[i];
    assert.equal(path,'/peptides/'+p.key+'/');
    const thumbnail='/assets/schematics/'+p.key+'.svg';
    assert(row.includes('src="'+thumbnail+'"'));
    assert(row.indexOf('<img')<row.indexOf('<strong>'));
    const image=await get(thumbnail);
    assert.equal(image.status,200);
    assert.match(image.headers.get('content-type'),/^image\/svg\+xml/);
    const graphic=await image.text();
    assert.equal(graphic,file('AminoAuditor-Draft-10'+thumbnail));
    assert(graphic.includes('<title id="title-'+p.num+'">'+p.name.split(' (Bremelanotide)')[0]+' —'));
    assert.match(graphic,/viewBox="0 0 96 96"/);
    assert.doesNotMatch(graphic,/<(?:script|foreignObject|image|use)\b|\s(?:href|on\w+)=/i);
    const html=await (await get(path)).text();
    const {summary,detail,refs}=entries[p.key];
    const escaped=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    assert.equal(notes[p.key],summary);
    assert(row.includes(escaped(summary)) && html.includes(escaped(summary)) && html.includes(escaped(detail)));
    for(const ref of refs)assert(html.includes('href="'+escaped(references[ref][1])+'"'));
  }
});
test('all public URLs serve share metadata, images and crawlable navigation without JS',async()=>{
  const sitemap=await (await get('/sitemap.xml')).text();
  const images=new Set();
  for(const [,url] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)){
    const path=new URL(url).pathname;
    const html=await (await get(path)).text();
    const meta=new Map([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]+)"/g)].map(([,k,v])=>[k,v]));
    assert.equal(meta.get('og:url'),url);
    assert.equal(meta.get('og:type'),path.startsWith('/articles/')&&path!=='/articles/'?'article':'website');
    assert.equal(meta.get('og:image:width'),'1200');
    assert.equal(meta.get('og:image:height'),'630');
    assert.equal(meta.get('twitter:card'),'summary_large_image');
    for(const key of ['title','description','image','image:alt']){
      assert.ok(meta.get('og:'+key));
      assert.equal(meta.get('twitter:'+key),meta.get('og:'+key));
    }
    const src=meta.get('og:image');
    assert.equal(src,meta.get('og:image:secure_url'));
    assert.match(src,/^https:\/\/aminoauditor\.com\/assets\/share\/[a-z0-9-]+\.jpg$/);
    const header=html.match(/<header class="aa-header">([\s\S]*?)<\/header>/)[1];
    for(const name of ['vendors','peptides','methodology','articles'])assert(header.includes('href="/'+name+'/"'));
    if(images.has(src))continue;
    images.add(src);
    const asset=await get(new URL(src).pathname);
    assert.equal(asset.status,200,src);
    assert.match(asset.headers.get('content-type'),/^image\/jpeg/);
    const bytes=Buffer.from(await asset.arrayBuffer());
    assert.ok(bytes.length<300000 && bytes.readUInt16BE(0)===0xffd8);
    // Read the baseline or progressive JPEG frame size without a native decoder.
    let offset=2;
    while(offset<bytes.length-9 && ![0xffc0,0xffc2].includes(bytes.readUInt16BE(offset))){
      offset+=2+bytes.readUInt16BE(offset+2);
    }
    assert.deepEqual([bytes.readUInt16BE(offset+7),bytes.readUInt16BE(offset+5)],[1200,630],src);
  }
  const icon=Buffer.from(await (await get('/assets/share/touch-v1.png')).arrayBuffer());
  assert.deepEqual([icon.readUInt32BE(16),icon.readUInt32BE(20)],[180,180]);
});
test('evidence source safely handles malformed and missing links',()=>{
  const app=file('AminoAuditor-Draft-10/assets/app.js');
  const source=runInNewContext(app.slice(app.indexOf('function evidenceSource'),app.indexOf('function evidencePage'))+';evidenceSource',{URL});
  for(const value of [null,{}, {url:'not-a-url'}, {order_url:'javascript:foo'}]) assert.equal(source(value),'Not supplied');
  assert.equal(source({order_url:'bad',storeUrl:'https://example.com/'}),'example.com');
});

test('daily repeat estimate, consent, placement, previews and raw clicks reconcile',async()=>{
  const start=await metrics();
  const target='https://vnglabs.com/?ref=AUDIT';
  const path=go('vng-labs',target,{via:'manifest',p:'first_test',utm_source:'daily'});
  const yes={Cookie:'aa_measure=on'};
  const first=await get(path,yes);
  const marker=first.headers.get('set-cookie');
  assert.match(marker,/^aa_counted=\d{4}-\d{2}-\d{2}; Expires=.*00:00:00 GMT; Path=\/go; Secure; SameSite=Lax$/);
  const consent={Cookie:'aa_measure=on; '+marker.split(';')[0]};
  const repeat=await get(path,consent);
  assert.equal(repeat.headers.get('set-cookie'),null);
  assert(new URL(repeat.headers.get('location')).searchParams.has('subid'));
  assert((await get(path,{Cookie:'aa_measure=on; aa_counted=2000-01-01'})).headers.has('set-cookie'));
  for(const headers of [{...yes,'User-Agent':'Slackbot-LinkExpanding 1.0'},{...yes,'Sec-Purpose':'prefetch;prerender'},
    {...yes,'User-Agent':'facebookexternalhit/1.1'}, {...consent,'Sec-GPC':'1'}, {Cookie:'aa_measure=off'}, {}]){
    const r=await get(path,headers);
    assert.equal(r.headers.get('location'),target);
    assert.equal(r.headers.get('set-cookie'),null);
  }
  for(let i=0;i<40&&(await metrics()).totals.clicks<start.totals.clicks+9;i++)await wait(50);
  const m=await metrics();
  assert.equal(m.totals.clicks,start.totals.clicks+9);
  assert.equal(m.totals.sales,start.totals.sales);
  assert.equal(Object.values(m.quality).reduce((a,b)=>a+b),m.totals.clicks);
  for(const [key,n] of Object.entries({first_today:2,repeat_today:1,unmeasured:3,automated:3}))
    assert.equal(m.quality[key]-start.quality[key],n,key);
  assert.equal(m.sources.manifest-start.sources.manifest,3);
  const csv=await (await get('/api/admin/clicks.csv?range=all',bearer)).text();
  assert.equal(csv.split('\n').filter(row=>row.includes('first_test')).length,3);
  assert(csv.includes('"repeat_today","manifest"'));
  assert.doesNotMatch(csv,/aa_counted|Slackbot/);
});


test('browser to local D1, campaign CSV, consent withdrawal and private dashboard', {timeout:65000}, async()=>{
  const {chromium}=await import('playwright');
  const options={};
  if(process.env.AA_TEST_CHROMIUM){
    const c=(await import(process.env.AA_TEST_CHROMIUM)).default;
    options.executablePath=await c.executablePath();
    options.args=c.args.filter(arg=>arg!=='--disable-web-security');
  }
  const browser=await chromium.launch(options);
  try{
    const context=await browser.newContext({userAgent:'Mozilla/5.0 (Test) Chrome/128.0 Safari/537.36',viewport:{width:1280,height:900}});
    const errors=[];
    context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
    // Only local requests are allowed. A fake store receives the local redirect.
    const exits=[];
    await context.route('**/*',async r=>{
      const url=new URL(r.request().url());
      if(url.origin!==origin){errors.push('Unexpected outbound request');return r.abort()}
      if(url.pathname!=='/go')return r.continue();
      const response=await r.fetch({maxRedirects:0});
      const headers=response.headers();
      exits.push([response.status(),headers.location]);
      return r.fulfill({contentType:'text/html',headers:headers['set-cookie']?{'set-cookie':headers['set-cookie']}:{},body:'Offline store stub'});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(11000);
    const start=await metrics();
    await page.goto(origin+'/peptides/?utm_source=partners&utm_medium=social&utm_campaign=releaseqa');
    await Promise.all([page.waitForEvent('load'),page.locator('[data-choice=on]').click()]);
    await page.locator('.peptide-index a').first().click();
    await page.locator('.cta').first().click();
    const link=page.locator('#slot-01 .vendor-link').first();
    const dest=new URL(await link.getAttribute('href'),origin);
    assert.equal(dest.searchParams.get('utm_campaign'),'releaseqa');
    const follow=async()=>{
      const [popup]=await Promise.all([context.waitForEvent('page'),link.click()]);
      await popup.waitForLoadState('domcontentloaded');
      assert.deepEqual(exits.at(-1),[302,dest.searchParams.get('u')]);
      await popup.close();
    };
    await follow();await follow();
    assert.equal(exits.length,2);
    assert.equal((await context.cookies()).filter(c=>c.name==='aa_counted').length,1);
    for(let i=0;i<40&&(await metrics()).totals.clicks<start.totals.clicks+2;i++)await wait(50);
    const m=await metrics();
    assert.equal(m.totals.sales,start.totals.sales);
    assert.equal(m.quality.first_today-start.quality.first_today,1);
    assert.equal(m.quality.repeat_today-start.quality.repeat_today,1);
    const csv=await (await get('/api/admin/clicks.csv?range=all',bearer)).text();
    const rows=csv.split('\n').filter(row=>row.includes('"releaseqa"'));
    assert.equal(rows.length,2);
    for(const row of rows){
      assert(row.includes('"ghk-cu","50 mg"'));
      assert(row.includes('"partners","social","releaseqa"'));
      assert(row.includes('"cards"'));
    }
    await page.locator('footer [data-privacy-settings]').click();
    await Promise.all([page.waitForEvent('load'),page.locator('[data-choice=off]').click()]);
    assert(!(await context.cookies()).some(c=>c.name==='aa_counted'));
    assert.equal(await page.locator('a[href*="utm_source"]').count(),0);
    await page.locator('#slot-01 [data-open]').click();
    await page.locator('.reviewRow summary').first().click();
    const feedback=page.waitForResponse(r=>r.url().includes('/activity?coupon=1'));
    await page.locator('[data-rate=worked]').first().click();
    assert.equal((await feedback).status(),204);
    await page.getByText(/Feedback recorded/).waitFor();
    await page.goto(origin+'/admin');
    await page.locator('[name=token]').fill(token);
    await page.locator('[name=token]').press('Enter');
    await page.locator('#quality tr').first().waitFor();
    await page.locator('#codeReports tr').first().waitFor();
    assert.match(await page.locator('#codeReports').innerText(),/AUDIT|GC-X35AA/);
    assert.equal(await page.locator('#sources tr').count(),5);
    for(const period of ['today','7d','30d','mtd','all']){
      const res=page.waitForResponse(r=>r.url().endsWith('metrics?range='+period));
      await page.locator('[data-range="'+period+'"]').click();
      assert((await res).ok());
      await page.locator('[data-range="'+period+'"][aria-pressed=true]').waitFor();
    }
    await page.locator('#manager summary').click();
    await page.locator('#vendorEditor').waitFor();
    await page.locator('#whichVendor').selectOption('bench-grade-peptides');
    assert(await page.locator('#vendorEditor [name=discount]').isDisabled());
    await page.locator('#vendorEditor [name=commission]').fill('Private draft');
    await page.locator('#vendorEditor button').click();
    await page.getByText('Draft saved. Export edits for the next build.').waitFor();
    await page.locator('#manager summary').click();
    await page.locator('[data-open=expenses]').click();
    await page.locator('#expenses [name=category]').fill('Tools');
    await page.locator('#expenses [name=amount_usd]').fill('1.75');
    await page.locator('#expenses button[type=submit]').click();
    await page.getByText('Expense logged.').waitFor();
    await page.locator('#financePanel summary').click();
    await page.locator('#trendProfit svg').waitFor();
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:860});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'dashboard overflow '+width);
    }
    if(process.env.AA_QA_DIR)await page.screenshot({path:join(process.env.AA_QA_DIR,'admin.png'),fullPage:true});
    assert.equal(exits.length,2);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
});

test('private manager validates links, prevents stale overwrites and excludes private notes',async()=>{
  for(const path of ['vendors','vendors/export','order','payouts.csv'])assert.equal((await get('/api/admin/'+path)).status,401);
  const data=await (await get('/api/admin/vendors',bearer)).json();
  assert.equal(data.length,15);
  const d=data.find(x=>x.slug==='ouralus');
  assert.equal((await post('vendors',{...d,link:'https://unknown.example/?ref=AUDIT'})).status,400);
  assert.equal((await post('vendors',{...d,code:'GAURAV10'})).status,400);
  const v={...d,commission:'Private commission text',payout:'Private account note',status:'awaiting_signature'};
  assert.equal((await post('vendors',v)).status,200);
  assert.equal((await post('vendors',v)).status,409);
  const exported=await (await get('/api/admin/vendors/export',bearer)).json();
  assert(exported.some(d=>d.slug===v.slug&&d.status===v.status));
  assert(!/commission|payout|Private/.test(JSON.stringify(exported)));
  assert.equal((await post('vendors',{...v,version:1,status:'live'})).status,200);
  const path='/api/admin/vendors/history?vendor=ouralus';
  assert.equal((await get(path)).status,401);
  const records=await (await get(path,bearer)).json();
  assert.deepEqual(records.map(r=>[r.version,r.status]),[[2,'live'],[1,'awaiting_signature']]);
});
test('separate pending, net profit, monthly costs, exact payouts and refunded orders',async()=>{
  const {accruals}=await import('../src/ledger.js');
  const dates=accruals([{expense_date:'2024-01-31',monthly:1,end_date:'2024-04-30'}],'2024-02-01','2024-06-30').map(e=>e.date);
  assert.deepEqual(dates,['2024-02-29','2024-03-31','2024-04-30']);
  const vendor='one-aminos';
  const start=await metrics('mtd');
  const sale={vendor,order_ref:'SETTLE-1',order_total_usd:65.20,commission_usd:10,status:'pending'};
  assert.equal((await post('conversions',sale)).status,201);
  const pending=await metrics('mtd');
  assert.equal(start.totals.confirmed,pending.totals.confirmed);
  assert.equal(start.totals.net_profit,pending.totals.net_profit);
  assert.equal(start.totals.epc,pending.totals.epc);
  assert.equal((await post('corrections',{...sale,status:'approved',reason:'approved by partner',revision:0})).status,200);
  assert.equal((await post('corrections',{...sale,status:'refunded',reason:'stale change',revision:0})).status,409);
  assert.equal((await post('conversions',{...sale,order_ref:'SETTLE-2',status:'paid'})).status,201);
  const cost={vendor,category:'Hosting',reference:'host-qa1',amount_usd:3.33,monthly:true};
  const saved=await post('expenses',cost);assert.equal(saved.status,201);
  assert.equal((await post('expenses',cost)).status,409);
  assert.equal((await post('expenses/stop',{id:(await saved.json()).id})).status,200);
  assert.equal((await post('expenses',{category:'Tools',amount_usd:5})).status,201);
  const row=await metrics('mtd');
  assert.equal(Math.round((row.totals.net_profit-start.totals.net_profit)*100),1167);
  assert.equal(Math.round((row.totals.gross-start.totals.gross)*100),13040);
  assert.equal(row.vendors.find(x=>x.vendor===vendor).net_profit,16.67);
  const payout={reference:'batch-1',method:'Bank',vendor,amount_usd:20};
  assert.equal((await post('payouts',payout)).status,201);
  const data={vendor,reference:payout.reference,orders:'SETTLE-1'};
  assert.equal((await post('match',data)).status,409);
  const match=await post('match',{...data,orders:'SETTLE-1\nSETTLE-2'});
  assert.equal(match.status,200,await match.text());
  const paid=await metrics('mtd');
  assert.equal(paid.totals.net_profit,row.totals.net_profit);
  assert.equal(paid.vendors.find(x=>x.vendor===vendor).unmatched_payouts,0);
  const order=await (await get('/api/admin/order?vendor=one-aminos&order_ref=SETTLE-1',bearer)).json();
  assert.equal(order.history.length,1);
  assert.equal((await post('corrections',{...sale,revision:order.revision,status:'refunded',reason:'return'})).status,200);
  const revised=(await metrics('mtd')).vendors.find(x=>x.vendor===vendor);
  assert.equal(revised.unmatched_payouts,1);assert.equal(revised.owed,-10);assert.equal(revised.net_profit,6.67);
  assert.match(await (await get('/api/admin/conversions.csv?range=mtd',bearer)).text(),/refunded/);
  assert.match(await (await get('/api/admin/payouts.csv?range=mtd',bearer)).text(),/batch-1/);
});
test('vendor scoped postback, retry, automatic receipt match and refund',async()=>{
  const h={Authorization:'Bearer '+partnerKey};
  const order={event:'sale',order_ref:'post-1',order_total_usd:77,commission_usd:8,status:'approved'};
  assert.equal((await post('webhooks/ouralus',order,h)).status,404);
  assert.equal((await post('webhooks/veratis-bio',order,bearer)).status,401);
  assert.equal((await post('webhooks/veratis-bio',{...order,vendor:'ouralus'},h)).status,400);
  const event=data=>post('webhooks/veratis-bio',data,h);
  assert.equal((await event(order)).status,201);
  assert.deepEqual(await (await event(order)).json(),{inserted:false});
  assert.equal((await event({event:'payout',method:'Zelle',amount_usd:8,reference:order.order_ref})).status,201);
  const read=async()=>(await metrics('mtd')).vendors.find(x=>x.vendor==='veratis-bio');
  assert.equal((await read()).unmatched_payouts,0);
  assert.equal((await event({event:'refund',order_ref:order.order_ref,revision:0,reason:'return'})).status,200);
  assert.equal((await read()).unmatched_payouts,1);
});

test('coupon feedback validates submissions, isolates reporting and never changes price or sales',async()=>{
  const path='/activity?coupon=1';
  const send=(body,source=origin)=>get(path,{Origin:source,'Content-Type':'application/json'},{method:'POST',body:JSON.stringify(body)});
  const row={store:'ouralus',code:'AUDIT',result:'worked'};
  assert.equal((await get('/api/admin/coupon-feedback')).status,401);
  assert.equal((await send(row,'https://example.org')).status,403);
  assert.equal((await send({...row,order:'no'})).status,400);
  assert.equal((await send({...row,store:'invalid'})).status,400);
  assert.equal((await send({...row,code:'AUDITOR'})).status,400);
  assert.equal((await send({...row,result:'unknown'})).status,400);
  const before=await metrics();
  for(const result of ['worked','failed','failed'])assert.equal((await send({...row,result})).status,204);
  const after=await metrics();
  assert.deepEqual(after.totals,before.totals);
  const response=await get('/api/admin/coupon-feedback?range=all',bearer);
  assert.equal(response.status,200);
  const r=(await response.json()).find(v=>v.vendor==='ouralus');
  assert.deepEqual([r.vendor,r.code,r.worked,r.failed],['ouralus','AUDIT',1,2]);
});

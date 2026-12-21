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
const token = crypto.randomUUID();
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
      location:{protocol:'https:',search:'?utm_source=qa%20test&utm_medium=email&utm_campaign=A%26B&keep=private'}
    });
  for (const q of offersBySize){
    const v=vendors.find(v=>v.id===q.vendor);
    const o={...q,slug:v.slug,storeUrl:v.store_url};
    const p={key:q.product,size:q.size};
    for (const page of ['card','dossier','manifest']){
      const href=destination(p,o,page);
      if(page==='manifest' && q.state!=='listed'){assert.equal(href,''); continue;}
      const url=new URL(href.replaceAll('&amp;','&'),origin);
      assert.equal(url.pathname,'/go');
      const params=Object.fromEntries(url.searchParams);
      assert.deepEqual(params,{v:v.slug,p:q.product,s:q.size,u:page==='manifest'?(q.order_url||v.store_url):v.store_url,
        utm_source:'qa test',utm_medium:'email',utm_campaign:'A&B'});
    }
  }
  assert.equal((app.match(/rel="noopener noreferrer sponsored"/g)||[]).length,4);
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
    const target='https://'+sub+host+'/item/?ref=A%26B&size=5#details';
    const r=await get(go(v,target,{p:'spec',s:'5 mg',utm_source:'test',utm_medium:'email',utm_campaign:'QA'}),
      {'User-Agent':'Test Mobile',Referer:'https://example.org/page?secret=private'});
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
  assert.match(csv,/"https:\/\/example.org\/page","test","email","QA"/);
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

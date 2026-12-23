// Optional local-only Chromium smoke test. All HTTP traffic is intercepted, including off-site calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../AminoAuditor-Draft-10');
const host='https://aminoauditor.com';
(async()=>{
  const options={};
  if(process.env.AA_TEST_CHROMIUM){
    const c=(await import(process.env.AA_TEST_CHROMIUM)).default;
    options.executablePath=await c.executablePath();options.args=c.args.filter(x=>x!=='--disable-web-security');
  }
  const browser=await chromium.launch(options);
  try{
    const page=await browser.newPage({viewport:{width:390,height:825}});
    page.setDefaultTimeout(18000);
    const errors=[],events=[],external=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    await page.route('**/*',route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin!==host) {external.push(url.href);return route.fulfill({contentType:'application/javascript',body:''})}
      if(url.pathname==='/activity'){
        events.push(request.postData());
        return route.fulfill({status:204});
      }
      const filename=path.join(root,url.pathname)+(url.pathname.endsWith('/')?'index.html':'');
      assert(filename.startsWith(root+'/'));
      return route.fulfill({path:filename});
    });
    const open=async p=>{await page.goto(host+p);await page.evaluate(()=>document.fonts.ready)};
    const choose=async choice=>{
      await Promise.all([page.waitForEvent('load'),page.locator('[data-choice="'+choice+'"]').click()]);
    };
    await open('/');
    await choose('off');
    assert.equal(await page.locator('#slot-01 [data-j="0"],#slot-01 [data-j="1"],#slot-12 [data-j="1"],#slot-13 [data-j="0"]').count(),0);
    await page.locator('#slot-14 .size',{hasText:'20 mg'}).click();
    assert.match(await page.locator('#slot-14 tr[data-choice="15"]').innerText(),/Backorder/i);
    assert.match(await page.locator('#slot-10 tr[data-choice="13"]').innerText(),/BOGO pair/i);
    await page.evaluate(()=>localStorage.setItem('am-manifest-v5',JSON.stringify([{i:12,size:'5 mg',qty:1,vendor:16}])));
    await open('/');
    await page.locator('#openManifest').click();
    assert.match(await page.locator('#builder option:checked').innerText(),/5 mg · Unavailable/);
    assert.equal(await page.locator('#builder .mfGo').count(),0);
    await page.evaluate(()=>localStorage.removeItem('am-manifest-v5'));
    await open('/calculator/');
    const arithmetic=await page.evaluate(()=>{
      const m=document.getElementById('lab-mass'),v=document.getElementById('lab-volume'),mu=document.getElementById('mass-unit'),vu=document.getElementById('volume-unit'),out=document.getElementById('lab-result');
      const values=[['.36','4.2'],['3.69','0.125'],['500','0.14'],['0.00004','10000000']];
      let count=0,bad=0;
      for(let a of [1,1000,.001])for(let b of [1,1000,.001])for(let [x,y] of values){
        m.value=x;v.value=y;mu.value=a;vu.value=b;v.dispatchEvent(new Event('input',{bubbles:true}));
        const [r,s]=[...out.querySelectorAll('b')].map(el=>Number(el.textContent)),expected=(Number(x)/Number(y))*(a/b);
        count++;if(!Number.isFinite(r+s)||Math.abs(r/expected-1)>1e-9||Math.abs(s/(expected*1000)-1)>1e-9)bad++;
      }return {count,bad};
    });
    assert.deepEqual(arithmetic,{count:36,bad:0});
    const routes=[...fs.readFileSync(path.join(root,'sitemap.xml'),'utf8').matchAll(/<loc>https:\/\/aminoauditor\.com([^<]*)<\/loc>/g)].map(m=>m[1]).concat('/privacy/');
    const sizes=new Set();
    for(const p of routes){
      await open(p);
      const result=await page.evaluate(async()=>{
        await Promise.all([...document.images].filter(i=>i.getAttribute('src')).map(i=>{i.loading='eager';return i.decode()}));
        return [...document.querySelectorAll('a[href^="/#package-"]')].map(a=>a.hash);
      });
      for(const hash of result)sizes.add(hash);
      for(const width of [320,390,1280]){
        await page.setViewportSize({width,height:830});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),p+' overflow at '+width);
      }
    }
    await open('/');
    assert.equal(sizes.size,await page.evaluate(()=>products.reduce((n,p)=>n+p.available.length,0)));
    for(const hash of sizes){
      const [,num,j]=hash.split('-');
      await page.evaluate(h=>location.hash=h,hash);
      await page.waitForFunction(([num,j])=>products.some(p=>p.num===num && p.j===Number(j) && prices(p).length>0),[num,j]);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log(routes.length*3+' page/width checks, '+sizes.size+' package links, 36 unit checks, offer labels and legacy saved-size test passed.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

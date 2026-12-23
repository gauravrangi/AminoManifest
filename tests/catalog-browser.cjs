// Optional local-only Chromium smoke test. All HTTP traffic is intercepted, including off-site calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../AminoAuditor-Draft-10');
const host='https://aminoauditor.com';
const save=async (page,name)=>{
  if(process.env.AA_QA_DIR)await page.screenshot({path:path.join(process.env.AA_QA_DIR,name+'.png')});
};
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
    let tag=null;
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
      if(tag!==null && filename.endsWith('.html')){
        const template=fs.readFileSync(filename,'utf8').replace(/<meta name="aa-google" content="[^"]*">/g,'');
        return route.fulfill({contentType:'text/html',body:template.replace('</head>','<meta name="aa-google" content="'+tag+'"></head>')});
      }
      return route.fulfill({path:filename});
    });
    const open=async p=>{await page.goto(host+p);await page.evaluate(()=>document.fonts.ready)};
    const choose=async choice=>{
      await Promise.all([page.waitForEvent('load'),page.locator('[data-choice="'+choice+'"]').click()]);
    };
    await open('/?utm_source=journal&utm_medium=email&utm_campaign=launch_01');
    const metaBox=page.locator('[data-meta-choice]');
    const metaCookie=async()=> (await page.context().cookies()).find(c=>c.name==='__Host-aa_meta_ads');
    const metaViews=async()=>page.evaluate(()=> (window.dataLayer||[]).filter(v=>v.event==='aa_meta_page_view'));
    const settings=()=>page.locator('footer [data-privacy-settings]').click();
    assert(!await metaBox.isChecked());
    assert(!await metaCookie());
    await page.locator('.aa-choice a[href="/privacy/"]').click();
    await page.waitForURL(host+'/privacy/');
    assert(await page.getByRole('heading',{name:'Optional Meta advertising'}).isVisible());
    assert(!await metaBox.isVisible());
    await page.locator('main [data-privacy-settings]').click();
    assert(await metaBox.isVisible() && !await metaBox.isChecked());
    assert.equal(events.length+external.length,0);
    await open('/?utm_source=journal&utm_medium=email&utm_campaign=launch_01');
    await save(page,'home');
    assert.equal(await page.locator('#cards article').count(),19);
    assert.equal(events.length+external.length,0);
    await choose('off');
    assert.equal(await page.locator('#cards a[href*="utm_source"]').count(),0);
    const menu=page.locator('.aa-more');
    const toggle=menu.locator('summary');
    await toggle.click();
    assert(await menu.locator('a[href="/articles/"]').isVisible());
    await page.keyboard.press('Escape');
    assert(await toggle.evaluate(el=>el===document.activeElement));
    await toggle.click();
    await menu.locator('[data-info=contact]').click();
    assert(await page.locator('#siteInfo').isVisible());
    assert(!await menu.evaluate(el=>el.open));
    await page.keyboard.press('Escape');
    await toggle.click();
    await menu.locator('[data-help]').click();
    assert(await page.locator('#help').isVisible());
    await page.keyboard.press('Escape');
    await toggle.click();
    await menu.locator('a[href="/articles/"]').click();
    await page.getByRole('heading',{name:'The Vial Report',exact:true}).waitFor();
    await page.locator('#navigation > a[href="/vendors/"]').click();
    await page.locator('#navigation > a[href="/peptides/"]').click();
    await page.locator('#navigation > a[href="/"]').click();
    await page.locator('#cards article').first().waitFor();
    // Start a new attributed visit after testing links with analytics off.
    await open('/?utm_source=journal&utm_medium=email&utm_campaign=launch_01');
    await page.locator('footer [data-privacy-settings]').click();await choose('on');
    assert(events.includes('page_view'));
    await open('/articles/');
    await save(page,'journal');
    await open('/peptides/ghk-cu/');
    await save(page,'compare');
    await page.locator('.cta').first().click();
    await page.locator('#cards article').first().waitFor();
    assert.match(await page.locator('#cards .vendor-link').first().getAttribute('href'),/utm_campaign=launch_01/);
    assert.match(await page.locator('#slot-01 .vendor-link').first().getAttribute('href'),/s=50\+mg/);
    await page.locator('#slot-01 [data-pick]').nth(1).check({force:true});
    const picked=await page.locator('#slot-01 [data-pick]:checked').getAttribute('value');
    await page.locator('#slot-01 [data-put]').click();
    await page.locator('#openManifest').click();
    const chosen=await page.evaluate(v=>vendors.find(x=>x.id===Number(v)).name,picked);
    assert((await page.locator('#builder').innerText()).toLowerCase().includes(chosen.toLowerCase()));
    await page.keyboard.press('Escape');
    await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:host});
    const notes=JSON.parse(fs.readFileSync(path.join(root,'../scripts/compounds.json'),'utf8')).entries;
    for(let i=0;i<19;i++){
      await page.locator('#cards [data-open="'+i+'"]').click();
      const key=await page.locator('#offers .aa-record').getAttribute('href');
      assert.equal(await page.locator('#offers .dResearch').innerText(),notes[key.split('/')[2]].summary);
      if(i===0){
        await page.locator('#offers [data-share]').click();
        await page.getByText('Copied ✓',{exact:true}).waitFor();
        assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),host+'/peptides/ghk-cu/');
      }
      await page.locator('#offers [data-page=evidence]').click();
      assert.match(await page.locator('#offerdata').innerText(),/Batch documentation/i);
      assert.equal(await page.locator('#offers .aa-record').count(),1);
      await page.keyboard.press('Escape');
    }
    assert.equal(events.filter(x=>x==='dossier_open').length,19);
    await page.locator('#q').fill('KPV');
    await page.locator('#q').press('Enter');
    await page.waitForTimeout(100);
    assert(events.includes('catalog_search') && events.includes('manifest_add'));
    assert(!events.some(x=>x.toLowerCase().includes('kpv')));
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:810});
      for (const path of ['/','/peptides/','/peptides/bpc-tb-5-5/','/peptides/cjc-1295/','/vendors/','/vendors/peeps-and-peps/','/articles/','/articles/price-per-unit/','/methodology/']){
        await open(path);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),path+' overflow at '+width);
        assert(await page.locator('#navigation > a[href="/vendors/"]').isVisible());
        assert(await page.locator('#navigation > a[href="/peptides/"]').isVisible());
        const calcLink=page.locator('#navigation > a[href="/calculator/"]');
        assert(await calcLink.isVisible());
        assert(await calcLink.evaluate(a=>a.getBoundingClientRect().right<=innerWidth));
        if(path==='/peptides/'){
          await page.locator('.peptide-index img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
          assert.equal(await page.locator('.peptide-index li').count(),19);
          assert(await page.locator('.peptide-index li').evaluateAll(rows=>rows.every(row=>{
            const img=row.querySelector('img');
            const pic=img.getBoundingClientRect();
            const name=row.querySelector('strong').getBoundingClientRect();
            const slug=row.querySelector('a').pathname.split('/')[2];
            return img.getAttribute('src')==='/assets/schematics/'+slug+'.svg' && img.naturalWidth===80 &&
              pic.width===(innerWidth<=740?72:80) && pic.width===pic.height &&
              pic.right<=name.left && pic.bottom>name.top && pic.top<name.bottom;
          })),'schematic mapping and alignment at '+width);
          await save(page,'peptides-'+width);
          const results=page.locator('.peptide-index li:visible');
          const input=page.locator('#index-search');
          await input.fill('GHKCU 50mg');
          assert.equal(await results.count(),1);
          assert.equal(await results.locator('strong').innerText(),'GHK-Cu');
          await page.locator('[data-kind=blend]').click();
          assert.equal(await results.count(),0);
          assert(await page.locator('#no-compounds').isVisible());
          await page.locator('#clear-index').click();
          await page.locator('[data-kind=blend]').click();
          assert.equal(await results.count(),4);
          await page.locator('#clear-index').click();
          await page.locator('#index-topic').selectOption({label:'GLP-1 receptors'});
          assert.equal(await results.count(),3);
          await input.fill('10 mg');
          assert.equal(await results.count(),3);
          await page.locator('#clear-index').click();
          assert.equal(await results.count(),19);

        }
        if(path==='/'){
          await toggle.click();
          assert.ok(await menu.locator('.aa-panel').evaluate(el=>{
            const b=el.getBoundingClientRect();
            return b.x>=0 && b.right<=innerWidth && b.bottom<=innerHeight && b.height>0;
          }),'menu bounds at '+width);
          await page.locator('.top').click({position:{x:2,y:2}});
          assert(!await menu.evaluate(el=>el.open));
          await save(page,'catalog-'+width);
          await calcLink.click();
          await page.waitForURL(host+'/calculator/');
          await page.evaluate(()=>document.fonts.ready);
          assert(await page.getByRole('heading',{name:'Reconstitution calculator'}).isVisible());
          const field=page.locator('#lab-mass'), vol=page.locator('#lab-volume');
          const numbers=()=>page.locator('#lab-result b').allTextContents();
          const before=external.length;
          await field.fill('3.6');await vol.fill('8');
          assert.deepEqual(await numbers(),['0.45','450']);
          await save(page,'calculator-'+width);
          await page.locator('#mass-unit').selectOption('0.001');
          assert.deepEqual(await numbers(),['0.00045','0.45']);
          await page.locator('#volume-unit').selectOption('0.001');
          assert.deepEqual(await numbers(),['0.45','450']);
          await page.locator('#mass-unit').selectOption('1000');
          await page.locator('#volume-unit').selectOption('1000');
          assert.deepEqual(await numbers(),['0.45','450']);
          for(const value of ['0','-1','5x','1,25','1e3']){
            await vol.fill(value);
            assert(await page.locator('#lab-error').isVisible());
            assert.deepEqual(await numbers(),['—','—']);
          }
          await page.locator('.lab-reset').click();
          await page.locator('#lab-error').waitFor({state:'hidden'});
          assert.equal(await field.inputValue(),'');
          assert.equal(await vol.inputValue(),'');
          assert.equal(await page.locator('#mass-unit').inputValue(),'1');
          assert.equal(await page.locator('#volume-unit').inputValue(),'1');
          assert.equal(external.length,before);
          assert.deepEqual(await metaViews(),[]);
          await open('/peptides/#calculator');
          await field.waitFor({state:'visible'});
          await field.fill('.5');await vol.fill('2');
          assert.deepEqual(await numbers(),['0.25','250']);
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        }
        if(path==='/articles/' && width===1280)await save(page,'wide');
      }
    }
    const config=JSON.parse(fs.readFileSync(path.join(root,'../scripts/config.json'),'utf8'));
    if(config.googleTag){
      const mode=config.googleTag.startsWith('GTM-')?'gtm.js':'gtag/js';
      const expected='https://www.googletagmanager.com/'+mode+'?id='+config.googleTag;
      assert.equal(external.length,9);
      assert(external.every(url=>url===expected));
    }else assert.equal(external.length,0);
    external.length=0;
    if(config.googleTag==='GTM-W7R888RC'){
      await open('/articles/');
      assert.deepEqual(await metaViews(),[]);
      assert(!await metaCookie());
      await settings();
      await metaBox.check();
      await page.locator('[data-choice=on]').click();
      const mc=await metaCookie();
      assert(mc.secure&&mc.value==='on'&&mc.domain==='aminoauditor.com'&&mc.path==='/');
      assert.deepEqual(await metaViews(),[{event:'aa_meta_page_view'}]);
      await settings();
      await page.locator('[data-choice=on]').click();
      assert.equal((await metaViews()).length,1);
      for(const url of ['/methodology/','/articles/']){
        await open(url);
        assert.deepEqual(await metaViews(),[{event:'aa_meta_page_view'}]);
        assert.equal(await page.evaluate(()=>dataLayer.filter(s=>s.event==='aa_public_view').length),1);
      }
      for(const p of ['/','/privacy/','/calculator/','/peptides/','/peptides/ghk-cu/','/vendors/','/articles/price-per-unit/','/articles/?utm_source=test','/methodology/#prices']){
        await open(p);assert.equal((await metaViews()).length,0,p);
      }
      await page.goto(host+'/articles/',{referer:host+'/peptides/'});
      assert.deepEqual(await metaViews(),[]);
      await open('/methodology/');
      await settings();await metaBox.uncheck();
      await page.locator('[data-choice=on]').click();
      assert(!await metaCookie());
      await open('/articles/');
      assert.deepEqual(await metaViews(),[]);
      assert.equal(await page.evaluate(()=>dataLayer.filter(s=>s.event==='aa_public_view').length),1);
      await settings();await metaBox.check();await choose('off');
      assert(!await metaCookie());
      assert.deepEqual(await metaViews(),[]);
      await settings();assert(!await metaBox.isChecked());
      await metaBox.check();await choose('on');
      assert.deepEqual(await metaViews(),[{event:'aa_meta_page_view'}]);
      await settings();await metaBox.uncheck();await page.locator('[data-choice=on]').click();
      assert(!await metaCookie());
    }
    external.length=0;
    tag='G-TEST00001';
    for(const path of ['/','/articles/?utm_campaign=launch','/articles/price-per-unit/','/peptides/ghk-cu/','/vendors/'])await open(path);
    assert.equal(external.length,0);
    await open('/methodology/');
    assert.equal(external.length,1);
    assert.equal(await page.evaluate(()=>dataLayer.filter(args=>args[1]==='page_view').length),1);
    await page.locator('footer [data-privacy-settings]').click();
    await choose('off');
    assert.equal(external.length,1);
    tag='GTM-TEST0001';
    await open('/articles/');
    assert.equal(external.length,1);
    await page.locator('footer [data-privacy-settings]').click();
    await choose('on');
    assert.equal(await page.evaluate(()=>dataLayer.filter(x=>x.event==='aa_public_view').length),1);
    assert.equal(external.length,2);
    await page.context().addCookies([{name:'aa_counted',value:'2026-12-23',domain:'aminoauditor.com',path:'/go',secure:true}]);
    await page.context().addCookies([{name:'__Host-aa_meta_ads',value:'on',url:host,secure:true}]);
    const eventCount=events.length;
    await page.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true}));
    await open('/articles/');
    assert(!(await page.context().cookies()).some(c=>c.name==='aa_counted'));
    assert(!await metaCookie());
    assert.deepEqual(await metaViews(),[]);
    assert.equal(external.length,2);
    assert.equal(events.length,eventCount);
    await open('/?utm_source=private');
    assert.equal(await page.locator('#cards a[href*="utm_source"]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Passed 19 Evidence tabs, vendor selection, 4 widths, calculator conversions and reset, consent, GPC, UTM carryover, GA4 and separate Meta event tests.');
  } finally { await browser.close() }
})().catch(err=>{console.error(err);process.exitCode=1});

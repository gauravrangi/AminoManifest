// Local only. Run with Node 22+, Playwright and Chromium. No live requests.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '../AminoAuditor-Draft-10');
const host = 'https://aminoauditor.com';
(async () => {
  const options = {};
  if (process.env.AA_TEST_CHROMIUM) {
    const c = (await import(process.env.AA_TEST_CHROMIUM)).default;
    options.executablePath = await c.executablePath();
    options.args = c.args.filter(x => x !== '--disable-web-security');
  }
  const browser = await chromium.launch(options);
  try {
    const page = await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(5000);
    const errors = [], unexpected = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.context().addCookies([{name:'aa_measure', value:'off', url:host}]);
    await page.route('**/*', route => {
      const req = route.request(), u = new URL(req.url());
      if (u.origin !== host || req.method() !== 'GET' || u.pathname === '/go' || u.pathname === '/activity') {
        unexpected.push(u.href);
        return route.abort();
      }
      const filename = path.join(root, u.pathname) + (u.pathname.endsWith('/') ? 'index.html' : '');
      assert(filename.startsWith(root + path.sep));
      return route.fulfill({path:filename});
    });

    const fs = require('node:fs');
    const {reports,directories} = JSON.parse(fs.readFileSync(path.join(root,'../scripts/coas.json')));
    const byKey = new Map(reports.map(r=>[[r.vendor,r.product,r.size].join('|'), r]));
    const go = async url => {
      await page.goto(host + url);
      await page.evaluate(()=>document.fonts.ready);
    };
    const panel = page.locator('#offers');
    const close = async () => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!document.querySelector('#offers[open]') && !document.querySelector('#offerdata>*'));
    };
    const snapshot = async name => {
      if (process.env.AA_COA_SHOTS) await page.screenshot({animations:'disabled',path:path.join(process.env.AA_COA_SHOTS, name + '.png')});
    };
    await go('/');
    const items = await page.evaluate(()=>products.map(p=>({key:p.key,num:p.num,i:p.i,available:p.available})));
    const total = await page.evaluate(()=>offersBySize.length);
    const expectedSlugs = await page.evaluate(()=>Object.fromEntries(vendors.map(v=>[v.id,v.slug])));
    assert.equal(await page.locator('#cards [data-coa]').count(), items.length);
    let checked=0, linked=0, packages=0, libraryOnly=0;
    for (const p of items) {
      for (const opt of p.available) {
        packages++;
        const card = page.locator('#slot-'+p.num);
        const size = card.locator('[data-pack][data-j="'+opt.j+'"]');
        if (await size.count()) await size.click();
        const trigger = card.locator('[data-coa]');
        const matches = reports.filter(x=>x.product===p.key && x.size===opt.size);
        assert.equal((await trigger.innerText()).replace(/\D/g,''), matches.length?String(matches.length):'');
        await trigger.click();
        assert.equal(await panel.locator('[data-page=evidence]').getAttribute('aria-pressed'),'true');
        const rows = await panel.locator('.coaRow').evaluateAll(ns=>ns.map(n=>({
          id: n.dataset.coaVendor, text:n.textContent, href:n.querySelector('.coaHead a')?.href,
          rel:n.querySelector('.coaHead a')?.rel, name:n.querySelector('.coaHead a')?.innerText
        })));
        assert.equal(rows.length,new Set(rows.map(o=>o.id)).size);
        for (const r of rows) {
          checked++;
          const report = byKey.get([r.id,p.key,opt.size].join('|'));
          const expected = report?.url || directories[r.id];
          if (!expected) { assert.equal(r.href,undefined); continue; }
          assert(r.rel.includes('noopener') && r.rel.includes('noreferrer'));
          const u = new URL(r.href);
          if (u.origin === host) {
            assert.equal(u.pathname,'/go');
            const params = u.searchParams;
            assert.equal(params.get('u'),expected);
            assert.equal(params.get('p'),p.key);
            assert.equal(params.get('s'),opt.size);
            assert.equal(params.get('v'),expectedSlugs[r.id]);
          } else {
            assert.equal(u.hostname,'mistraldiagnostics.com');
            assert.equal(u.href,expected);
          }
          if (report) {
            linked++;
            assert.match(r.name,/view coa/i);
            assert(r.text.includes(report.lot||'No lot ID on file'));
            assert(r.text.includes(report.lab));
            assert(r.text.includes(report.date));
          } else {
            libraryOnly++;
            assert.match(r.name,/coa library/i);
            assert(!r.text.includes('Report lot'));
          }
        }
        await panel.locator('[data-page=offers]').click();
        assert.equal(await panel.locator('.offer-end .coaLink').count(),matches.length);
        await panel.locator('[data-page=evidence]').click();
        await close();
      }
    }
    assert.equal(checked,total);
    assert.equal(linked,reports.length);
    console.log({checked,linked,libraryOnly,packages,compounds:items.length});
    // Verify generated links resolve to the same product, size and vendor in the catalog.
    const seen = new Set();
    for (const p of items) {
      const html = fs.readFileSync(path.join(root,'peptides',p.key,'index.html'),'utf8');
      for (const [,num,index,vendor] of html.matchAll(/href="\/#coa-(\d+)-(\d+)-(\d+)"/g)) {
        assert.equal(num,p.num);
        const size=p.available.find(o=>o.j===Number(index)).size;
        const key=[vendor,p.key,size].join('|');
        if(!byKey.has(key)){assert(directories[vendor]);continue;}
        const store = fs.readFileSync(path.join(root,'vendors',expectedSlugs[vendor],'index.html'),'utf8');
        assert(store.includes('/#coa-'+num+'-'+index+'-'+vendor+'"'));
        seen.add(key);
      }
    }
    assert.equal(seen.size,reports.length);
    await go('/#coa-01-3-14');
    assert(await page.locator('.coaRow[data-coa-vendor="14"] details').evaluate(d=>d.open));
    await close();
    for (const width of [320,375,390,768,1024,1280]) {
      await page.setViewportSize({width,height:850});
      await go('/');
      const trigger=page.locator('#slot-01 [data-coa]');
      await trigger.scrollIntoViewIfNeeded();
      await page.evaluate(()=>document.querySelector('#slot-01').scrollIntoView());
      if (width===390 || width===1280) await snapshot('card-'+width);
      await trigger.click();
      await snapshot('reports-'+width);
      const overflow = async () => page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.spec,#offers,.coaHead,.coaRow,.offer-end,.coaSummary')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.className||n.id||n.tagName));
      assert.deepEqual(await overflow(),[]);
      await panel.locator('.dLot summary').first().click();
      assert.deepEqual(await overflow(),[]);
      await panel.locator('[data-j="2"]').click();
      assert.match(await panel.locator('.coaSummary').innerText(),/50 mg/);
      assert.equal(await panel.locator('[data-coa-vendor="14"]').count(),1);
      assert(!(await panel.locator('.coaSheet').innerText()).includes('GHK-2502B'));
      await panel.locator('[data-page=offers]').click();
      assert.deepEqual(await overflow(),[]);
      await close();
    }
    const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
    for (const data of ['{broken','null',JSON.stringify({reports:[null,{vendor:14,url:'https://not-a-vendor.example/'},{vendor:14,url:'javascript:alert(1)'}],directories:{14:'bogus'}})]) {
      await page.route(host+'/',route=>route.fulfill({contentType:'text/html',body:html.replace(/(<script[^>]*id="aa-coas">).*?(<\/script>)/,'$1'+data+'$2')}),{times:1});
      await go('/');
      await page.locator('#slot-01 [data-coa]').click();
      assert.equal(await panel.locator('.coaLink').count(),0);
      assert(await panel.locator('.coaRow').count()>0);
      await close();
    }
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    console.log('Passed product, vendor and size checks, deep links, mobile layouts, invalid data and browser errors. No live requests.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

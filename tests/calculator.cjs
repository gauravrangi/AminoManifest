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
      if (u.origin !== host || req.method() !== 'GET' || !/^\/(assets\/|calculator\/$|peptides\/$)/.test(u.pathname)) {
        unexpected.push(u.href);
        return route.abort();
      }
      const filename = path.join(root, u.pathname) + (u.pathname.endsWith('/') ? 'index.html' : '');
      assert(filename.startsWith(root + path.sep));
      return route.fulfill({path:filename});
    });

    const el = id => page.locator('#lab-' + id);
    const sample = async (m,v,t) => {
      await el('mass').fill(m);
      await el('volume').fill(v);
      await el('target').fill(t);
    };
    const readings = async () => Promise.all([el('units').textContent(),el('ml').textContent()]);
    const concentration = () => el('result').locator('b').allTextContents();
    const size = n => page.locator('input[name=capacity][value="' + n + '"]').check();
    const reset = async () => {
      await page.locator('.lab-reset').click();
      await page.waitForFunction(() => document.activeElement.id === 'lab-mass');
      assert.deepEqual(await readings(), ['—','—']);
      assert.deepEqual(await concentration(), ['—','—']);
      assert.equal(await page.locator('[name=capacity]:checked').inputValue(), '100');
      assert.equal(await page.locator('#target-unit').inputValue(), '0.001');
      assert(await el('error').isHidden());
      assert(await el('fill').isHidden());
    };
    async function checkWidths(name) {
      for (const width of [320,375,390,700,701,768,1024,1280]) {
        await page.setViewportSize({width,height:850});
        const bad = await page.evaluate(() => {
          const nodes = [document.documentElement, ...document.querySelectorAll('#lab-math, #lab-math :is(output, .lab-answer, .lab-inputs, .lab-size, .lab-field, p)')];
          return nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.id || n.className || n.tagName);
        });
        assert.deepEqual(bad, [], name + ' overflow at ' + width + ': ' + bad);
        if (process.env.AA_CALC_SHOTS && [320,390,768,1280].includes(width)) {
          await page.screenshot({path:path.join(process.env.AA_CALC_SHOTS, name + '-' + width + '.png'),fullPage:true});
        }
      }
    }

    for (const route of ['/calculator/','/peptides/#calculator']) {
      await page.goto(host + route);
      await page.evaluate(() => document.fonts.ready);
      await el('target').waitFor({state:'visible'});
      await sample('5','2','');
      assert.deepEqual(await concentration(), ['2.5','2500']);
      assert.deepEqual(await readings(), ['—','—']);
      await el('target').fill('500');
      assert.deepEqual(await readings(), ['20','0.2']);
      assert.match(await el('hint').textContent(), /500 µg = 0.5 mg/);
      if (route === '/calculator/') await checkWidths('sample');
      for (const n of [30,50,100]) {
        await size(n);
        assert.deepEqual(await readings(), ['20','0.2']);
        assert.equal(await el('marks').locator('span').last().textContent(),String(n));
        const percent = await el('fill').evaluate(node => parseFloat(node.style.width));
        assert(Math.abs(percent - 2000/n) < 0.001);
      }
      await page.locator('#target-unit').selectOption('1');
      assert.deepEqual(await readings(), ['—','—']);
      assert(await el('error').isVisible());
      await el('target').fill('0.5');
      assert.deepEqual(await readings(), ['20','0.2']);
      await reset();
      await sample('1','1','10');
      assert.deepEqual(await readings(), ['1','0.01']);
      assert.equal(await el('unit-name').textContent(), 'unit');
      for (const n of [30,50,100]) {
        await size(n);
        await sample('1','1',String(n*10));
        assert.deepEqual(await readings(), [String(n),String(n/100)]);
        await el('volume').fill('1.0000000000000001');
        assert.deepEqual(await readings(), ['—','—']);
        assert(await el('fill').isHidden());
        assert.match(await el('error').textContent(), /capacity/);
      }
      await sample('1','0.25','1000.0000000000001');
      assert.match(await el('error').textContent(), /total mass/);
      assert.deepEqual(await readings(), ['—','—']);
      await sample('2','1','125');
      assert.deepEqual(await readings(), ['6.25','0.0625']);
      assert.match(await el('hint').textContent(), /Fractional/);
      await sample('3','1','1000');
      assert.deepEqual(await readings(), ['33.3333…','0.333333…']);
      if (route === '/calculator/') await checkWidths('fraction');
      await sample('1','1','0.00001');
      assert.deepEqual(await readings(), ['<0.0001','<0.000001']);
      assert(await el('fill').isHidden());
      await sample('2','1','1000');
      for (const field of ['mass','volume','target']) {
        const value = await el(field).inputValue();
        for (const invalid of ['0','-1','+2','1,25','5x','1e3','1..1','1234567890123456789','Infinity','NaN','.','']) {
          await el(field).fill(invalid);
          assert.equal(await el('error').isVisible(), !!invalid);
          assert.deepEqual(await readings(), ['—','—']);
          assert.deepEqual(await concentration(), field === 'target' ? ['2','2000'] : ['—','—']);
          assert(await el('fill').isHidden());
        }
        await el(field).fill(value);
        assert.deepEqual(await readings(), ['50','0.5']);
      }
      await el('target').press('Enter');
      assert.equal(page.url(), host + route);
      await reset();
      const checks = await page.evaluate(() => {
        const $ = id => document.getElementById(id);
        const test = (m,v,t,a,b,c) => {
          $('mass-unit').value = a; $('volume-unit').value = b; $('target-unit').value = c;
          $('lab-mass').value = m; $('lab-volume').value = v; $('lab-target').value = t;
          $('lab-target').dispatchEvent(new Event('input',{bubbles:true}));
        };
        let concentration = 0, target = 0;
        for (const a of [1,1000,.001]) for (const b of [1,1000,.001]) {
          for (const [m,v] of [['.36','4.2'],['3.69','0.125'],['500','0.14'],['0.00004','10000000']]) {
            test(m,v,'',a,b,1);
            const [x,y] = [...$('lab-result').querySelectorAll('b')].map(el => Number(el.textContent));
            const expected = (Number(m)/Number(v))*(a/b);
            if (Math.abs(x/expected-1)<1e-9 && Math.abs(y/(expected*1000)-1)<1e-9) concentration++;
          }
          for (const c of [1,.001]) {
            test(5/a,2/b,.5/c,a,b,c);
            if ($('lab-units').textContent==='20' && $('lab-ml').textContent==='0.2') target++;
          }
        }
        return {concentration,target};
      });
      assert.deepEqual(checks, {concentration:36,target:18});
      await reset();
      if (route === '/calculator/') await checkWidths('blank');
      console.log(route, checks);
    }
    assert.deepEqual(unexpected, []);
    assert.deepEqual(errors, []);
    console.log('Passed capacity, fractional readings, input validation, reset, 8 viewport widths and both calculator pages. No browser errors or external requests.');
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});

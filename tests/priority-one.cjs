// Intercept the entire network. No partner visits, live activity or order submissions.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../AminoAuditor-Draft-10'),base='https://aminoauditor.com';
(async()=>{
 const options=process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{};
 if(process.env.AA_TEST_CHROMIUM&&!process.env.WEBKIT){
  const exe=(await import(process.env.AA_TEST_CHROMIUM)).default;
  options.executablePath=await exe.executablePath();options.args=exe.args;
 }
 const browser=await (process.env.WEBKIT?webkit:chromium).launch(options);
 try{
  const context=await browser.newContext();
  const errors=[],votes=[],exits=[];
  await context.route('**/*',r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin!==base){errors.push(url.href);return r.abort()}
    if(url.pathname==='/go'){exits.push(url.searchParams.get('u'));return r.fulfill({body:'Test destination'})}
    if(url.pathname==='/activity'&&url.search==='?coupon=1'){votes.push(req.postDataJSON());return r.fulfill({status:204})}
    const file=path.join(root,url.pathname)+(url.pathname.endsWith('/')?'index.html':'');
    if(!file.startsWith(root+'/')||!fs.existsSync(file)){errors.push(url.pathname);return r.abort()}
    return r.fulfill({path:file});
  });
  const p=await context.newPage();p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  const $=s=>p.locator(s),query=q=>$('#q').fill(q),click=s=>$(s).first().click();
  const widths=[[1280,720],[390,844]];
  async function open(width,height){
   await p.setViewportSize({width,height});await p.goto(base+'/');await p.evaluate(()=>document.fonts.ready);
   await $('#slot-01 .primaryOffer').waitFor();
  }
  async function first(){
   const b=await p.evaluate(()=>{
    const a=document.querySelector('#slot-01 .primaryOffer'),r=a.getBoundingClientRect();
    return {end:r.bottom,price:document.querySelector('.winner .amount').getBoundingClientRect().top,
     visible:[0.15,0.85].every(t=>a.contains(document.elementFromPoint(r.x+r.width*t,r.bottom-3)))};
   });
   assert(b.visible&&b.end<=p.viewportSize().height,JSON.stringify(b));return b;
  }
  for(const size of widths){await open(...size);console.log('New visitor',size,await first())}
  await context.addCookies([{url:base,name:'aa_measure',value:'off'}]);
  for(const size of widths){await open(...size);console.log('Catalog',size,await first())}
  const info=await p.evaluate(()=>{
    const links=[...document.querySelectorAll('#cards .offerPick a')];
    const seen=links.map(a=>{
      const q=new URL(a.href).searchParams;
      const v=vendors.find(x=>x.slug===q.get('v'));
      const row=offersBySize.find(o=>o.vendor===v.id&&o.product===q.get('p')&&o.size===q.get('s'));
      if(!row||q.get('via')!=='cards'||q.get('u')!==row.order_url||a.hasAttribute('data-handoff')!==row.direct)throw Error(a.href);
      return !!row.direct;
    });
    return [seen.length,seen.filter(Boolean).length];
  });
  assert.equal(info[0],55);console.log('Default vendor links / direct',info);
  const matrix=await p.evaluate(()=>{
    const totals={listed:0,direct:0,store:0,out:0,lot:0};
    for(const product of products)for(const opt of product.available){
     const p={...product,j:opt.j};
     for(const row of prices(p)){
      if(hasLot(row))totals.lot++;
      if(row.out)totals.out++;else{totals.listed++;totals[row.direct?'direct':'store']++}
      for(const via of ['cards','dossier','compare','manifest']){
       const href=destination(p,row,via);
       if(row.out){if(href)throw Error('Selectable sold-out listing');continue}
       const q=new URL(href.replaceAll('&amp;','&'),location.origin).searchParams;
       if(q.get('u')!==row.order_url||q.get('via')!==via||q.get('s')!==pack(p)||q.get('p')!==p.key||q.get('v')!==row.slug)throw Error('Wrong match '+href);
      }
     }
    }
    return totals;
  });
  assert.equal(matrix.listed+matrix.out,222);console.log('All offers',matrix);
  for(const [value,slot,size] of [['GHK-Cu 100 mg','01','100 mg'],['GHKCu 100mg','01','100 mg'],['copper tripeptide-1 50mg','01','50 mg'],['Bremelanotide','07','10 mg'],['Wolverine 20 mg','18','20 mg'],['GC-X35AA GHK-Cu 100mg','01','100 mg'],['Ouralus TB-500 10mg','02','10 mg']]){
    await query(value);assert.equal(await $('#cards article').first().getAttribute('id'),'slot-'+slot,value);
    assert.equal(await $('#cards .winner .size[aria-pressed=true],#cards .winner span.size').first().innerText(),size,value);
  }
  await query('GHK-Cu 200mg');assert.equal(await $('#cards article').count(),0);
  await query('GHK-Cu 100mg 50mg');assert.equal(await $('#cards article').count(),0);
  await query('Ouralus');assert.equal(await $('#vendorResults a').getAttribute('href'),'/vendors/ouralus/');
  assert.equal(await $('#cards .offerPick input:not([value="4"])').count(),0);
  await query('AUDITOR');assert.equal(await $('#vendorResults a').count(),1);
  await query('audit');assert.equal(await $('#vendorResults a').count(),13);
  await query('GC-X35AA');assert.equal(await $('#cards article').count(),2);
  await query('BPC-157');assert.equal(await $('#cards article').count(),3);
  assert.match(await $('#matchNote').innerText(),/No standalone/);assert.match(await $('.groupTitle').innerText(),/Contains BPC-157/);
  await query('GHK-Cu 100mg');await click('#slot-01 [data-j="2"]');
  assert.equal(await $('#slot-01 .size[aria-pressed=true]').innerText(),'50 mg');
  await query('GHK-Cu 100mg');await click('#filterToggle');await click('#lotOnly');await click('#stockOnly');
  assert.equal(await $('.winner .amount').first().innerText(),'$43.99');
  assert.match(await $('.pickMeta').first().innerText(),/GHK-2502B/);
  await query('');
  assert(await p.evaluate(()=>[...document.querySelectorAll('article')].every(a=>{
    const product=products[Number(a.id.slice(-2))-1];
    return viewOffers(product).every(o=>o.state==='listed'&&o.note!=='Backorder'&&reportFor(o)?.lot);
  })));
  await click('#reset');await click('#filterToggle');
  await query('GHK-Cu 100mg');await click('#slot-01 [data-open]');
  const lead=$('#offers .offer').first();
  await lead.locator('.reviewRow summary').click();await lead.locator('[data-rate=worked]').click();
  await lead.getByText(/Feedback recorded/).waitFor();
  assert.deepEqual(votes,[{store:'giga-compounds',code:'GC-X35AA',result:'worked'}]);
  await p.keyboard.press('Escape');
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(new Error('denied'))},configurable:true}));
  const [popup]=await Promise.all([context.waitForEvent('page'),click('#slot-01 .startOrder')]);
  await popup.waitForLoadState();await popup.close();
  assert.equal(await $('.copyNotice input').inputValue(),'GC-X35AA');
  assert.equal(exits.length,1);assert.match(exits[0],/gc-ghk-100.*ref=GC-X35AA/);await click('.copyNotice button');
  await query('');await click('#slot-01 [data-put]');await click('#slot-02 [data-put]');await click('#openManifest');
  const pair=await p.evaluate(()=>{const x=computePlans();return [x.best.net,x.single.net,x.best.delivered,x.best.known,x.single.delivered,x.shipped.delivered,x.exhaustive]});
  assert.deepEqual(pair,[6975,7800,null,1060,7800,7800,true]);console.log('Two items, one store, split total, known split fees, one shipped, lowest shipped, exact',pair);
  assert.match(await $('.gapNote').first().textContent(),/\$8.25/);
  for(const [i,n] of [[0,'0.00'],[1,'8.25']]){
    const group=$('.mfStore').nth(i);
    await group.locator('.feeLine summary').click();
    await group.locator('.feeForm input').fill(n);
    await group.locator('.feeForm button[type=submit]').click();
  }
  assert.match(await $('.gapNote').first().textContent(),/tie with shipping/);
  await click('[data-planlot]');
  assert(await p.evaluate(()=>{const plan=computePlans().best;return !plan||plan.lines.every(l=>hasLot(l.o))}));
  await click('[data-planlot]');await click('[data-plus]');assert(await p.evaluate(()=>computePlans().mine.unknown>0));
  await p.keyboard.press('Escape');
  const rule=await p.evaluate(()=>{
   const pe=deliveryRules[1],arc=deliveryRules[14];
   const vendor=vendors[0],q=offersBySize[0],x={...vendor,coupon_check:{state:'vendor',checked:'2020-01-01',expires:'2020-02-01'}};
   return [shippingFor(pe,15000,15000).cost,shippingFor(pe,16000,14000).cost,shippingFor(pe,17500,15100).cost,
     shippingFor(arc,16000,14899).cost,shippingFor(arc,16000,14900).cost,shippingFor(null,3000,2000).cost,
     priceBreakdown(q,x).est,priceBreakdown(q,{...vendor,coupon_check:{state:'invalid'}}).est];
  });
  assert.deepEqual(rule,[795,null,0,1299,0,null,null,null]);
  for(const w of [320,375,390,768,1024,1280]){
    await open(w,844);
    for(const selector of ['#grid','#compact','#compare','#grid','#openManifest']){
      await click(selector);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&(!document.querySelector('#builder[open]')||document.querySelector('#builder').scrollWidth<=document.querySelector('#builder').clientWidth+1)),selector+' overflow '+w);
    }
    await p.keyboard.press('Escape');
  }
  assert.deepEqual(errors,[]);console.log('Passed search, handoff, feedback, filters, expiration, known rates, overrides, tie and viewport checks.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

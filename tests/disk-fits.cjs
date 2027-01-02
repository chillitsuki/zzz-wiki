// node tests/disk-fits.cjs（Playwright、Chromium。インストール済みChromeなら BROWSER_CHANNEL=chrome）
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL});
  try{
    const errors=[];
    const page=await browser.newPage({viewport:{width:1366,height:880}});
    page.on('pageerror',error=>errors.push(error.message));
    const files=['index.html','personal-art.js','pulls.css','pulls.js','official.js','data/redeem-codes.json'];
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),file=url.pathname.slice(1)||'index.html';
      return url.origin==='https://archive.test' && files.includes(file)
        ?route.fulfill({path:join(__dirname,'..',file)}):route.abort();
    });
    await page.goto('https://archive.test/#disks');
    const stats=page.locator('#diskStatsTab'),fits=page.locator('#diskFitsTab');
    const select=page.locator('#fitAgent'),term=page.locator('#diskFilter');
    const rows=page.locator('#fitTable tbody tr:visible');
    const names=async()=>[...new Set((await rows.locator('.fit-names span:visible:not(.fit-none)').allTextContents())
      .map(name=>name.replace(/^[◎○] /,'')))];
    const sets=new Set(await page.locator('#matrix tbody [data-art]').evaluateAll(els=>els.map(e=>e.dataset.art)));
    await page.locator('.disk-mains-toggle:visible').click();
    await stats.press('ArrowRight');
    assert.equal(await fits.getAttribute('aria-selected'),'true');
    assert.equal(await rows.count(),32);
    assert.equal(await page.locator('#diskDetails').isVisible(),false);
    assert.equal(await page.locator('#fitCount').textContent(),'32セット ／ 65人');
    assert.deepEqual(new Set(await rows.locator('th [data-art]').evaluateAll(els=>els.map(e=>e.dataset.art))),sets);
    const options=await select.locator('option').allTextContents();
    assert.equal(options.shift(),'全キャラ');
    assert.equal(new Set(options).size,65);
    assert.equal(options.length,65);
    const checkIcons=async expected=>{
      const chips=rows.locator('.fit-names span:not(.fit-none)');
      const icons=await chips.evaluateAll(els=>els.map(el=>{
        const icon=el.querySelector('svg.archive-badge[aria-hidden="true"]');
        return [el.textContent.replace(/^[◎○] /,''),icon?.dataset.art];
      }));
      assert.deepEqual(new Set(icons.map(([,key])=>key)),new Set(expected));
      for(const [name,key] of icons)assert.equal(key,name);
    };
    await checkIcons(options);
    for(const row of await rows.all()){
      const [four,two]=await row.locator('.fit-names').evaluateAll(cells=>cells.map(c=>
        [...c.querySelectorAll('span')].map(el=>el.textContent.replace(/^[◎○] /,''))));
      for(const list of [four,two]){
        assert.ok(list.length>0&&list.every(n=>options.includes(n)));
        assert.equal(new Set(list).size,list.length);
      }
    }
    const more=page.locator('.fit-more').first();
    await more.click();
    assert.equal(await more.getAttribute('aria-expanded'),'true');
    await more.click();
    assert.equal(await more.getAttribute('aria-expanded'),'false');

    for(const name of options){
      await select.selectOption({label:name});
      assert.deepEqual(await names(),[name]);
      await checkIcons([name]);
      assert.ok(await rows.first().locator('.fit-first').count(),name);
      assert.ok(await rows.locator('td:last-child span:not(.fit-none)').count(),name);
    }
    await select.selectOption('');
    for(const [query,name] of [['リナ','リナ'],['ビリー','ビリー'],['Ｓ・ビリー','スターライト・ビリー'],
      ['０号アンビー','0号・アンビー'],['アンビー','アンビー'],['シード','「シード」'],['カフカ','カフカ']]){
      await term.fill(query);
      assert.deepEqual(await names(),[name]);
    }
    await term.fill('アリス');
    assert.match(await rows.first().innerText(),/獣牙のヘヴィメタル/);
    await term.fill('鉄則と暴拳');
    assert.equal(await rows.count(),2);
    await term.fill('月光騎士');
    assert.equal(await rows.count(),1);
    assert.match(await rows.locator('td').first().innerText(),/リナ/);
    assert.doesNotMatch(await rows.locator('td').first().innerText(),/ロビン/);
    assert.match(await rows.locator('td').last().innerText(),/ロビン/);
    await term.fill('存在しないセット');
    assert.ok(await page.locator('#fitEmpty').isVisible());
    await term.fill('');
    await page.fill('#search','クラレッタ');
    assert.deepEqual(await names(),['クラレッタ']);
    await page.fill('#search','');
    await fits.press('ArrowLeft');
    assert.equal(await page.locator('#matrix thead th:visible').count(),11);
    assert.equal(await page.locator('#matrix tbody tr:visible').count(),55);
    for(const width of [1024,768,390,320]){
      await page.setViewportSize({width,height:880});
      await page.locator('nav a[href="#disks"]').click();
      if(width<761)await page.selectOption('#mobileDiskView','14');
      await fits.click();
      assert.equal(await rows.count(),32);
      assert.ok(await page.locator('#disks').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await select.selectOption({label:'アリス'});
      assert.deepEqual(await names(),['アリス']);
      await select.selectOption('');
      await stats.click();
      if(width<761)assert.equal(await page.locator('#mobileDiskView').inputValue(),'14');
      assert.equal(await page.locator('.disk-mains-toggle:visible').getAttribute('aria-expanded'),'false');
    }
    await page.goto('https://archive.test/?disk=agents#disks');
    assert.equal(await fits.getAttribute('aria-selected'),'true');
    assert.equal(await rows.count(),32);
    assert.deepEqual(errors,[]);
    console.log('Disk fits: 32 sets, 65 agents, alternatives, exact names, filters, tabs and mobile OK');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

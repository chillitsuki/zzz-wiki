// node tests/language.cjs (Playwright, BROWSER_CHANNEL=chrome for installed Chrome)
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL});
  try {
    const origin='https://archive.test';
    const files=new Set(['index.html','zh-cn.js','language.js','personal-art.js','pulls.css','pulls.js','official.js','data/redeem-codes.json']);
    const page=await browser.newPage({viewport:{width:1366,height:880},serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const u=new URL(route.request().url()),file=u.pathname.slice(1)||'index.html';
      return u.origin===origin && files.has(file)
        ?route.fulfill({path:join(__dirname,'..',file)}):route.abort();
    });
    page.setDefaultTimeout(6000);
    const ja=page.locator('#language [data-lang=ja]'),zh=page.locator('#language [data-lang=zh]');
    const lang=async code=>{
      assert.equal(await page.locator('html').getAttribute('lang'),code);
      assert.equal(await (code==='ja'?ja:zh).getAttribute('aria-pressed'),'true');
    };
    const art=()=>page.locator('#fitTable [data-art]').evaluateAll(nodes=>nodes.map(n=>n.dataset.art));
    const options=()=>page.locator('#fitAgent option').evaluateAll(nodes=>nodes.map(n=>n.value));
    await page.goto(origin+'/?disk=agents#disks');
    await lang('ja');
    const nav=await page.locator('nav a').allTextContents();
    assert.equal(nav.length,11);
    await page.click('#diskFitsTab');
    const keys=await art(),names=await options();
    assert.equal(names.length,66);
    assert.ok(keys.length>500);
    await page.locator('#daily input').first().check();
    await page.fill('#crit','123.4');
    const saved=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k!=='zzz-v2-language').sort());
    const state=await saved();
    await zh.click();
    await lang('zh-Hans');
    assert.deepEqual(await saved(),state);
    assert.equal(new URL(page.url()).hash,'#disks');
    assert.equal(new URL(page.url()).searchParams.get('disk'),'agents');
    assert.equal(new URL(page.url()).searchParams.get('lang'),'zh');
    assert.deepEqual(await art(),keys);
    assert.deepEqual(await options(),names);
    assert.equal(new Set(await page.locator('#fitAgent option').allTextContents()).size,66);
    assert.match(await page.locator('#daily').innerText(),/签到奖励/);
    assert.equal(await page.locator('#disks h2').innerText(),'驱动盘数据库');
    assert.equal(await page.locator('#termcards article').count(),200);
    assert.equal(await page.locator('#termcards h3').first().innerText(),'鋭御');
    assert.match(await page.locator('#termcards .tag').first().textContent(),/えいぎょ.*锋御/);
    const fit=page.locator('#fitAgent'),query=page.locator('#diskFilter');
    for(const [jp,cn] of [['アリス','爱丽丝'],['リナ','丽娜']]){
      await query.fill(jp);
      const results=await page.locator('#fitTable tbody tr:visible th').allTextContents();
      assert.ok(results.length>0 && results.length<32);
      await query.fill(cn);
      assert.deepEqual(await page.locator('#fitTable tbody tr:visible th').allTextContents(),results);
    }
    await query.fill('');
    await fit.selectOption({label:'爱丽丝'});
    await ja.click();
    await lang('ja');
    assert.deepEqual(await page.locator('nav a').allTextContents(),nav);
    assert.equal(await fit.inputValue(),'アリス');
    assert.equal(await page.inputValue('#crit'),'123.4');
    assert.ok(await page.locator('#daily input').first().isChecked());
    await fit.selectOption('');
    await page.fill('#search','知更鸟');
    const hits=()=>page.locator('#agentPicker [data-agent]:not([hidden])').evaluateAll(a=>a.map(el=>el.dataset.agent));
    const found=await hits();
    assert.ok(found.includes('robin'));
    await page.fill('#search','ロビン');
    assert.deepEqual(await hits(),found);
    await page.fill('#search','');
    await zh.click();
    await page.fill('#termquery','えいぎょ');
    assert.ok(await page.locator('#termcards article').count()>0);
    await page.fill('#termquery','');
    await page.selectOption('#jdAgent','robin');
    for(const [i,n] of ['1','2','5'].entries())await page.locator('.sub').nth(i).selectOption(n);
    assert.match(await page.locator('#judgeresult').textContent(),/分/);
    assert.doesNotMatch(await page.locator('#judgehelp').textContent(),/[ぁ-んァ-ン]/);
    await page.fill('#planPoly','1124');
    await page.click('#planRun');
    await page.locator('#planOutput').waitFor();
    assert.match(await page.locator('#planOutput').innerText(),/菲林/);
    await page.click('#pullOne');
    assert.match(await page.locator('#pullApp').innerText(),/仅保存记录/);
    await ja.click();
    assert.match(await page.locator('#pullApp').innerText(),/履歴のみ保存/);
    assert.match(await page.locator('#planOutput').innerText(),/ポリクローム/);
    await zh.click();
    await page.goto(origin+'/');
    await lang('zh-Hans');
    assert.ok(await page.locator('#daily input').first().isChecked());
    await page.goto(origin+'/?lang=ja');
    await lang('ja');
    await ja.click();
    await page.goto(origin+'/?lang=zh');
    await lang('zh-Hans');
    for(const width of [390,320]){
      await page.setViewportSize({width,height:800});
      for(const btn of [ja,zh]){
        await btn.click();
        const bounds=await btn.boundingBox();
        assert.ok(bounds.x>=0 && bounds.x+bounds.width<=width);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('JA/ZH: links, preference, search, progress, disk icons, guides, live forms and mobile OK');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

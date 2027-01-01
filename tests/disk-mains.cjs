// node tests/disk-mains.cjs（Playwright、Chromium。インストール済みChromeなら BROWSER_CHANNEL=chrome）
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL});
  try{
    const page=await browser.newPage({viewport:{width:1366,height:880}});
    const files=['index.html','personal-art.js','pulls.css','pulls.js','official.js','data/redeem-codes.json'];
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()), file=url.pathname.slice(1)||'index.html';
      return url.origin==='https://archive.test' && files.includes(file)
        ? route.fulfill({path:join(__dirname,'..',file)}) : route.abort();
    });
    const toggle=page.locator('.disk-mains-toggle:visible');
    const headers=page.locator('#matrix thead th:visible');
    const rows=page.locator('#matrix tbody tr:visible');
    const scroll=page.locator('.disk-scroll');
    const currentRow=()=>scroll.evaluate(el=>{
      const edge=el.querySelector('thead th').getBoundingClientRect().bottom;
      return [...el.querySelectorAll('tbody tr:not([hidden])')].find(r=>r.getBoundingClientRect().bottom>edge).rowIndex;
    });
    await page.goto('https://archive.test/#disks');
    assert.equal(await toggle.count(),1);
    const names=await headers.allTextContents();
    assert.deepEqual(names.slice(1,4),['4番メイン','5番メイン','6番メイン']);
    const grades=await rows.first().locator('td:visible').allTextContents();
    const width=(await headers.nth(4).boundingBox()).width;
    await scroll.evaluate(el=>el.scrollTop=901);
    const anchor=await currentRow();
    await toggle.press('Enter');
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await currentRow(),anchor);
    assert.deepEqual(await headers.allTextContents(),[names[0],...names.slice(4)]);
    assert.deepEqual(await rows.first().locator('td:visible').allTextContents(),grades.slice(3));
    assert.ok((await headers.nth(1).boundingBox()).width>width);
    await toggle.click();
    assert.equal(await currentRow(),anchor);
    assert.deepEqual(await headers.allTextContents(),names);
    assert.deepEqual(await rows.first().locator('td:visible').allTextContents(),grades);

    await page.fill('#diskFilter','アリス');
    const results=await rows.locator('th').allTextContents();
    assert.ok(results.length);
    await toggle.click();
    assert.deepEqual(await rows.locator('th').allTextContents(),results);
    await page.reload();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await headers.count(),11);
    await page.setViewportSize({width:768,height:880});
    assert.ok(await scroll.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.ok(await headers.evaluateAll(cells=>cells.every(c=>c.scrollWidth<=c.clientWidth)));
    assert.ok((await headers.first().boundingBox()).width>=180);
    await page.setViewportSize({width:390,height:844});
    await page.locator('nav a[href="#disks"]').click();
    await page.selectOption('#mobileDiskView',{index:1});
    assert.equal(await toggle.count(),1);
    assert.equal(await page.locator('#mobileMains').isVisible(),false);
    assert.equal(await page.locator('#mobileStatList b:visible').count(),10);
    await toggle.click();
    assert.equal(await page.locator('#mobileMains dd:visible').count(),3);
    assert.equal(await page.locator('#mobileDiskView').evaluate(s=>s.selectedIndex),1);
    await page.setViewportSize({width:1200,height:880});
    assert.deepEqual(await headers.allTextContents(),names);
    console.log('Disk mains: columns, scroll position, filter, reload and mobile selection OK');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

// node tests/personal-art.cjs（Node 22+、Playwright、Chromium）。合成画像のみ。
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {crc32, deflateRawSync} = require('node:zlib');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');

// 小さなテスト用 ZIP。画像本体はブラウザで生成し、ダイジェスト不一致も再現する。
function pack(png, bad = false) {
  const path = 'hoyowiki/test.png';
  const sha256 = bad ? '0'.repeat(64) : createHash('sha256').update(png).digest('hex');
  const catalog = {files:[{name:'炎', group:'属性', path, sha256}]};
  const local = [], central = [];
  let offset = 0;
  for (const [path, bytes] of [['catalog.json', Buffer.from(JSON.stringify(catalog))], [catalog.files[0].path, png]]) {
    const name = Buffer.from(path), compressed = deflateRawSync(bytes);
    const header = Buffer.alloc(30), entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8);
    header.writeUInt32LE(crc32(bytes), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50);
    header.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    local.push(header, name, compressed);
    central.push(entry, name);
    offset += header.length + name.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(Buffer.concat(central).length, 12);
  end.writeUInt32LE(offset, 16);
  return {name:'test.zip', mimeType:'application/zip', buffer:Buffer.concat([...local, ...central, end])};
}

(async () => {
  const browser = await chromium.launch({channel:'chromium'});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    const source = f => readFileSync(join(__dirname, '..', f), 'utf8');
    const controls = source('index.html').match(/<details id="personalArt"[\s\S]*?<\/details>/)[0];
    const url = 'https://test.invalid/';
    await page.route('**/*', route => {
      if (route.request().url() !== url) {
        errors.push('unexpected request');
        return route.abort();
      }
      return route.fulfill({contentType:'text/html; charset=utf-8', body:
        controls + '<svg data-art="炎"><path/></svg><script>' + source('personal-art.js') + '</script>'});
    });
    await page.goto(url);
    const image = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 4;
      c.getContext('2d').fillRect(0,0,4,4);
      return c.toDataURL().split(',')[1];
    });
    const png = Buffer.from(image, 'base64');
    const open = id => page.evaluate(id => window.personalArt.open(id), id);
    const shown = () => page.evaluate(() => getComputedStyle(document.querySelector('svg')).backgroundImage.includes('blob:'));
    async function select(file) {
      await page.setInputFiles('#artFile', file);
      await page.waitForFunction(() => !document.getElementById('artSelect').disabled);
    }
    assert.equal(await page.isHidden('#personalArt'), true);
    await open('test-user');
    await select(pack(png));
    assert.equal(await shown(), true);
    await page.reload();
    assert.equal(await shown(), false);
    await open('test-user');
    assert.equal(await shown(), true);
    await select(pack(png, true));
    assert.match(await page.textContent('#artStatus'), /登録できません/);
    assert.equal(await shown(), true);
    await page.evaluate(() => { indexedDB.open = () => { throw Error('unavailable'); }; });
    await select(pack(png));
    assert.match(await page.textContent('#artStatus'), /保存領域/);
    assert.equal(await shown(), true);
    await page.evaluate(() => { delete indexedDB.open; });
    await open('other');
    assert.equal(await shown(), false);
    await open('test-user');
    assert.equal(await shown(), true);
    await open(null);
    assert.equal(await shown(), false);
    await open('test-user');
    await page.click('#artLabel');
    await page.click('#artRemove');
    await page.waitForFunction(() => document.getElementById('artRemove').hidden);
    await page.reload();
    await open('test-user');
    assert.equal(await shown(), false);
    assert.deepEqual(errors, []);
    console.log('Personal images: offline ZIP, reload, integrity, account isolation and deletion OK');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

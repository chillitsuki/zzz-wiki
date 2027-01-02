// 個人画像専用。認証トークン・進捗同期・外部の配信元にはアクセスしない。
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const panel = el('personalArt'), input = el('artFile'), remove = el('artRemove');
  const style = document.createElement('style');
  document.head.append(style);
  const MB = 1024 * 1024;
  function check(ok) {
    if (!ok) throw Error('invalid image pack');
  }

  // 通常の単一 ZIP のみ。ディスクに展開せず、カタログと指定された画像だけを読む。
  async function zipReader(file) {
    check(file.size >= 22 && file.size <= 48 * MB);
    const buffer = await file.arrayBuffer(), view = new DataView(buffer);
    const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
    const end = buffer.byteLength - 22, count = u16(end + 10), start = u32(end + 16);
    check(u32(end) === 0x06054b50 && !u32(end + 4) && !u16(end + 20));
    check(count <= 320 && count === u16(end + 8) && start + u32(end + 12) === end);
    const entries = new Map(), decoder = new TextDecoder();
    let i = start, left = 40 * MB;
    for (let n = 0; n < count; n++) {
      check(u32(i) === 0x02014b50 && !(u16(i + 8) & 1));
      const length = u16(i + 28);
      check(length <= 512);
      const path = decoder.decode(new Uint8Array(buffer, i + 46, length)).replace(/\\/g, '/');
      check(!entries.has(path));
      entries.set(path, i);
      i += 46 + length + u16(i + 30) + u16(i + 32);
    }
    check(i === end);
    return async (path, limit) => {
      const pos = entries.get(path);
      check(pos !== undefined);
      const local = u32(pos + 42), method = u16(pos + 10);
      const length = u32(pos + 20), size = u32(pos + 24);
      check(u32(local) === 0x04034b50 && u16(local + 8) === method);
      const from = local + 30 + u16(local + 26) + u16(local + 28);
      check(from + length <= start && size > 0 && size <= limit && (left -= size) >= 0);
      const bytes = new Uint8Array(buffer, from, length);
      if (method === 0) {
        check(length === size);
        return bytes;
      }
      check(method === 8);
      let inflate;
      try { inflate = new DecompressionStream('deflate-raw'); }
      catch { throw Error('compression'); }
      const stream = new Blob([bytes]).stream().pipeThrough(inflate).getReader();
      const result = new Uint8Array(size);
      let at = 0;
      for (;;) {
        const {done, value} = await stream.read();
        if (done) break;
        if (at + value.length > size) {
          await stream.cancel();
          throw Error('size');
        }
        result.set(value, at);
        at += value.length;
      }
      check(at === size);
      return result;
    };
  }

  async function thumbnail(bytes, meta) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    check(Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') === meta.sha256);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const png = dv.getUint32(0) === 0x89504e47 && dv.getUint32(4) === 0x0d0a1a0a;
    check(png || (dv.getUint32(0) === 0x47494638 && [0x3761,0x3961].includes(dv.getUint16(4))));
    const w = png ? dv.getUint32(16) : dv.getUint16(6, true);
    const h = png ? dv.getUint32(20) : dv.getUint16(8, true);
    check(w && h && w <= 1024 && h <= 1024);
    const image = new Image(), canvas = document.createElement('canvas');
    const url = URL.createObjectURL(new Blob([bytes], {type:png ? 'image/png' : 'image/gif'}));
    try {
      image.src = url;
      await image.decode();
      check(image.naturalWidth === w && image.naturalHeight === h);
      const scale = Math.min(1, (meta.group === '横長アイコン' ? 240 : 144) / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      return await blob.arrayBuffer();
    } finally {
      URL.revokeObjectURL(url);
      image.removeAttribute('src');
      canvas.width = canvas.height = 0;
    }
  }

  async function importPack(file, progress) {
    const read = await zipReader(file);
    const {files} = JSON.parse(new TextDecoder().decode(await read('catalog.json', 512 * 1024)));
    check(Array.isArray(files) && files.length && files.length <= 300);
    const images = new Map(), paths = new Set();
    for (const item of files) {
      progress(images.size, files.length);
      check(typeof item.path === 'string' && /^(official|hoyowiki)\/[\w-]+\.(png|gif)$/.test(item.path));
      check(!paths.has(item.path));
      paths.add(item.path);
      const key = item.group === '横長アイコン' ? '横長' + (item.agent || '') :
        item.group === 'エージェント' ? item.agent : item.name;
      check(typeof key === 'string' && key.length && key.length <= 80 && !images.has(key));
      images.set(key, await thumbnail(await read(item.path, 4 * MB), item));
    }
    check([...document.querySelectorAll('[data-art]')].some(node => images.has(node.dataset.art)));
    return images;
  }

  function storage(id, action, images) {
    return new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open('zzz-personal-art-v1', 1); }
      catch { reject(Error('storage')); return; }
      req.onupgradeneeded = () => req.result.createObjectStore('packs');
      let blocked = false;
      req.onblocked = () => { blocked = true; reject(Error('storage')); };
      req.onerror = () => reject(Error('storage'));
      req.onsuccess = () => {
        const db = req.result;
        if (blocked) { db.close(); return; }
        try {
          const tx = db.transaction('packs', action === 'get' ? 'readonly' : 'readwrite');
          const store = tx.objectStore('packs');
          const op = action === 'put' ? store.put(images, id) : store[action](id);
          tx.oncomplete = () => resolve(op.result);
          tx.onabort = () => reject(Error('storage'));
        } catch { reject(Error('storage')); }
        finally { db.close(); }
      };
    });
  }

  // 画面側が定義した表示枠だけに適用。後から再描画されるカードにも同じ規則が効く。
  let owner = null, epoch = 0, urls = [];
  function show(images) {
    style.textContent = '';
    urls.forEach(url => URL.revokeObjectURL(url));
    urls = [];
    if (images) {
      const rules = [];
      for (const [key, data] of images) {
        const selector = '[data-art="' + CSS.escape(key) + '"]';
        const url = URL.createObjectURL(new Blob([data], {type:'image/png'}));
        urls.push(url);
        rules.push(selector + '{background:transparent url("' + url + '") center / contain no-repeat!important}',
          'svg' + selector + '>*{visibility:hidden}', '.art-extra' + selector + '{display:inline-block}');
      }
      rules.push('.archive-badge[data-art]{background-color:#14181c!important;background-size:cover!important;background-position:50% 32%!important}');
      style.textContent = rules.join('\n');
    }
    remove.hidden = !urls.length;
    const oldPack = images?.size === 180 && ['星の碑','紅き翼の夜想曲','月光騎士の讃歌'].every(name => !images.has(name));
    el('artDiscHint').hidden = !oldPack;
    el('artLabel').textContent = urls.length ? '個人画像 · ' + urls.length + '点' + (oldPack ? '（ディスク画像の更新あり）' : '') : '個人画像を設定';
    el('artSelect').textContent = urls.length ? 'ZIPを入れ替える' : 'ZIPを選択';
  }
  function status(text) { el('artStatus').textContent = text; }
  function busy(value) { input.disabled = remove.disabled = el('artSelect').disabled = value; }
  const storageError = '端末の保存領域を利用できません。空き容量とサイトデータの設定をご確認ください。';
  async function open(id, refresh = false) {
    if (id === owner && !refresh) return;
    owner = id;
    const token = ++epoch;
    show(null);
    panel.hidden = !id;
    panel.open = false;
    input.value = '';
    status('');
    if (!id) return;
    busy(true);
    try {
      const images = await storage(id, 'get');
      if (token === epoch && images) show(images);
    } catch { if (token === epoch) status(storageError); }
    finally { if (token === epoch) busy(false); }
  }
  let channel;
  try {
    channel = new BroadcastChannel('zzz-personal-art-v1');
    channel.onmessage = () => { if (owner) open(owner, true); };
  } catch { /* 他タブは次の読み込み時に更新 */ }
  async function change(file) {
    if (!owner || input.disabled) return;
    const token = epoch, id = owner;
    busy(true);
    try {
      status(file ? 'ZIPを確認中…' : '削除中…');
      const images = file ? await importPack(file, (n, total) => {
        check(token === epoch);
        if (!(n % 5)) status('画像を処理中　' + n + ' / ' + total);
      }) : null;
      if (token !== epoch) return;
      await storage(id, file ? 'put' : 'delete', images);
      channel?.postMessage('updated');
      if (token !== epoch) return;
      show(images);
      status(file ? '登録しました。次回から自動表示します。' : 'このブラウザの個人画像を削除しました。');
    } catch (e) {
      if (token === epoch) status(e.message === 'storage' ? storageError :
        e.message === 'compression' ? 'ZIPの解凍に対応した最新のSafari・Chrome・Edgeでお試しください。' :
        '登録できませんでした。元の画像ZIPを解凍せずに選び直してください。');
    } finally { if (token === epoch) busy(false); }
  }
  el('artSelect').onclick = () => input.click();
  input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (file) change(file);
  };
  remove.onclick = () => {
    if ((window.archiveLocale?.confirm??window.confirm)('このブラウザの個人画像だけを削除しますか？ 進捗や変調履歴、他の端末には影響しません。')) change(null);
  };
  window.personalArt = {open};
})();

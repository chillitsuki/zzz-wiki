// 任意の統合検証。Playwright と Chromium を用意して node tests/extension.cjs。
// 実サイトへ接続しない。ツールバーの activeTab 付与のみテスト用コピーで代替する。
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {example}=require('./official.cjs');
const mock=`
export function createClient(url,key,options){
 if(options.auth.storageKey!=='zzz-wiki-auth'||!options.auth.persistSession||!options.auth.autoRefreshToken)throw Error('auth config');
 const storage=options.auth.storageKey;
 const get=()=>JSON.parse(localStorage.getItem(storage)||'null');
 return {auth:{onAuthStateChange(){},async getSession(){return {data:{session:get()}}},
 async signInWithPassword({email}){let session={user:{id:email.split('@')[0]}};localStorage.setItem(storage,JSON.stringify(session));return {data:{session}}},
 async signOut(){localStorage.removeItem(storage);return {}}},
 from(table){if(table!=='wiki_progress')throw Error('table');
 const keyPlan='zzz-signal-plan-v1';
 return {eq(k,id){if(k==='user_id'&&id!==get().user.id)throw Error('owner');this[k]=id;return this},
 select(){if(!this.patch)return this;return window.plandb(get().user.id,this.progress_key,this.patch,this['progress_data->>rev']||null)},
 update(row){this.patch=row.progress_data;return this},
 insert(row){if(row.user_id!==get().user.id)throw Error('owner');this.progress_key=row.progress_key;this.patch=row.progress_data;return this},
 async maybeSingle(){return window.plandb(get().user.id,this.progress_key,null,null)},
 async in(k,keys){if(window.off)return {error:'offline'};return {data:await window.mockDB(get().user.id,keys,null)}},
 async upsert(row,opts){if(opts.onConflict!=='user_id,progress_key')throw Error('conflict key');await window.mockDB(row.user_id,null,row);return {}}}}}
}`;

const extDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'zzz-qa-')),official='https://act.hoyolab.com/zzz/event/gacha-record/index.html',wiki='https://chillitsuki.github.io/zzz-wiki/';
const project=path.join(__dirname,'..');
for(const f of fs.readdirSync(path.join(project,'extension')))fs.copyFileSync(path.join(project,'extension',f),extDir+'/'+f);
const manifest=JSON.parse(fs.readFileSync(extDir+'/manifest.json','utf8'));
// Headless has no interactive toolbar. Grant only the mocked origin to emulate the action's activeTab grant.
manifest.host_permissions.push('https://act.hoyolab.com/*');
fs.writeFileSync(extDir+'/manifest.json',JSON.stringify(manifest));

let mode='normal',sampleImage,iconLoads=0;
const cdn='https://act-webstatic.hoyoverse.com/';
function html(){
 const input=example(mode==='extra');
 if(mode!=='legacy')for(const file of input.slice(1))for(const pool of file.data.list)for(const item of pool.cur_records){
   const path=+item.item_id<500?'game_record/zzzv2/role_square_avatar/':'darkmatter/nap/prod_gf_cn/test/';
   item.icon=cdn+path+item.item_id+'.png';
 }
 if(mode==='different')input[3].data.list[0].cur_records[0].item_id='990';
 return `<!doctype html><meta charset="utf-8"><main class="page"><div class="shell"><div class="body-panel"><div class="tabs"><button>独占</button><button>音動機</button></div></div><div style="height:2500px"></div><div class="history-end"></div></div></main>
 <script>
 const files=${JSON.stringify(input)},mode=${JSON.stringify(mode)},main=document.querySelector('main');
 const types=files[0].data.type_stats.map(t=>t.gacha_type);
 const s={loggedIn:true,accountInited:true,loading:false,syncStatus:'success',indexSyncStatus:'success',indexInfo:files[0].data,bandCache:{},historyLoadingByType:{}};
 main.__vue__={$store:{state:s}};
 const btn=[...document.querySelectorAll('button')];
 btn.forEach((b,i)=>b.onclick=()=>{
   btn.forEach(x=>x.classList.toggle('tab-active',x===b));const type=s.activeType=types[i];
   s.loading=true;
   setTimeout(()=>{s.bandCache[type]??={ready:true,cur:files[1].data,hist:{list:[]},history:{versions:['1.2','1.1'],next:0}};s.loading=false},35)
 });
 btn[0].click();
 if(mode==='login'){s.loggedIn=false;main.classList.add('page-logged-out')}
 main.querySelector('.shell').addEventListener('wheel',()=>{
  const type=s.activeType,band=s.bandCache[type];s.historyLoadingByType[type]=true;
  setTimeout(()=>{
    if(mode==='broken'&&type===types[1]){band.history.failed=true;s.syncStatus='error'}
    else band.hist.list.push(...files[2+band.history.next++].data.list);
    s.historyLoadingByType[type]=false;
  },75);
 });
 </script>`
}
(async()=>{
const ctx=await chromium.launchPersistentContext('',{headless:true,executablePath:chromium.executablePath(),args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+extDir,'--load-extension='+extDir,'--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
try{
const db={},bad=[];
await ctx.route('**/*',async r=>{
 const u=r.request().url().split('#')[0];
 if(u===official)return r.fulfill({contentType:'text/html',body:html()});
 if(u.startsWith(cdn)){
   assert.ok(!r.request().headers().referer&&!r.request().headers().cookie);
   iconLoads++;
   if(u.endsWith('/301.png'))return r.abort();
   return r.fulfill({contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'},body:sampleImage});
 }
 if(u.startsWith(wiki)){
 const f=u.slice(wiki.length)||'index.html';
 if(!['index.html','pulls.css','pulls.js','official.js','personal-art.js','icon.svg','data/redeem-codes.json'].includes(f))return r.abort();
 return r.fulfill({path:path.join(project,f)})
 }
 if(u.includes('supabase-js'))return r.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:mock});
 if(u.startsWith('chrome-extension:'))return r.continue();
 bad.push(new URL(u).origin);return r.abort();
});
await ctx.exposeFunction('mockDB',()=>[]);
await ctx.exposeFunction('plandb',(id,k,patch,rev)=>{
 const key=id+k;
 if(!patch)return {data:db[key]?{progress_data:db[key]}:null};
 if((db[key]?.rev||null)!==rev)return {data:[]};
 db[key]=patch;return {data:[{progress_key:k}]}
});
const dialogs=[],errors=[];
ctx.on('page',p=>{p.on('pageerror',e=>errors.push(e.message));p.on('dialog',async d=>{dialogs.push(d.type());await d.accept()})});
await ctx.addInitScript(({wiki})=>{if(location.origin+'/'==='https://chillitsuki.github.io/'&&!localStorage.getItem('zzz-wiki-auth'))localStorage.setItem('zzz-wiki-auth',JSON.stringify({user:{id:'synthetic'}}))},{wiki});
const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8000});
const source=await ctx.newPage();await source.goto(official);
async function click(next){
 mode=next;await source.bringToFront();
 const badge=await worker.evaluate(async()=>{
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 await handleAction(tab);
 return [await chrome.action.getBadgeText({}),await chrome.action.getTitle({})]
 });
 console.log(next,badge[0]);return badge[0];
}
sampleImage=Buffer.from(await source.evaluate(()=>{
 const c=document.createElement('canvas');c.width=c.height=96;
 const g=c.getContext('2d');g.fillStyle='#8cfa9c';g.fillRect(0,0,96,96);g.fillStyle='#202128';g.fillRect(18,18,60,60);
 return c.toDataURL().split(',')[1];
}),'base64');
assert.equal(await click('legacy'),'OK');
const p=ctx.pages().find(t=>t.url().startsWith(wiki));p.setDefaultTimeout(5500);
const saved=()=>db['syntheticzzz-official-stats-v1'];
assert.equal(dialogs.length,1);
assert.equal(saved().values.snapshot.channels.limited.s,4);
assert.equal(saved().values.snapshot.channels.engine.s,3);
let rev=saved().rev;
assert.equal(iconLoads,0);
assert.equal(await click('normal'),'OK');assert.equal(dialogs.length,1);assert.equal(saved().rev,rev);
await p.waitForFunction(()=>document.querySelector('#ofImages').innerText.includes('1件は取得保留'));
assert.equal(iconLoads,5);
await p.waitForFunction(()=>document.querySelectorAll('#ofRows .of-art').length===3);
assert.equal(await p.locator('#ofRows .of-art').first().evaluate(i=>i.naturalWidth),72);
await p.selectOption('#ofAgent','302');await p.selectOption('#ofWeapon','501');
assert.match(await p.innerText('.of-verdict'),/148連/);
await p.selectOption('#ofCopies','1');assert.match(await p.innerText('.of-verdict'),/104連/);
await p.selectOption('#ofRefine','0');assert.match(await p.innerText('.of-verdict'),/71連/);
await p.evaluate(()=>window.syncProgress());
await p.waitForFunction(()=>document.querySelector('#ofDisplay').textContent.includes('同期済み'));
const presentation=db['syntheticzzz-official-display-v1'].values;
assert.equal(presentation['pair:302'],501);
assert.equal(presentation['icon:limited:301'],undefined);
assert.match(presentation['icon:engine:501'],/^data:image\/webp;base64,/);
assert.ok(!JSON.stringify(db).includes(cdn));
assert.equal(await click('extra'),'OK');assert.equal(dialogs.length,1);
assert.equal(saved().values.snapshot.channels.limited.s,5);
rev=saved().rev;
for(const m of ['broken','different','login']){assert.equal(await click(m),'!');assert.equal(saved().rev,rev)}
await p.bringToFront();await p.reload();await p.waitForFunction(()=>window.zzzOfficial?.destination().status==='ready');
await p.selectOption('#ofAgent','302');
assert.equal(await p.inputValue('#ofWeapon'),'501');
assert.match(await p.innerText('.of-verdict'),/148連/);
await p.waitForFunction(()=>document.querySelectorAll('.of-part .of-art').length===2);
await p.locator('#ofPair summary').click();await p.selectOption('#of-limited','71');await p.selectOption('#of-engine','33');assert.match(await p.innerText('#ofSum'),/104連/);
for(const width of [1440,390,320]){
 await p.setViewportSize({width,height:900});await p.locator('nav a[href="#pulls"]').click();await p.locator('#official').evaluate(e=>e.scrollIntoView());

 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 await p.selectOption('#ofOrder','best');await p.click('[data-channel=engine]');await p.click('[data-channel=limited]');
}
await p.click('#ofCompare');assert.equal(await p.inputValue('#planPoly'),'0');await p.evaluate(()=>document.querySelectorAll('#ofPlan input').forEach(b=>b.click()));
await p.click('#ofApply');await p.waitForFunction(()=>document.querySelector('#planPoly').value==='640');
assert.equal(await p.inputValue('#planPity'),'1');assert.equal(await p.inputValue('#planSure'),'1');
await p.locator('#official summary').nth(1).click();
const files=example(true).reverse().map((o,i)=>({name:'x'+i+'.json.txt',mimeType:'text/plain',buffer:Buffer.from(JSON.stringify(o))}));
await p.setInputFiles('#ofFiles',files);await p.waitForFunction(()=>document.querySelector('#ofPreview').innerText.includes('変更なし'));
await p.setInputFiles('#ofFiles',files.slice(1));await p.waitForFunction(()=>document.querySelector('#ofPreview').innerText.includes('部分取得'));
await p.selectOption('#ofOrder','recent');
await p.evaluate(()=>window.off=true);
await p.evaluate(()=>window.syncProgress());
assert.equal(await p.locator('.of-row').count(),5);
await p.evaluate(()=>{window.off=false;dispatchEvent(new Event('online'))});
await p.waitForFunction(()=>window.zzzOfficial.destination().status==='ready');
await p.evaluate(()=>localStorage.setItem('zzz-wiki-auth',JSON.stringify({user:{id:'another'}})));await p.reload();await p.waitForFunction(()=>window.zzzOfficial?.destination().status==='ready');
assert.equal(await click('normal'),'!');assert.ok(!db['anotherzzz-official-stats-v1']);assert.equal(saved().rev,rev);
assert.equal(await p.locator('.of-art').count(),0);
assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
console.log('One action, both channels, delayed history, repeat, delta, failure, login, conflict, ranking, pair, plan, reload, JSON, account split OK');
}finally{await ctx.close();for(const f of fs.readdirSync(extDir))fs.unlinkSync(path.join(extDir,f));fs.rmdirSync(extDir)}
})().catch(e=>{console.error(e);process.exitCode=1});

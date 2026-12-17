// node tests/codes.cjs [更新前のJSONファイル]
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const root=path.resolve(__dirname,'..');
const html=read(path.join(root,'index.html'));
const start=html.indexOf('const codeRegions=');
const end=html.indexOf('const codeCache=',start);
assert.ok(start>=0&&end>start);
const {validateCodes,codeReport,giftURL}=vm.runInNewContext(
  html.slice(start,end)+';({validateCodes,codeReport,giftURL})',{URL});
const previous=process.argv[2]?validateCodes(JSON.parse(read(process.argv[2]))):null;
const current=validateCodes(JSON.parse(read(path.join(root,'data/redeem-codes.json'))),previous);
console.log('Catalog OK:',current.updated,current.codes.length,'codes');

const day='2026-12-16';
const now=Date.parse(day+'T00:00:00+09:00');
const entry=(id,opts={})=>({id,code:id.toUpperCase(),region:'global',status:'reported',
  firstSeen:day,checked:day,expires:null,poly:60,denny:null,items:null,group:null,note:'',sources:['test'],...opts});
const sample={schemaVersion:1,updated:day,sources:{test:{type:'guide',url:'https://example.org/',name:'test'}},
  codes:[entry('a',{group:'shared'}),entry('b',{group:'shared'}),entry('c',{region:'Asia',poly:20}),
    entry('d',{status:'unverified',poly:30}),entry('e',{region:'America'}),entry('f',{region:'Europe'}),
    entry('g',{status:'conflict'}),entry('h',{status:'expired'}),entry('i',{poly:null}),
    entry('j',{region:'unknown'}),entry('k',{region:'TW'})]};
validateCodes(sample);
const report=(data=sample,used=[])=>codeReport(data.codes,new Map(used.map(id=>[id,{claimed:true}])),now);
assert.deepEqual({...report().totals},{reported:80,unverified:30,unknown:1});
for(const claims of [['a'],['b'],['b','a']])assert.equal(report(sample,claims).totals.reported,20);
assert.equal(report(sample,['d']).totals.unverified,0);
const next=structuredClone(sample);
next.codes.reverse();
next.codes.push(entry('new',{code:'NEW+1',poly:10}));
assert.equal(report(validateCodes(next,sample),['a']).totals.reported,30);
next.codes.at(-1).poly=12;
assert.equal(report(validateCodes(next,sample)).totals.reported,92);
next.codes.at(-1).status='expired';
assert.equal(report(validateCodes(next,sample)).totals.reported,80);
next.codes.at(-1).status='reported';
assert.equal(report(validateCodes(next,sample),['new']).totals.reported,80);
const timed=entry('clock',{expires:'2026-12-18T00:00:00+09:00'});
const at=ms=>codeReport([timed],new Map(),now+ms).rows[0];
assert.ok(at(0).soon&&at(0).recent&&!at(-1).recent&&!at(-1).soon);
assert.equal(at(48*3600000).status,'expired');
assert.equal(at(48*3600000-1).status,'reported');
timed.expires=null;
assert.ok(!at(0).soon&&at(72*3600000-1).recent&&!at(72*3600000).recent);
assert.equal(giftURL('A+&?/#'),'https://zenless.hoyoverse.com/redemption/gift?code=A%2B%26%3F%2F%23');
for(const mutate of [
  d=>d.schemaVersion++,d=>d.codes.pop(),d=>d.codes[0].id='other',d=>d.codes[0].code='OTHER',
  d=>d.codes.push(entry('a',{code:'OTHER'})),d=>d.codes.push(entry('other',{code:'a'})),
  d=>d.sources.test.url='javascript:alert(1)',d=>d.sources.test.url='https://name@example.org/',
  d=>d.sources.test.type=['guide'],d=>d.codes[0].region=['Asia'],d=>d.codes[0].status='active',
  d=>d.codes[0].sources=['missing'],d=>d.codes[0].poly=5,d=>d.codes[0].denny=-1,
  d=>d.codes[0].expires='2026-02-30T00:00:00+09:00',d=>d.codes[0].expires='2026-12-17T00:00:00Z',
  d=>d.codes[0].checked='2026-12-17',d=>delete d.codes[0].note,d=>d.codes[0].claimed=true,
  d=>d.codes.push(entry('bad',{code:'<img>'}))
]){
  const bad=structuredClone(sample);
  mutate(bad);
  assert.throws(()=>validateCodes(bad,sample),String(mutate));
}
console.log('History, states, JST, totals, shared rewards, URL and schema OK');

// 公開一覧だけを取得する。通信や実際の端末ストレージは使わない。
async function testRefresh(){
  const from=html.indexOf('function codeContent(');
  const to=html.indexOf("$('codeFilter').onchange",from);
  assert.ok(from>=0&&to>from);
  const ui={codeRefresh:{},codeResult:{dataset:{}},codeLoaded:{},codeUpdated:{}};
  let saved,requests=0,response=sample;
  const load=vm.runInNewContext(html.slice(from,to)+';loadCodes',{
    $:id=>ui[id],catalog:null,codeOwner:null,codeCache:'catalog',validateCodes,
    localStorage:{setItem(key,value){assert.equal(key,'catalog');saved=value}},
    renderCodes(){},AbortController,clearTimeout,
    setTimeout(fn,ms){if(ms<1000)fn()},
    async fetch(url,options){
      requests++;
      assert.equal(url,'./data/redeem-codes.json');
      assert.equal(options.cache,'no-store');
      return {ok:true,json:async()=>response};
    }
  });
  await load();
  assert.equal(ui.codeResult.textContent,'一覧を読み込みました');
  assert.match(ui.codeLoaded.textContent,/最終読込 \d\d:\d\d/);
  response=structuredClone(sample);
  response.codes.reverse();
  response.updated='2026-12-17';
  response.codes[0].checked=response.updated;
  const request=load('manual');
  assert.equal(ui.codeRefresh.disabled,true);
  assert.equal(ui.codeRefresh.textContent,'確認中…');
  await Promise.all([request,load('manual'),load('online')]);
  assert.equal(requests,2);
  assert.equal(ui.codeResult.textContent,'最新の一覧です（変更なし）');
  response=structuredClone(response);
  response.codes[0].note='同日の報酬情報の訂正';
  await load('manual');
  assert.equal(ui.codeResult.textContent,'更新しました');
  const previous=saved;
  ui.codeLoaded.textContent='前回の成功時刻';
  response=null;
  await load('manual');
  assert.equal(saved,previous);
  assert.equal(ui.codeLoaded.textContent,'前回の成功時刻');
  assert.match(ui.codeResult.textContent,/取得失敗.*保存分/);
  assert.equal(ui.codeRefresh.disabled,false);
  response=JSON.parse(saved);
  await load('online');
  assert.equal(ui.codeResult.textContent,'最新の一覧です');
  console.log('Reload feedback, duplicate clicks, changes, fallback and reconnect OK');
}
testRefresh().catch(error=>{console.error(error);process.exitCode=1});

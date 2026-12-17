// node tests/plan-storage.cjs — 実データ・通信を使わない凸計画の保存と競合テスト
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const code=html.slice(html.indexOf('function signalStorage('),html.indexOf('function setupSignalPlan('));
const row='zzz-signal-plan-v1',remote=new Map();
let beforeRead,beforeWrite,afterWrite;
const client={from(table){
  assert.equal(table,'wiki_progress');
  return {
    eq(k,v){this[k]=v;return this},
    select(){
      if(!this.payload)return this;
      return this.send();
    },
    async maybeSingle(){
      assert.equal(this.progress_key,row);
      const data=remote.get(this.user_id);
      if(beforeRead)await beforeRead();
      return {data:data?{progress_data:structuredClone(data)}:null};
    },
    insert(record){
      assert.equal(record.progress_key,row);
      this.user_id=record.user_id;
      this.payload=record.progress_data;
      return this;
    },
    update(record){this.payload=record.progress_data;return this},
    async send(){
      if(beforeWrite)await beforeWrite();
      const current=remote.get(this.user_id),rev=this['progress_data->>rev'];
      if(rev){
        assert.equal(this.progress_key,row);
        if(current?.rev!==rev)return {data:[]};
      }else if(current)return {error:{code:'23505'}};
      remote.set(this.user_id,structuredClone(this.payload));
      if(afterWrite)await afterWrite();
      return {data:[{progress_key:row}]};
    }
  };
}};
function device(cache=new Map()){
  const localStorage={getItem:k=>cache.get(k)??null,setItem(k,v){
    if(localStorage.full)throw Error('quota');
    cache.set(k,v);
  }};
  const context={localStorage,crypto:{randomUUID},setTimeout(){},clearTimeout(){}};
  const make=require('node:vm').runInNewContext(code+';signalStorage',context);
  const model=require('node:vm').runInNewContext('('+code.slice(code.indexOf('function signalModel(')).trim()+')()',context);
  let message;
  const store=make(model,()=>{},m=>message=m);
  return {store,cache,localStorage,status:()=>message,send:(user='alpha')=>store.sync(client,user,()=>true)};
}
async function run(){
  const a=device(),b=device();
  a.store.open(null);
  a.store.edit({Poly:321,Residual:0,Name:'テスト','custom:テスト':3,S:['caesar'],A:[]});
  for(const Poly of ['',null,-1,3.5,1e10,'0',undefined])a.store.edit({Poly});
  const reload=device(a.cache);
  reload.store.open(null);
  assert.equal(reload.store.values.Poly,321);
  assert.equal(reload.store.values.Residual,0);
  assert.equal(reload.store.values.Tapes,undefined);
  assert.equal(reload.store.values[reload.store.ownerKey('テスト')],3);
  assert.equal(reload.store.ownerKey('シーザー・キング'),'own:caesar');
  assert.ok(!reload.store.valid('Name','<script>')&&!reload.store.valid('S',['neko','neko']));
  const guest=a.cache.get(row+':guest');
  a.store.open('alpha');b.store.open('alpha');
  await a.send();
  assert.equal(remote.size,0);
  // 2端末がどちらも未作成の行を読んだ場合、片方のINSERT失敗後に再取得。
  a.store.edit({'own:neko':6});b.store.edit({'own:rina':2});
  await Promise.all([a.send(),b.send()]);
  const saved=()=>remote.get('alpha').values;
  assert.deepEqual(saved(),{'own:neko':6,'own:rina':2});
  // 同じ版の更新競合。異なる項目は保持し、同じ項目は最後に成功した書き込みを採用。
  a.store.edit({Poly:10,Tapes:4});
  beforeWrite=async()=>{beforeWrite=null;b.store.edit({Poly:80,Residual:1});await b.send()};
  await a.send();
  assert.equal(saved().Poly,10);assert.equal(saved().Residual,1);assert.equal(saved().Tapes,4);
  a.store.edit({Pity:23});
  afterWrite=()=>{afterWrite=null;a.store.edit({Pity:24})};
  await a.send();
  assert.ok(a.store.dirty());
  assert.equal(a.store.values.Pity,24);
  const retry=device(a.cache);retry.store.open('alpha');
  assert.ok(retry.store.dirty());await retry.send();assert.equal(saved().Pity,24);
  beforeRead=()=>{beforeRead=null;retry.store.open('beta')};
  await retry.send();assert.equal(retry.store.values.Poly,undefined);
  retry.store.edit({Poly:5});
  afterWrite=()=>{afterWrite=null;retry.store.open('alpha')};
  await retry.send('beta');assert.equal(retry.store.values.Poly,10);
  assert.equal(remote.get('beta').values.Poly,5);
  retry.store.edit({},true);await retry.send();
  assert.deepEqual(saved(),{});assert.equal(remote.get('beta').values.Poly,5);
  assert.equal(a.cache.get(row+':guest'),guest);
  reload.localStorage.full=true;reload.store.edit({},true);
  assert.equal(reload.store.values.Poly,321);
  assert.equal(reload.cache.get(row+':guest'),guest);
  for(const raw of ['{','{"v":0}','{"v":1,"at":0,"values":{"Poly":-1},"pending":{},"reset":null}']){
    const bad=device(new Map([[row+':guest',raw]]));bad.store.open(null);
    bad.store.edit({Poly:1});assert.equal(bad.cache.get(row+':guest'),raw);
    assert.match(bad.status(),/読み込めません/);
  }
  // 反映後に応答だけが失われても、古いプレビューは再度書き込めない。
  retry.store.edit({Residual:10});await retry.send();
  const stale=retry.store.values,key='receipt:'+randomUUID();
  const patch={Residual:18,[key]:{rev:randomUUID(),fields:[['Residual',10,18]]}};
  afterWrite=()=>{afterWrite=null;throw Error('response lost')};
  await assert.rejects(retry.store.apply(stale,patch,()=>true));
  await assert.rejects(retry.store.apply(stale,patch,()=>true));
  await retry.send();assert.equal(retry.store.values.Residual,18);
  assert.equal(retry.store.values[key].rev,patch[key].rev);
  retry.store.edit({},true);await retry.send();
  assert.equal(saved().Residual,undefined);
  assert.equal(saved()[key].rev,patch[key].rev);
  remote.set('alpha',{v:2});retry.store.edit({Tapes:2});
  await assert.rejects(retry.send());assert.deepEqual(remote.get('alpha'),{v:2});assert.ok(retry.store.dirty());
  console.log('Plan storage: guest, validation, conflict retries, in-flight edits, account switch, reset and corruption OK');
}
run().catch(e=>{console.error(e);process.exitCode=1});

const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {officialModel}=require('../official.js');
// すべて架空のテスト用データ。開催中と、2ページの遅延読み込みを模擬。
function example(extra=false){
  const types=['GACHA_TYPE_CHARACTER_UP','GACHA_TYPE_WEAPON_UP'];
  function rec(id,up,count,sort,t){
    return {item_id:String(id),name:'試験'+id,rarity:'S',is_up:up,count:String(count),sort:String(sort),record_time:String(1770000000+t)};
  }
  const pool=(type,i,r)=>({gacha_type:types[type],version:'1.'+i,cur_records:r});
  const p=pool(0,1,[rec(301,false,50,50,0),rec(302,true,21,71,0)]);
  const w=pool(1,1,[rec(501,false,12,12,1)]);
  const previous=[pool(0,2,[rec(302,true,44,115,2)]),pool(1,2,[rec(501,true,21,33,3)])];
  const current=[pool(0,3,[rec(303,true,12,127,4),...(extra?[rec(301,false,9,136,6)]:[])]),
    pool(1,3,[rec(502,true,8,41,5)]),{...p,gacha_state:'GACHA_STATE_NOT_START',cur_item_list:p.cur_records,cur_records:[]}];
  const stats=types.map((t,i)=>({gacha_type:t,total_count:i?'45':extra?'137':'133',s_count:i?'3':extra?'5':'4',
    up_count:i?'2':'3',next_s_cur_times:i?'4':extra?'1':'6',new_s_max_times:i?'80':'90',has_data_vers:['1.3','1.2','1.1']}));
  const cur_tickets=[{ticket_type:'GACHA_TICKET_TYPE_POLYCHROME',ticket_cnt:'640'},
    {ticket_type:'GACHA_TICKET_TYPE_ENCRYPTED_MASTER_TAPE',ticket_cnt:'8'}];
  return [{data:{type_stats:stats,cur_tickets}},{data:{list:current}},{data:{list:previous}},{data:{list:[w,p]}}];
}
module.exports={example};
if(require.main===module){
  const model=officialModel(),link=randomUUID();
  const load=(files,old)=>model.parse(files,old,link);
  const files=example();
  const {snapshot,added}=load(files);
  assert.deepEqual(added,{limited:4,engine:3});
  assert.equal(load([...files.reverse(),files[0]],snapshot).changed,false);
  const next=load(example(true),snapshot);
  assert.equal(next.added.limited,1);
  assert.equal(next.added.engine,0);
  const move=example();move[2].data.list.push(move[1].data.list.shift());
  assert.equal(load(move,snapshot).changed,false);
  assert.deepEqual(snapshot.wallet,{Tapes:8,Poly:640});
  const a=model.analyze('limited',snapshot.channels.limited);
  assert.deepEqual(a.pu.map(r=>r.cost),[71,44,12]);
  assert.equal(a.rows[1].sure,true);
  assert.equal(a.rows[2].copy,2);
  assert.deepEqual([a.wins,a.normal],[2,3]);
  const b=model.analyze('engine',snapshot.channels.engine);
  assert.deepEqual(b.rows.slice(0,2).map(r=>[r.id,r.up]),[[501,false],[501,true]]);
  assert.equal(b.pu[0].cost,33);
  const agents=model.byItem(a.rows),engines=model.byItem(b.rows);
  assert.equal(agents.get(302).length,2);
  assert.equal(engines.get(501).length,1);
  const full=model.luck(agents.get(302),engines.get(501));
  assert.deepEqual([full.a,full.b,full.total,full.losses],[115,33,148,2]);
  assert.deepEqual(full.grade.limits,[85,170,230,310,400]);
  assert.equal(full.grade.label,'幸運');
  assert.equal(model.luck(agents.get(302).slice(0,1)).total,71);
  assert.equal(model.luck([]).grade,null);
  assert.equal(model.luck([{cost:30,losses:[]}],[{cost:25,losses:[]}]).grade.i,0);
  assert.equal(model.luck([{cost:31,losses:[]}],[{cost:25,losses:[]}]).grade.i,1);
  assert.equal(model.validDisplay('pair:302',501),true);
  assert.equal(model.validDisplay('pair:302','501'),false);
  assert.equal(model.validDisplay('icon:engine:501','data:image/svg+xml,abc'),false);
  const withIcon=example(),engine=withIcon[3].data.list[0].cur_records[0];
  const cdn='https://act-webstatic.hoyoverse.com/',path='darkmatter/nap/prod_gf_cn/test/demo.png';
  for(const url of [cdn+path+'?x=1',cdn+'../test.png',cdn+path+'.svg','https://example.invalid/'+path,cdn+'unrelated/a.png',null,{}]){
    engine.icon=url;
    assert.deepEqual(load(withIcon,snapshot).icons,{});
  }
  engine.icon=cdn+path;
  const backfill=load(withIcon,snapshot);
  assert.deepEqual(backfill.icons,{'icon:engine:501':path});
  assert.equal(backfill.changed,false);
  assert.deepEqual(backfill.snapshot,snapshot);
  assert.equal(model.analyze('limited',next.snapshot.channels.limited).sure,true);
  assert.notEqual(model.grade('limited',27).i,model.grade('engine',27).i);
  const first=snapshot.channels.limited.rows[0];
  const row={name:first.name,rank:'S',time:model.jst(first.time).replace(' ','T')};
  const log={manual:{channel:'limited',rows:[row]}};
  assert.equal(model.match(log,snapshot.channels).size,1);
  row.name='別の名前';assert.equal(model.match(log,snapshot.channels).size,0);
  assert.throws(()=>load(example().slice(0,-1),snapshot),/部分取得/);
  assert.throws(()=>load(example(),next.snapshot),/競合/);
  for(const k of ['total_count','s_count','up_count','next_s_cur_times']){
    const broken=example();broken[0].data.type_stats[0][k]='2';assert.throws(()=>load(broken,snapshot),/部分取得/);
  }
  for(const bad of ['1x','',-1,0.5,{},null,true]){
    const broken=example();broken[1].data.list[0].cur_records[0].count=bad;assert.throws(()=>load(broken,snapshot));
  }
  const missing=example();missing[0].data.cur_tickets.pop();
  assert.throws(()=>load(missing,snapshot),/部分取得/);
  const different=example();different[3].data.list[0].cur_records[0].item_id='999';
  assert.throws(()=>load(different,snapshot),/競合/);
  assert.throws(()=>load([...example(),different[3]],snapshot),/競合/);
  assert.throws(()=>load([{data:{unrelated:[]}}]),/未確定/);
  const empty=example()[0];
  for(const t of empty.data.type_stats)Object.assign(t,{total_count:0,s_count:0,up_count:0,next_s_cur_times:0,has_data_vers:[]});
  assert.equal(load([empty,{data:{list:[]}}]).added.limited,0);
  console.log('Official statistics: totals, same second, reruns, PU, guarantees, history overlap, partial and conflicting inputs OK');
}

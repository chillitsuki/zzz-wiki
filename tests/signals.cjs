// node tests/signals.cjs — 画面と同じモデルを、独立した確率分布の畳み込みで照合
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const code=html.slice(html.indexOf('function signalModel('),html.indexOf('function setupSignalPlan('));
const model=require('node:vm').runInThisContext('('+code.trim()+')()');
const {ceiling,refund,funds,shortage,roll,trial,create,quantile,chance}=model;
const base={current:0,pity:0,aPity:0,sure:false,aSure:false,initial:0,useInitial:true,recycle:true,
  others:Array(19).fill(0)};
assert.equal(ceiling(1,89,true),1);
assert.equal(ceiling(1,89,false),91);
assert.equal(ceiling(4,0,false),720);
assert.equal(ceiling(0,89,true),0);
assert.deepEqual(funds(3,479),{budget:5,rest:159});
assert.deepEqual(shortage(6,funds(3,479)),{missing:1,poly:1});
assert.deepEqual(shortage(4,funds(3,479)),{missing:0,poly:0});
assert.deepEqual([0,1,6,7,8].map(n=>refund('S',n)),[0,40,40,100,100]);
assert.deepEqual([0,1,6,7,8].map(n=>refund('A',n)),[0,8,8,20,20]);
assert.equal(refund('engine'),8);
assert.equal(refund('B'),0);
function sequence(...values){
  return ()=>{assert.ok(values.length,'unexpected draw');return values.shift()};
}
const flags={...base,owned:[0,...base.others],pity:89,aPity:9,aSure:true};
assert.equal(roll(flags,sequence(.99,.7,.25)),2);
assert.ok(flags.aSure&&flags.sure&&!flags.aPity&&!flags.pity);
flags.aPity=9;
assert.equal(roll(flags,sequence(.9,.4)),7);
assert.ok(!flags.aSure&&flags.sure);
assert.equal(roll(flags,sequence(.09999,.98)),-2);
assert.equal(roll(flags,sequence(.10001)),-1);
assert.ok(flags.aSure);
assert.equal(roll(flags,sequence(.001)),0);
assert.ok(flags.aSure&&!flags.sure);
assert.equal(roll({...flags,aSure:false},sequence(.01,.6,.99)),19);
assert.equal(roll({...flags,aSure:false},sequence(.01,.4,.8)),8);

// 3回のA級PU重複で24個、次の1回だけ交換。最終PUの40個は残る。
const others=[...base.others];others[6]=1;
function scripted(config,values){
  let last;
  trial({...base,current:6,sure:true,...config},sequence(...values),(n,t)=>{last=t});
  return last;
}
const three=[.01,.1,0,.01,.1,0,.01,.1,0,0];
const t=scripted({others},three);
assert.deepEqual([t.pulls,t.used,t.earned,t.wallet,t.owned[7]],[4,1,64,44,4]);
others[6]=6;
const two=[.01,.1,0,.01,.1,0,0];
assert.equal(scripted({others},two).earned,8+20+40);
assert.equal(scripted({others},two).earned,68);
assert.equal(others[6],6);
const chain=scripted({others,initial:32},two);
assert.deepEqual([chain.pulls,chain.used,chain.wallet],[3,3,40]);
assert.equal(scripted({others,initial:32,useInitial:false},two).used,1);
assert.equal(scripted({others,initial:32,recycle:false},two).used,1);
assert.equal(scripted({others,initial:32,useInitial:false,recycle:false},two).used,0);
assert.equal(scripted({pity:89},[.99]).used,0);
assert.equal(scripted({pity:89},[.99]).wallet,40);
// A級の10連保証でも乱数を消費する。90連目まではS判定を必ず外す。
assert.equal(scripted({pity:89,sure:false},[.99,.8,0,...Array(120).fill(.999)]).pulls,91);

// 次のS級の分布を作り、50%ですり抜け1回分を加えた分布をPU数だけ畳み込む。
function nextS(pity){
  const mass=[0];let left=1;
  for(let i=pity+1;i<=90;i++){
    const prob=i===90?1:(6+60*Math.max(0,i-73))/1000;
    mass.push(left*prob);
    left*=1-prob;
  }
  return mass;
}
function convolve(a,b){
  const out=Array(a.length+b.length-1).fill(0);
  a.forEach((p,i)=>b.forEach((q,j)=>out[i+j]+=p*q));
  return out;
}
const regular=nextS(0);
const mean=d=>d.reduce((s,p,i)=>s+i*p,0);
assert.ok(Math.abs(1/mean(regular)-.016)<.00006);
const mixed=regular.map((v,i)=>i===0?.5:v/2);
const one=convolve(regular,mixed);
function estimate(c,n=model.trials){
  const task=create(c,n);
  task.advance(n);
  return task.finish();
}
function verify(c){
  const rows=estimate(c);
  let d=[1];
  for(const [k,r] of rows.entries()){
    if(k===1)d=c.sure?nextS(c.pity):convolve(nextS(c.pity),mixed);
    else if(k>1)d=convolve(d,one);
    const empirical=r.gross.reduce((a,b)=>a+b,0)/model.trials;
    assert.equal(r.max,d.length-1);
    assert.ok(Math.abs(empirical-mean(d))<2.5);
    for(const q of [.5,.75,.9,.95]){
      let p=0;
      const exact=d.findIndex(x=>(p+=x)>=q-1e-12);
      // 急な段差でも、分位点直前・直後の累積確率で比較する。
      const v=quantile(r.gross,q);
      assert.ok(chance(r.gross,exact)>=q-.015&&chance(r.gross,exact-1)<q+.015);
      assert.ok(d.slice(0,v+1).reduce((a,b)=>a+b,0)>=q-.015);
      assert.ok(d.slice(0,v).reduce((a,b)=>a+b,0)<q+.015);
    }
    for(let i=0;i<r.net.length;i++){
      assert.ok(r.full[i]<=r.net[i]&&r.net[i]<=r.gross[i]&&r.gross[i]<=r.max);
      if(k)assert.ok(r.net[i]>=rows[k-1].net[i]);
    }
    for(let budget=0;budget<r.max;budget+=5){
      assert.ok(chance(r.net,budget)<=chance(r.net,budget+1));
      if(k)assert.ok(chance(r.net,budget)<=chance(rows[k-1].net,budget));
    }
    assert.ok(r.left>=-1e-9);
  }
  return rows;
}
const rows=verify(base);
assert.equal(rows[1].copies,1);
assert.equal(rows[1].max,180);
assert.equal(verify({...base,current:3,pity:89,sure:true,initial:28,others})[1].gross.at(-1),1);
assert.equal(estimate({...base,current:7})[0].max,0);
const off=estimate({...base,useInitial:false,recycle:false},500);
const on=estimate({...base,initial:55},500);
for(let i=0;i<off.length;i++){
  assert.deepEqual(off[i].net,off[i].gross);
  assert.deepEqual(off[i].gross,on[i].gross);
  assert.deepEqual(on[i].net,on[i].full);
}
assert.deepEqual(estimate(base,100),estimate(base,100));

// カスタム変調。候補の表示順や選択順ではなく、キャラのIDに所持数を対応させる。
const {rankS,rankA,standard,pool}=model;
const ids=list=>list.map(([id])=>id);
assert.deepEqual(rankS.map(x=>x[1]),['猫又','「11号」','クレタ','ライカン','グレース','リナ','月城柳','シーザー','朱鳶']);
assert.deepEqual(rankA.map(x=>x[1]).sort(),['アンビー','ニコ','ビリー','カリン','アンドー','ベン','蒼角','ルーシー','パイパー','セス','プルクラ','潘引壺','狛野真斗'].sort());
const allIds=ids([...rankS,...rankA]);
const owned=new Map(allIds.map((id,i)=>[id,i%8]));
assert.equal(owned.size,22);
const normal=ids(standard),aPU=['nicole','lucy'];
const custom=['caesar','yanagi','zhuyuan',...normal.slice(3)];
const select=(s,a=aPU,name='')=>pool(name,s,a,owned);
assert.throws(()=>select(normal.slice(1)),/6名/);
assert.throws(()=>select([...normal,'caesar']),/6名/);
assert.throws(()=>select(normal,[]),/2名/);
assert.throws(()=>select(normal,[...aPU,'anton']),/2名/);
assert.throws(()=>select([...normal.slice(1),'rina']),/重複/);
assert.throws(()=>select(normal,['ben','ben']),/重複/);
assert.throws(()=>select([...normal.slice(1),'anby']),/候補/);
assert.throws(()=>select(normal,['caesar','ben']),/候補/);
assert.throws(()=>select(custom,aPU,'シーザー'),/重複/);
assert.throws(()=>select(custom,aPU,'月城 柳'),/重複/);
assert.throws(()=>select(normal,aPU,'１１号'),/重複/);
assert.throws(()=>select(normal,aPU,'狛野真斗'),/A級/);
assert.deepEqual(select(custom),select([...custom].reverse(),[...aPU].reverse()));
assert.deepEqual(select(normal,aPU,'シーザー').others.slice(0,6),normal.map(id=>owned.get(id)));
for(const first of ids(rankA))for(const second of ids(rankA)){
  if(first===second)continue;
  const result=select(custom,[first,second]);
  const expected=ids(rankA).filter(id=>id===first||id===second);
  const remaining=ids(rankA).filter(id=>!expected.includes(id));
  assert.deepEqual(ids(result.selectedA),expected);
  assert.deepEqual(result.others.slice(6),[...expected,...remaining].map(id=>owned.get(id)));
}
const maxed=new Map(allIds.map(id=>[id,['yanagi','zhuyuan','caesar','manato','seth'].includes(id)?7:0]));
function simulate(s,a,exchange){
  const {others}=pool('',s,a,maxed);
  return estimate({...base,others,useInitial:exchange,recycle:exchange},3000).at(-1);
}
const swapped=['seth','manato'];
const low=simulate(normal,aPU,true),highS=simulate(custom,aPU,true),highA=simulate(normal,swapped,true);
for(const high of [highS,highA]){
  assert.deepEqual(low.gross,high.gross);
  assert.ok(high.earned>low.earned);
  const typical=r=>model.forecast(r,funds(20,41))[0];
  assert.ok(typical(high).net<typical(low).net&&typical(high).poly<typical(low).poly);
}
assert.deepEqual(simulate(normal,aPU,false).net,simulate(custom,swapped,false).net);
assert.deepEqual(simulate(normal,aPU,true),low);
console.log('Candidate IDs, exclusions, ownership, PU swaps and refund forecasts OK');

// 必要総量は余波反映済み。テープとポリの端数を不足分からだけ引く。
const sample={gross:[225],net:[200]};
for(const v of model.forecast(sample,funds(20,4050))){
  assert.deepEqual([v.total,v.poly,v.missing],[32000,24750,155]);
}
assert.ok(model.forecast(sample,funds(199,160)).every(v=>v.total===32000&&v.poly===0));
const fraction=Array(30).fill(10);fraction[29]++;
const rounded=model.forecast({gross:fraction,net:fraction},funds(10,159))[0];
assert.equal(rounded.net.toFixed(1),'10.0');
assert.deepEqual([rounded.pulls,rounded.total,rounded.poly],[11,1760,1]);
// 目標PUで得た40個は、そのPUを引くために使えない。
const guaranteed=estimate({...base,current:3,pity:89,sure:true},500);
assert.equal(guaranteed[1].earned,40);
assert.ok(model.forecast(guaranteed[1],funds(0,159)).every(v=>v.total===160&&v.poly===1));
assert.ok(guaranteed[2].used>=1);
for(const useInitial of [false,true])for(const recycle of [false,true]){
  const config={...base,current:3,initial:55,useInitial,recycle,pity:26,others};
  const stages=estimate(config,1500);
  let previous;
  for(const r of stages){
    const result=model.forecast(r,funds(25,177));
    assert.deepEqual(result.map(v=>v.label),['平均','50%','75%','90%','95%']);
    assert.ok(Math.abs(result[0].gross-result[0].net-r.used)<1e-9);
    if(!useInitial)assert.equal(r.fromStart,0);
    if(!recycle)assert.equal(r.used,r.fromStart);
    if(useInitial&&recycle)assert.deepEqual(r.net,r.full);
    if(!useInitial&&!recycle)assert.deepEqual(r.net,r.gross);
    for(const [i,v] of result.entries()){
      assert.equal(v.total,Math.ceil(v.net)*160);
      assert.equal(v.poly,Math.max(0,v.total-25*160-177));
      if(!previous)assert.equal(v.total,0);
      for(const key of ['total','poly','net','gross']){
        if(previous)assert.ok(v[key]>=previous[i][key]);
        // 平均は中央値より上にも下にもなり得る。百分位は順序を保つ。
        if(i>1)assert.ok(v[key]>=result[i-1][key]);
      }
      if(i)assert.ok(chance(r.net,v.pulls)>=parseInt(v.label)/100&&chance(r.net,v.pulls-1)<parseInt(v.label)/100);
    }
    previous=result;
  }
}
console.log('Resource forecasts, four exchange modes, cumulative costs and rounding OK');
console.log('Single pulls, guarantees, refunds, carry, budgets and 30,000 trials vs exact distributions OK');

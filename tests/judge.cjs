// node tests/judge.cjs — ブラウザ・通信・実ユーザーデータは不要。
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
function segment(start,end){
  const i=html.indexOf(start),j=html.indexOf(end,i);
  assert.ok(i>=0&&j>i);
  return html.slice(i,j);
}
const rules=segment('const stats=', 'const suitable=')+segment('const judgeSets ', 'const profileRow=');
const results=require('node:vm').runInNewContext(rules+'\n('+run.toString()+')()');
for(const [name,ok] of results)assert.ok(ok,name);
console.log(results.length,'checks passed');

function run(){
 const d={slot:5,lv:15,main:'防御力%',subs:[10,6,1,2],rolls:[2,1,0,2],start:'auto'};
 const r=(id,profile={},set=0,pieces=4,disc=d)=>characterDisc(disc,id,profile,judgeSets[set],pieces);
 const t=(changes)=>checkDisc({...d,...changes});
 const h={...d,slot:4,main:'HP%',subs:[8,1,2,5],rolls:[0,2,1,2]};
 const robin=base5=>r('robin',{base5,hpBase:10000},2,4,h);
 const out=[];
 function test(name,ok){out.push([name,ok===true])}
 test('generic example',Math.abs(discScore(d,genericDisc(d,0).weights)-4.3)<1e-5);
 test('initial 3 versus 4',t({}).initial===4&&t({rolls:[2,1,0,1]}).initial===3);
 for(let lv=0;lv<=15;lv++){
  for(const initial of [3,4]){
   const n=Math.floor(lv/3),sum=initial===4?n:Math.max(0,n-1);
   const input={lv,start:String(initial),rolls:[sum,0,0,0],subs:initial===3&&lv<3?[10,6,1,0]:d.subs};
   const a=t(input);
   test(lv+' / '+initial,a.initial===initial&&a.remaining===5-n);
   test(lv+' / '+initial+' extras',typeof t({...input,rolls:[sum,1,0,0]})==='string');
  }
 }
 test('empty',typeof t({subs:[0,0,0,0],rolls:[0,0,0,0]})==='string');
 test('duplicate',typeof t({subs:[10,6,1,1]})==='string');
 test('fixed vs percent',typeof t({slot:0,main:'HP固定',subs:[8,6,1,2]})==='string'&&t({slot:0,main:'HP固定',subs:[7,6,1,2]}).initial===4);
 test('main duplicate',typeof t({subs:[10,6,3,2]})==='string');
 test('cross 200',r('sun',{base6:195}).after===202.44&&r('sun',{base6:195}).weights[0]<1);
 test('200 cap',r('sun',{base6:200}).weights[0]===0&&r('sun',{base6:200}).weights[1]===0);
 test('conversion once',r('sun',{base6:130,cd6:100,extra:15,convert:'add'}).after===187.44&&r('sun',{base6:130,cd6:100,extra:15}).after===152.44);
 test('old comparison only',r('sun',{base6:130,old6:200}).below&&r('sun',{base6:130,old6:200}).after===137.44);
 test('robin HP',robin(22000).after===25112&&robin(24000).after===27112&&robin(22000).weights[7]>robin(24000).weights[7]&&robin(24000).weights[7]>0);
 test('no guess',r('robin',{base5:22000},2,4,h).after===null&&r('sun').after===null);
 for(const id of ['qingyi','koleda']){
  test(id+' wing',r(id,{base6:46},1).after<50&&r(id,{base6:48},1).after>50&&r(id,{base6:46},1).weights[0]>r(id,{base6:50},1).weights[0]&&r(id,{base6:50},1).weights[0]>0);
  test(id+' 2pc, shock',r(id,{base6:46},1,2).target===100&&r(id,{role:1},6).fit);
 }
 test('STR',r('koleda',{str:1}).reason!==r('koleda',{str:2}).reason);
 test('separate score',new Set(['sun','robin','qingyi','koleda'].map(id=>discScore(d,r(id).weights))).size===4);
 const original=genericDisc(d,0);
 test('no more rolls',!discVerdict(d,original,4.3).includes('強化'));
 test('all completed verdicts',[0,2,4.3,6].every(n=>!discVerdict(d,original,n).includes('強化')));
 test('STR at maximum',r('koleda',{str:6}).reason.includes('12%'));
 return out;
}

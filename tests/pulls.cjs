// node tests/pulls.cjs — 架空の変調履歴だけで集計と反映を検証
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {pullModel,pullCandidates}=require('../pulls.js');
const m=pullModel(),id=randomUUID(),other=randomUUID();
const row=(rank='B',hit='unknown',name='試験')=>({
  time:'2026-01-01T01:02:03',name,rank,hit,kind:rank==='S'?'agent':'engine',prior:null,gain:null
});
const group=(rows,channel='limited')=>({
  rows,channel,order:0,ordered:true,pu:'試験',rev:randomUUID(),tapes:null,poly:null,spent:null
});
const ten=Array.from({length:10},()=>row());
ten[6]=row('S','lost');
const db={[id]:group(ten),[other]:group([row('S','win'),row()],'engine')};
assert.ok(m.valid(id,db[id]));
assert.equal(m.analyze(db).states.limited.s,3);
assert.equal(m.analyze(db).states.engine.s,1);
assert.equal(m.analyze(db).samples.length,0);
assert.equal(m.analyze(db,'limited').totals.count,10);
ten[8]=row('S','sure');
ten[9]=row('S','win');
db['base:limited']={s:12,a:0,sg:0,ag:0};
const a=m.analyze(db,'limited');
assert.deepEqual(a.samples,[19,2,1]);
assert.deepEqual(a.agents.get('試験'),a.samples);
assert.equal(a.totals.loss,1);
assert.equal(a.totals.den,2);
assert.equal(a.states.limited.s,0);
assert.equal(a.states.limited.sg,0);
assert.equal(a.totals.equiv,1600);
assert.equal(a.totals.poly,0);
const unknown=m.analyze({[id]:group([row('S','pu'),row('S','unknown')])});
assert.equal(unknown.totals.den,0);
assert.equal(unknown.totals.unknown,2);
assert.equal(unknown.states.limited.sg,null);
assert.equal(m.analyze({[id]:{...db[id],ordered:false}}).states.limited.s,null);
assert.equal(m.analyze({[id]:db[id],[other]:group([row()])}).states.limited.s,null);
const rerun=m.analyze({[id]:group([row('S','lost'),row('S','special')],'rerun')});
assert.equal(rerun.states.rerun.sg,1);
assert.equal(rerun.totals.den,1);
assert.equal(m.analyze({[id]:group([row()],'bangboo')}).totals.equiv,0);
assert.deepEqual(m.overlaps(db,'','limited',[row(),row()]),[true,true]);
assert.deepEqual(m.overlaps(db,id,'limited',[row()]),[false]);
const s=row('S','win');
const plan={Residual:20,Poly:680,Tapes:4,'custom:試験':1};
const changes=()=>m.proposal({[id]:group([s])},id,plan,x=>'custom:'+x,()=>true).patch;
assert.equal(changes().Residual,undefined);
assert.equal(changes()['custom:試験'],undefined);
s.prior=1;
assert.equal(changes().Residual,60);
assert.equal(changes()['custom:試験'],2);
assert.equal(changes().Tapes,undefined);
assert.equal(changes().Poly,undefined);
assert.equal(plan.Residual,20);
assert.equal(m.reward({...s,prior:7},'limited'),100);
assert.equal(m.reward({...s,rank:'A',prior:7},'limited'),20);
assert.equal(m.reward(row('A'),'limited'),8);
assert.equal(m.reward(row('S'),'bangboo'),0);
const parsed=pullCandidates('UID 123456789\nＳ級　エージェント　試験　2026/01/01 01:02:03\n音動機 例 2026-01-01 01:02:04');
assert.deepEqual(parsed[0],row('S'));
assert.equal(parsed[1].rank,'');
assert.equal(parsed.length,2);
for(const name of ['UID','１２３ ４５６ ７８９','<script>','https://example.invalid']){
  assert.ok(!m.valid(id,group([row('S','pu',name)])));
}
assert.ok(!m.valid(id,group([{...s,time:'2026-02-30T01:02:03'}])));
console.log('Pull history: order, limits, guarantees, loss rate, costs, rewards, privacy and OCR parsing OK');

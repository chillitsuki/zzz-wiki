// node tests/guides.cjs — 公開用データと描画関数をオフラインで確認する。
const assert=require('node:assert/strict');
const vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
function segment(start,end){
  const i=html.indexOf(start),j=html.indexOf(end,i);
  assert.ok(i>=0&&j>i,start);
  return html.slice(i,j);
}
const data=segment('const agentGuides =',"$('agentPicker').innerHTML")+
  segment('const teamGuides =',"$('teamCards').innerHTML");
const {agents,teams}=vm.runInNewContext(data+`
  ({agents:agentGuides.map(g=>({g,html:agentPanel(g)})),
    teams:teamGuides.map(t=>({t,html:teamCard(t)}))})`,{thumbs:{},thumb:()=>''});
const ids=new Set(agents.map(({g})=>g.id));
assert.equal(ids.size,agents.length);
for(const id of ['sun','robin','qingyi','koleda'])assert.ok(ids.has(id));
for(const {g,html:card} of agents){
  assert.equal((card.match(/role="tabpanel"/g)||[]).length,3);
  for(const view of ['guide','combat','checks']){
    assert.ok(card.includes('aria-labelledby="view-'+view+'"'));
    assert.ok(html.includes('id="view-'+view+'" role="tab"'));
  }
  assert.ok(card.includes('id="'+g.id+'"'));
  assert.doesNotMatch(card,/undefined|\[object Object\]/);
  assert.equal(g.materials.length,5);
  assert.equal(g.combat.topics.length,5);
  assert.ok(g.combat.sources.length);
  for(const [title,notes] of g.combat.topics){
    assert.ok(title&&notes.length&&card.includes(title));
    for(const [label,text] of notes)assert.ok(label&&text&&card.includes(text));
  }
}
for(const {t,html:card} of teams){
  for(const [id] of t.members){
    assert.ok(ids.has(id));
    assert.ok(card.includes('data-member="'+id+'" aria-label='));
    assert.ok(card.includes('data-member="'+id+'" data-view="combat"'));
  }
}
console.log(agents.length+' agent guides and '+teams.length+' team guides OK');

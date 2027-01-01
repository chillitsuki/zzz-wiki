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
const data=segment('const lists=', 'function tasks()')+
  segment('const agentGuides =',"$('agentPicker').innerHTML")+
  segment('const teamGuides =',"$('teamCards').innerHTML")+
  segment('const syncKeys=', 'function exportProgress()');
const {agents,teams,lists,keys,marks}=vm.runInNewContext(data+`
  ({agents:agentGuides.map(g=>({g,html:agentPanel(g)})),marks:archiveMarks,
    teams:teamGuides.map(t=>({t,html:teamCard(t)})),lists,keys:syncKeys()})`,
  {period:weekly=>weekly?'2026-12-14':'2026-12-17'});
assert.equal(Object.keys(marks).length,47);
// 用途が分かれるセットも、一覧・比較表で画像キーを欠落させない。
const discData=segment('const sets=', 'const suitable=')+
  segment('const discThumbs=', 'const agentGuides =')+
  segment('const discArt=', "document.querySelectorAll('#diskcards article')");
const discs=vm.runInNewContext(discData+';discThumbs.map((key,i)=>[sets[i][0],gameDisc(key)])');
assert.equal(discs.length,55);
assert.equal(new Set(discs.map(([name])=>name)).size,32);
const d=vm.runInNewContext(discData+segment('const suitable=', 'const mark=')+
  segment('const stageNames=', 'const discArt=')+segment('const judgeSets =','const fmt=')+
  segment('const mainFits=','function checkDisc(')+
  ';({sets,suitable,judgeSets,judgeAgents,stageNames,discThumbs,mainFits})');
assert.equal(d.suitable.length,discs.length);
assert.equal(d.judgeSets.length,32);
assert.equal(new Set(d.judgeSets.map(s=>s.art)).size,32);
assert.equal(new Set(Object.values(d.stageNames)).size,16);
for(const stage of new Set(Object.values(d.stageNames))){
  assert.equal(d.judgeSets.filter(s=>d.stageNames[s.art]===stage).length,2,stage);
}
const mainOptions=vm.runInNewContext(segment('const mainOptions=', 'function period(')+';mainOptions');
for(const set of d.judgeSets){
  assert.ok(set.uses.length>0,set.name);
  for(const i of set.uses){
    for(const name of d.suitable[i][0].split(/・(?!ビリー(?:・|$))/))assert.ok(marks[name],name);
    for(let slot=3;slot<=5;slot++)for(const v of d.sets[i][slot-1].split(' / ')){
      const value=v==='属性ダメージ'?'物理属性ダメージ':v;
      assert.ok(mainOptions[slot].includes(value)&&d.mainFits(d.sets[i],slot,value),set.name+' '+v);
    }
  }
}
assert.ok(mainOptions[4].includes('風属性ダメージ'));
assert.deepEqual(Array.from(d.judgeSets.flatMap(s=>s.uses)).sort((a,b)=>a-b),Array.from(discs,(_,i)=>i));
for(const set of d.judgeSets)for(const i of set.uses){
  assert.equal(set.art,d.discThumbs[i]);
  assert.equal(set.name,d.sets[i][0]);
  assert.equal(d.sets[i][5].length,10);
  if(i>=9&&i<=13)assert.equal(d.stageNames[set.art],'鉄則と暴拳');
}
assert.equal(d.sets[9][0],'暁に咲く花');
assert.equal(d.sets[11][0],'月光騎士の讃歌');
assert.ok(d.mainFits(d.sets[9],4,'電気属性ダメージ'));
assert.ok(d.mainFits(d.sets[0],4,'貫通率'));
assert.ok(d.mainFits(d.sets[11],4,'貫通率'));
assert.ok(!d.mainFits(d.sets[11],4,'攻撃力%'));
assert.ok(d.mainFits(d.sets[12],3,'異常マスタリー'));
assert.ok(d.mainFits(d.sets[13],5,'エネルギー自動回復'));
const fang=d.judgeSets.find(s=>s.name==='獣牙のヘヴィメタル');
assert.deepEqual(Array.from(fang.uses),[14,15]);
assert.equal(d.stageNames[fang.art],'悪拳と凶銃');
const [aliceFang,nekoFang]=fang.uses.map(i=>d.sets[i]);
assert.equal(fang.uses.map(i=>d.suitable[i][0]).join('/'),'アリス/猫又');
assert.equal(aliceFang[1],'アリス・4セット');
assert.equal(nekoFang[1],'猫又・2セット');
assert.ok(d.mainFits(aliceFang,3,'異常マスタリー')&&d.mainFits(aliceFang,5,'異常掌握'));
assert.ok(d.mainFits(nekoFang,3,'会心率')&&d.mainFits(nekoFang,5,'攻撃力%'));
for(const s of [aliceFang,nekoFang]){
  assert.ok(d.mainFits(s,4,'貫通率')&&d.mainFits(s,4,'物理属性ダメージ'));
  assert.ok(!d.mainFits(s,4,'電気属性ダメージ'));
}
assert.ok(d.mainFits(aliceFang,4,'攻撃力%')&&!d.mainFits(nekoFang,4,'攻撃力%'));
const priority=s=>Array.from(s[5],(weight,i)=>weight>=.8?i:-1).filter(i=>i>=0);
assert.deepEqual(priority(aliceFang),[4,8]);
assert.deepEqual(priority(nekoFang),[0,1,4]);
const aliceTargets=agents.find(({g})=>g.id==='alice').html;
assert.ok(aliceTargets.includes('アリスの厳選ライン'));
const discSection=segment('<section id="disks">','<section id="judge">');
for(const removed of ['アリスの厳選ライン','強化・分解の基本','alice-discs','3,000'])assert.ok(!discSection.includes(removed));
assert.ok(!d.suitable[14][1].includes('3,000'));
assert.ok(!html.includes('早見表の下に掲載'));
for(const [atkRolls,apRolls,goal] of [[12,10,2960],[13,14,3000],[15,16,3100]]){
  const attack=(805+75+713)*(1.30+0.03*atkRolls)+316;
  const mastery=118+92+9*apRolls;
  assert.ok(attack>=goal&&attack<goal+10);
  assert.ok(aliceTargets.includes('攻撃力'+goal.toLocaleString('ja-JP')+' ／ 異常マスタリー'+mastery));
  assert.ok(aliceTargets.includes('攻撃力%が'+atkRolls+'回分、異常マスタリーが'+apRolls+'回分'));
}
assert.ok(aliceTargets.includes('攻撃力3,000・異常マスタリー336'));
assert.ok(d.judgeAgents.robin.two.includes('moon')&&!d.judgeAgents.robin.four.includes('moon'));
assert.ok(marks['「シード」']);
for(const [name,icon] of discs)assert.ok(icon.includes('data-art="'+name+'"'),name);
for(const [id,name] of [['sun','星の碑'],['qingyi','紅き翼の夜想曲'],['koleda','紅き翼の夜想曲'],['rina','月光騎士の讃歌'],['nicole','月光騎士の讃歌']]){
  assert.ok(agents.find(({g})=>g.id===id).html.includes('data-art="'+name+'"'),name);
}
assert.equal(new Set(Object.values(marks).map(([,path])=>path)).size,Object.keys(marks).length);
assert.doesNotMatch(html,/data:image|<img[^>]*src="https?:|(?:act-webstatic|act-upload|fastcdn)\.hoyoverse\.com/i);
const motifs={astra:'優美のヴァニティ',yanagi:'刻流の賢者',ellen:'ディープシー・ビジター',lycaon:'拘縛されし者',alice:'十面百錬の星',sun:'夢幻の黒炎',robin:'流麗なる星々の歌',qingyi:'玉壺青氷',koleda:'燃獄ギア',
  nekomata:'鋼の肉球',caesar:'猛進するキバ',lucy:'喧嘩腰のボンバルダム',rina:'啜り泣くゆりかご',nicole:'ザ・ボールト'};
const ids=new Set(agents.map(({g})=>g.id));
assert.equal(ids.size,agents.length);
const expected={astra:11,yanagi:11,alice:26,sun:11,robin:11,qingyi:11,koleda:13,nekomata:10,caesar:8,lucy:8,rina:12,nicole:8,ellen:16,lycaon:14};
for(const [id,count] of Object.entries(expected)){
  assert.ok(ids.has(id));
  assert.equal(lists[id].length,count);
  assert.ok(keys.includes('zzz-v2-'+id));
}
assert.deepEqual(Array.from(agents.find(({g})=>g.id==='alice').g.materials),['異常','ルーラー','狂信の塊','奇怪なる毒刃','物理']);
for(const term of ['累計9個','累計60個','特化物理チップ ×76','2,130,000','追加174個','3,705,000','エーテル助剤 ×144']){
  assert.ok(lists.alice.some(label=>label.includes(term)),term);
}
assert.deepEqual(Array.from(lists.rina).slice(0,8),['キャラLv.60','音動機Lv.60','コアF','支援4＋パファー2','5番貫通率','6番エネルギー自動回復','ディスク全Lv.15','コアの貫通率支援量を確認']);
for(const id of ['ellen','lycaon']){
  const card=agents.find(({g})=>g.id===id).html;
  for(const name of ['氷','基礎氷結チップ','上級氷結チップ','特化氷結チップ',motifs[id]])assert.ok(card.includes('data-art="'+name+'"'),name);
}
assert.equal(new Set(keys).size,keys.length);
assert.ok(keys.includes('zzz-v2-daily2026-12-17')&&keys.includes('zzz-v2-weekly2026-12-14'));
for(const {g,html:card} of agents){
  assert.equal((card.match(/role="tabpanel"/g)||[]).length,3);
  for(const view of ['guide','combat','checks']){
    assert.ok(card.includes('aria-labelledby="view-'+view+'"'));
    assert.ok(html.includes('id="view-'+view+'" role="tab"'));
  }
  assert.ok(card.includes('id="'+g.id+'"'));
  assert.doesNotMatch(card,/undefined|\[object Object\]/);
  assert.equal(g.materials.length,5);
  assert.ok(marks[g.name]&&card.includes(motifs[g.id]));
  assert.match(card,/href="https:\/\/zenless\.hoyoverse\.com\/ja-jp\/character\?id=\d+"/);
  assert.match(card,/href="https:\/\/wiki\.hoyolab\.com\/pc\/zzz\/entry\/\d+\?lang=ja-jp"/);
  assert.equal(g.combat.topics.length,5);
  assert.ok(g.combat.sources.length);
  for(const [title,notes] of g.combat.topics){
    assert.ok(title&&notes.length&&card.includes(title));
    for(const [label,text] of notes)assert.ok(label&&text&&card.includes(text));
  }
}
assert.equal(teams.map(({t})=>t.members.map(m=>m[0]).join('/')).join(','),
  'robin/sun/qingyi,robin/sun/koleda,robin/rina/sun,nekomata/caesar/lucy,nekomata/caesar/rina,nekomata/caesar/nicole,ellen/lycaon/rina,astra/alice/yanagi');
const disorder=teams.find(({t})=>t.title==='アストラ・アリス・月城柳');
for(const value of ['コード','剣儀300Pt','ワルツ','極性強撃','極性混沌','落下攻撃','40Pt','60Pt']){
  assert.ok(disorder.html.includes(value),value);
}
assert.ok(disorder.t.sources.length>=3&&disorder.t.sources.every(([,url])=>url.startsWith('https://')));
for(const [id,images] of [
  ['astra',['アストラ','静寂のアストラ','高次元データ：閃く雷光']],
  ['yanagi',['月城柳','ケイオス・ジャズ','フリーダム・ブルース']],
  ['alice',['アリス','獣牙のヘヴィメタル','「パエトーン」の歌']]
]){
  const card=agents.find(({g})=>g.id===id).html;
  for(const name of ['横長'+images[0],motifs[id],...images.slice(1)])assert.ok(card.includes('data-art="'+name+'"'),name);
  assert.ok(card.includes('ワルツ'));
}
const supportTeam=teams.find(({t})=>t.title==='サンブリンガー軸（リナ）');
assert.equal(supportTeam.t.members.map(([id])=>id).join('/'),'robin/rina/sun');
for(const term of ['128〜129%','70.4%','＋468','26,000','＋1,468','クイック支援','逆交代','M6']){
  assert.ok(supportTeam.html.includes(term),term);
}
for(const [id,previous,last] of [['sun','会心率調整','5番'],['robin','開幕HP26,000目安','アクセント'],['rina','STR1','STR2']]){
  assert.ok(lists[id].at(-2).startsWith(previous)&&lists[id].at(-1).startsWith(last));
}
for(const {t,html:card} of teams){
  assert.doesNotMatch(card,/undefined|\[object Object\]/);
  assert.equal((card.match(/class="game-thumb archive-badge"/g)||[]).length,3);
  if(t.members[0][0]==='nekomata'){
    assert.equal(t.steps.map(step=>step[0]).join('/'),'基本/開幕/非ブレイク/ブレイク直前/ブレイク中/復帰/ボンプ/注意点/編成比較');
    assert.equal((card.match(/<svg /g)||[]).length,3);
    assert.ok(t.sources.length>=9&&t.sources.every(([,url])=>url.startsWith('https://')));
    for(const [label,flow,notes] of t.steps)assert.ok(label&&flow&&notes.length&&card.includes(flow));
  }
  for(const [id] of t.members){
    assert.ok(ids.has(id));
    assert.ok(card.includes('data-member="'+id+'" aria-label='));
    assert.ok(card.includes('data-member="'+id+'" data-view="combat"'));
  }
}
console.log(agents.length+' agent guides and '+teams.length+' team guides OK');

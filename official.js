// 公式統計はS級だけを持つ。手入力の各抽選とは相互変換・加算しない。
function officialModel(){
  const labels={limited:'限定エージェント',engine:'音動機'};
  const keys=Object.keys(labels);
  const cap=c=>c==='limited'?90:80;
  const channel=t=>t==='GACHA_TYPE_CHARACTER_UP'?'limited':t==='GACHA_TYPE_WEAPON_UP'?'engine':null;
  const ticket=t=>t==='GACHA_TICKET_TYPE_ENCRYPTED_MASTER_TAPE'?'Tapes':t==='GACHA_TICKET_TYPE_POLYCHROME'?'Poly':null;
  const fail=msg=>{throw Error(msg)};
  const invalid=()=>fail('未確定 · 統計の形式または数値を確認してください。');
  const partial=()=>fail('部分取得 · 集計と履歴が一致しません。両チャンネルの開催中・過去分と集計をそろえてください。');
  const conflict=()=>fail('競合 · 別アカウント、古い統計、または同じ累計位置に異なる履歴があります。保存を中止しました。');
  const int=(v,min=0,max=1e9)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  function number(v,min=0,max=1e9){
    if(typeof v==='string'&&/^\d{1,13}$/.test(v))v=Number(v);
    if(!int(v,min,max))invalid();
    return v;
  }
  const version=v=>typeof v==='string'&&/^[vV]?\d{1,3}\.\d{1,3}(?:\.\d{1,2})?$/.test(v);
  const name=v=>typeof v==='string'&&v.length<=70&&v.trim()===v&&v.length>0&&
    !/[<>\u0000-\u001f]|uid|https?:|\d{8}/i.test(v.normalize('NFKC').replace(/[\s._-]+/g,''));
  const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&
    Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
  const same=(a,b)=>exact(a,Object.keys(b))&&Object.keys(b).every(k=>a[k]===b[k]);
  function validChannel(c,d){
    if(!exact(d,['total','s','up','pity','max','versions','rows'])||!int(d.total)||!int(d.s)||!int(d.up)||
      !int(d.pity,0,cap(c)-1)||!int(d.max,1,180)||!Array.isArray(d.versions)||d.versions.length>500||!d.versions.every(version)||
      !Array.isArray(d.rows)||d.rows.length>10000||d.s!==d.rows.length)return false;
    let last=0,time=0,ups=0,sure=false;
    for(const r of d.rows){
      if(!exact(r,['id','name','time','up','count','sort','version'])||!int(r.id,1,9999999)||!name(r.name)||
        typeof r.up!=='boolean'||(sure&&!r.up)||!int(r.time,1700000000,4102444800)||r.time<time||
        !int(r.count,1,cap(c))||r.sort!==last+r.count||!version(r.version))return false;
      if(r.up)ups++;
      last=r.sort;time=r.time;sure=!r.up;
    }
    return d.total===last+d.pity&&d.up===ups;
  }
  function valid(k,d){
    return k==='snapshot'&&exact(d,['link','channels','wallet'])&&typeof d.link==='string'&&/^[a-f0-9-]{36}$/.test(d.link)&&
      exact(d.channels,keys)&&keys.every(c=>validChannel(c,d.channels[c]))&&exact(d.wallet,['Poly','Tapes'])&&
      Object.values(d.wallet).every(v=>v===null||int(v));
  }
  // 公式の静的画像だけを対象にする。クエリ、署名、アカウント情報は受け付けない。
  const asset=v=>typeof v==='string'&&v.length<=300&&
    /^(?:game_record\/zzzv2|darkmatter\/nap\/prod_[a-z_]+)\/(?:[a-zA-Z0-9_-]+\/){1,5}[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(?:png|webp|jpe?g)$/.test(v);
  const pathOf=v=>{
    const cdn='https://act-webstatic.hoyoverse.com/';
    const path=typeof v==='string'&&v.startsWith(cdn)?v.slice(cdn.length):'';
    return asset(path)?path:'';
  };
  function parse(files,old,link){
    const icons={};
    const stats={},rows={limited:new Map(),engine:new Map()},wallet={Poly:null,Tapes:null};
    let dup=0;
    for(const file of files){
      if(!file||typeof file!=='object'||(file.retcode!=null&&number(file.retcode)!==0))invalid();
      const d=file.data??file;
      if(!Array.isArray(d?.type_stats)&&!Array.isArray(d?.list))invalid();
      if(d.type_stats){
        if(!Array.isArray(d.type_stats)||!Array.isArray(d.cur_tickets??[]))invalid();
        for(const t of d.type_stats){
          const c=channel(t?.gacha_type);
          if(!c)continue;
          const versions=t.has_data_vers??[];
          if(!Array.isArray(versions)||!versions.every(version))invalid();
          const record={total:number(t.total_count),s:number(t.s_count),up:number(t.up_count),
            pity:number(t.next_s_cur_times,0,cap(c)-1),max:number(t.new_s_max_times,1,180),versions:[...new Set(versions)].sort()};
          if(stats[c]&&JSON.stringify(stats[c])!==JSON.stringify(record))conflict();
          stats[c]=record;
        }
        for(const t of d.cur_tickets||[]){
          const key=ticket(t?.ticket_type);
          if(!key)continue;
          const n=number(t.ticket_cnt);
          if(wallet[key]!==null&&wallet[key]!==n)conflict();
          wallet[key]=n;
        }
      }
      if(d.list!=null&&!Array.isArray(d.list))invalid();
      for(const p of d.list||[]){
        const c=channel(p?.gacha_type);
        if(!c||['GACHA_STATE_NOT_START','3',3].includes(p.gacha_state))continue;
        if(!Array.isArray(p.cur_records??[]))invalid();
        for(const r of p.cur_records||[]){
          if(r.item_id==='0'||r.item_id===0)continue;
          if(r.rarity!=='S'||!name(r.name)||typeof r.is_up!=='boolean'||!version(p.version))invalid();
          const rec={id:number(r.item_id,1,9999999),name:r.name,time:number(r.record_time,1700000000,4102444800),
            up:r.is_up,count:number(r.count,1,cap(c)),sort:number(r.sort,1),version:p.version};
          const path=asset(r.icon_path)?r.icon_path:pathOf(r.icon);
          if(path)icons['icon:'+c+':'+rec.id]=path;
          const prev=rows[c].get(rec.sort);
          if(prev){if(!same(prev,rec))conflict();dup++}
          rows[c].set(rec.sort,rec);
        }
      }
    }
    const channels={},added={};
    for(const c of keys){
      if(!stats[c])partial();
      const d=channels[c]={...stats[c],rows:[...rows[c].values()].sort((a,b)=>a.sort-b.sort)};
      if(!validChannel(c,d))partial();
      const prev=old?.channels[c];
      if(prev&&(d.total<prev.total||prev.rows.some((r,i)=>!d.rows[i]||!same(d.rows[i],r))))conflict();
      added[c]=d.s-(prev?.s||0);
    }
    // 一部のファイルだけで既知の残高を「未取得」に戻さない。
    if(old&&Object.keys(wallet).some(k=>wallet[k]===null&&old.wallet[k]!==null))partial();
    const snapshot={link:old?.link||link,channels,wallet};
    if(!valid('snapshot',snapshot))invalid();
    const changed=!old||!same(wallet,old.wallet)||keys.some(c=>old.channels[c].total!==channels[c].total||
      old.channels[c].max!==channels[c].max||old.channels[c].versions.join()!==channels[c].versions.join());
    return {snapshot,added,dup,changed,icons};
  }
  const thresholds={limited:[30,60,80,110,140],engine:[25,50,70,90,120]};
  function rate(total,agents,engines){
    if(!agents&&!engines)return null;
    const limits=thresholds.limited.map((n,i)=>n*agents+thresholds.engine[i]*engines);
    const i=limits.filter(v=>total>v).length;
    return {i,label:['大幸運','幸運','好調','標準','苦戦','大苦戦'][i],limits};
  }
  const grade=(c,n)=>rate(n,Number(c==='limited'),Number(c==='engine'));
  function byItem(pu){
    const groups=new Map();
    for(const r of pu){
      if(!r.up||r.cost==null)continue;
      if(!groups.has(r.id))groups.set(r.id,[]);
      groups.get(r.id).push(r);
    }
    return groups;
  }
  function luck(agents,engines=[]){
    const cost=items=>items.reduce((sum,r)=>sum+r.cost,0);
    const a=cost(agents),b=cost(engines);
    return {a,b,total:a+b,grade:rate(a+b,agents.length,engines.length),
      losses:[...agents,...engines].reduce((n,r)=>n+r.losses.length,0)};
  }
  function validDisplay(k,v){
    if(/^pair:[1-9]\d{0,6}$/.test(k))return int(v,0,9999999);
    return /^icon:(limited|engine):[1-9]\d{0,6}$/.test(k)&&typeof v==='string'&&v.length<=8192&&
      /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(v);
  }
  function analyze(c,d){
    const copies=new Map(),rows=[];
    let last=0,losses=[],sure=false,wins=0,normal=0;
    for(const r of d.rows){
      const copy=(copies.get(r.id)||0)+1;
      copies.set(r.id,copy);
      const cost=r.up?r.sort-last:null;
      rows.push({...r,cost,copy,sure,losses:r.up?losses:[],grade:r.up?grade(c,cost):null});
      if(!sure){normal++;if(r.up)wins++}
      if(r.up){last=r.sort;losses=[]}else losses.push(r);
      sure=!r.up;
    }
    const pu=rows.filter(r=>r.up);
    return {rows,pu,normal,wins,sure,average:pu.length?last/pu.length:null,unspent:d.total-last};
  }
  const jst=sec=>new Date((sec+32400)*1000).toISOString().slice(0,19).replace('T',' ');
  const normalize=s=>s.normalize('NFKC').replace(/[\s「」・]/g,'').toLowerCase();
  function match(log,channels){
    const matches=new Set();
    for(const b of Object.values(log)){
      if(!keys.includes(b.channel)||!Array.isArray(b.rows))continue;
      for(const r of b.rows){
        if(r.rank!=='S')continue;
        for(const x of channels[b.channel].rows){
          if(normalize(r.name)===normalize(x.name)&&jst(x.time)===r.time.replace('T',' '))matches.add(b.channel+':'+x.sort);
        }
      }
    }
    return matches;
  }
  return {labels,keys,valid,parse,grade,analyze,jst,match,byItem,luck,validDisplay};
}
if(typeof module!=='undefined')module.exports={officialModel};

// 端末で縮小した画像だけを保存。履歴の反映を画像の取得完了まで待たせない。
async function officialThumbnail(path,signal){
  const response=await fetch('https://act-webstatic.hoyoverse.com/'+path,{
    mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal
  });
  if(!response.ok||!/^image\/(png|webp|jpeg)\b/i.test(response.headers.get('content-type'))||
    Number(response.headers.get('content-length'))>2097152)throw Error();
  const blob=await response.blob();
  if(blob.size>2097152)throw Error();
  const bitmap=await createImageBitmap(blob);
  try{
    if(Math.min(bitmap.width,bitmap.height)<16||Math.max(bitmap.width,bitmap.height)>4096)throw Error();
    const canvas=document.createElement('canvas'),side=72;
    canvas.width=canvas.height=side;
    const scale=side/Math.max(bitmap.width,bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,(side-w)/2,(side-h)/2,w,h);
    return canvas.toDataURL('image/webp',0.82);
  }finally{bitmap.close()}
}

function setupOfficial(plan,storage,manual){
  const m=officialModel();
  const app=document.getElementById('official');
  const el=id=>document.getElementById('of'+id);
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const format=v=>v==null?'未取得':v.toLocaleString('ja-JP');
  const pct=(wins,n)=>n?(100*wins/n).toFixed(1)+'%':'—';
  const err='保存先や内容が変わったか、通信に失敗しました。同期してから再試行してください。';
  app.innerHTML=`<div class="of-head"><div><small>HoYoLAB</small><h3>公式変調統計</h3></div>
    <a href="https://act.hoyolab.com/zzz/event/gacha-record/index.html?lang=ja-jp" target="_blank" rel="noopener noreferrer">公式ページを開く ↗</a></div>
    <p id="ofSaved"></p><p role="status" id="ofResult"></p><p role="status" id="ofImages"></p>
    <details id="ofSetup"><summary>ワンクリック取り込みの初回設定・拡張の更新</summary>
      <p>公式アイコンは拡張 v1.1.0 から対応。旧版をお使いの場合はZIPを同じフォルダーに上書き展開し、拡張機能の管理で「再読み込み」を押してください。再取り込みで過去分にも画像が付きます。</p>
      <ol><li>PCのChromeまたはEdgeで <a href="zzz-import.zip" download>拡張機能（ZIP）をダウンロード</a>し、保存する場所に展開します。</li>
      <li>拡張機能の管理で「デベロッパー モード」をオンにし、「パッケージ化されていない拡張機能を読み込む」で manifest.json のあるフォルダーを選び、ツールバーに固定します。</li>
      <li>このWikiと日本語の公式変調統計にログイン。公式画面で拡張ボタンを押し、初回だけWikiの保存先を確認します。</li></ol>
      <p>次回からは公式画面でボタンを1回押すと再読み込みし、独占と音動機の開催中・過去分を取り込みます。完了までタブを閉じずにお待ちください。iPhoneは同じWikiアカウントで同期してください。</p>
      <p>公式の表示に遅れがある場合があります。Cookie・UID・通信内容は収集しません。保存先の識別にはWiki専用のランダムな番号を使い、過去のS級記録も照合します。</p>
      <a href="https://github.com/chillitsuki/zzz-wiki/tree/main/extension" target="_blank" rel="noopener">拡張機能のソース</a></details>
    <details><summary>予備のJSON取り込み</summary>
      <p>同じアカウントの集計と両チャンネルの開催中・過去分をまとめて選択してください。公式統計の .json / .json.txt に対応。ファイル名・選択順は問いません。</p>
      <input type="file" accept=".json,.txt" multiple id="ofFiles" aria-label="公式統計JSON">
      <div id="ofPreview"></div></details>
    <div id="ofBody"></div><p id="ofDisplay"></p><div id="ofPlan"></div>`;
  let owner,epoch=0,synced=false,working=false,channel='limited',order='recent',limit=6;
  const notice=s=>el('Result').textContent=s;
  const show=()=>{
    document.querySelector('nav a[href="#pulls"]').click();
    app.scrollIntoView({block:'start'});
  };
  const store=storage(null,()=>{reset();render()},s=>el('Saved').textContent=s,
    {row:'zzz-official-stats-v1',label:'公式統計',valid:m.valid});
  let images,focusAgent=0,agentLimit=0,engineLimit=-1;
  const display=storage(null,()=>{
    if(store.values.snapshot)render();
  },s=>el('Display').textContent=s,
    {row:'zzz-official-display-v1',label:'画像・組み合わせ',valid:m.validDisplay});
  function missing(icons){
    return Object.entries(icons).filter(([k])=>!display.values[k]);
  }
  async function collect(icons,gen){
    const jobs=missing(icons);
    if(!jobs.length){
      el('Images').textContent='公式アイコン '+Object.keys(icons).length+'件保存済み';
      return;
    }
    images?.abort();
    const batch=images=new AbortController(),patch={};
    const timeout=setTimeout(()=>batch.abort(),22000);
    const current=()=>epoch===gen&&images===batch;
    el('Images').textContent='公式アイコンを取得中…';
    async function load(){
      while(jobs.length&&current()&&!batch.signal.aborted){
        const [k,path]=jobs.shift();
        try{
          const data=await officialThumbnail(path,batch.signal);
          if(m.validDisplay(k,data))patch[k]=data;
        }catch{/* 次の取り込みで不足分だけ再試行 */}
      }
    }
    await Promise.all(Array.from({length:4},load));
    clearTimeout(timeout);
    if(!current())return;
    const count=Object.keys(patch).length;
    if(count&&display.edit(patch))refreshIcons();
    const left=missing(icons).length;
    el('Images').textContent='公式アイコン '+(Object.keys(icons).length-left)+'件保存済み'+
      (left?' ／ '+left+'件は取得保留。次回取り込み時に再試行します。':'');
  }
  function refreshIcons(){
    for(const node of app.querySelectorAll('[data-official-icon]')){
      const src=display.values[node.dataset.officialIcon];
      if(!src)continue;
      const img=document.createElement('img');
      img.alt='';img.className='game-thumb of-art';img.src=src;
      img.onload=()=>{if(node.isConnected)node.replaceChildren(img)};
    }
  }
  function reset(){
    focusAgent=agentLimit=0;engineLimit=-1;
    el('Files').value='';el('Preview').replaceChildren();el('Plan').replaceChildren();
    notice('');limit=6;
  }
  function open(id){
    if(owner===id)return;
    owner=id;epoch++;synced=false;working=false;channel='limited';order='recent';
    images?.abort();images=null;el('Images').textContent='';
    store.open(id);display.open(id);
  }
  function destination(){
    if(owner===undefined||owner&&!synced)return {status:'waiting'};
    return owner?{status:'ready',link:store.values.snapshot?.link??null}:{status:'guest'};
  }
  const matches=doc=>m.match(manual(),doc.channels);
  function describe(result){
    const {snapshot,added,dup,changed}=result;
    const count=matches(snapshot).size;
    const delta=changed?'追加S級　限定 '+added.limited+'件 ／ 音動機 '+added.engine+'件':'変更なし';
    return delta+(dup?' · 重複 '+dup+'件を除外':'')+(count?' · 手入力との一致候補 '+count+'件（別集計）':'');
  }
  async function save(result,values,gen){
    if(working||gen!==epoch||values!==store.values||owner&&!synced)throw Error();
    working=true;
    try{
      if(result.changed)await store.apply(values,{snapshot:result.snapshot},()=>gen===epoch);
      else await store.fresh(values);
      if(gen!==epoch)throw Error();
      notice(describe(result)+(result.changed?' · 保存済み':''));
      if(Object.keys(result.icons).length)collect(result.icons,gen);
      else if(result.snapshot.channels.limited.s+result.snapshot.channels.engine.s)
        el('Images').textContent='画像情報なし。旧版の拡張は v1.1.0 に更新して再取り込みしてください。';
    }finally{if(gen===epoch)working=false}
  }
  async function receive(data,link){
    const gen=epoch,values=store.values,old=values.snapshot;
    if(location.origin!=='https://chillitsuki.github.io'||location.pathname!=='/zzz-wiki/'||window!==top||
      !owner||!synced||working||data?.schema!==1||link&&old?.link!==link)return {status:'failed'};
    show();
    let result;
    try{result=m.parse([data],old,crypto.randomUUID())}
    catch(e){notice('取り込み中止　'+explain(e));return {status:'shown'}}
    const unanchored=old&&m.keys.every(c=>!old.channels[c].rows.length);
    if((!link||unanchored)&&!(window.archiveLocale?.confirm??window.confirm)('今ログイン中のWikiに公式統計を保存して、このブラウザと連携しますか？\n'+
      describe(result)+'\n公式とWikiの両方がご自身のアカウントか確認してください。過去のS級がない場合は次回も確認します。')){
      notice('取り込みをキャンセルしました。');return {status:'shown'};
    }
    try{
      await save(result,values,gen);
      return {status:'ok',link:result.snapshot.link};
    }catch{if(gen===epoch)notice(err);return {status:'shown'}}
  }
  function explain(e){
    return /^(競合|未確定|部分取得) · /.test(e.message)?e.message:'未確定 · 公式統計の形式・ファイルを確認してください。';
  }
  el('Files').onchange=async()=>{
    const gen=epoch,values=store.values,files=Array.from(el('Files').files);
    const box=el('Preview');
    el('Files').value='';box.replaceChildren();notice('');
    if(!files.length)return;
    try{
      if(files.length>150||files.reduce((n,f)=>n+f.size,0)>16000000)throw Error();
      const parsed=await Promise.all(files.map(async f=>JSON.parse((await f.text()).replace(/^\uFEFF/,''))));
      if(gen!==epoch||values!==store.values)return;
      const r=m.parse(parsed,values.snapshot,crypto.randomUUID());
      const imageCount=missing(r.icons).length;
      box.innerHTML=`<p>${describe(r)} · 追加アイコン候補 ${imageCount}件</p><p>${m.keys.map(c=>m.labels[c]+' '+r.snapshot.channels[c].total+'連').join(' ／ ')}（${owner?'ログイン中のWiki':'ゲスト端末内'}）</p>
        ${r.changed||imageCount?'<button id="ofCommit">差分を保存</button>':''} <button id="ofCancel">キャンセル</button>`;
      el('Cancel').onclick=()=>box.replaceChildren();
      if(el('Commit'))el('Commit').onclick=async()=>{
        if(!(window.archiveLocale?.confirm??window.confirm)('同じ公式アカウントの統計と確認しましたか？ 凸計画は変更しません。'))return;
        try{await save(r,values,gen);box.replaceChildren()}catch{if(gen===epoch)notice(err)}
      };
    }catch(e){if(gen===epoch)box.textContent=explain(e)}
  };
  const grade=r=>r.grade?`<span class="of-grade of-g${r.grade.i}">${r.grade.label}</span>`:'';
  function icon(c,r){
    return '<span class="of-icon-slot" data-official-icon="icon:'+c+':'+r.id+'">'+fallback(c,r)+'</span>';
  }
  function fallback(c,r){
    if(c==='limited'){
      const agent=agentGuides.find(a=>a.name.split('（')[0]===r.name.split('（')[0]);
      const badge=agentBadge(agent?.name||r.name);
      if(badge)return badge;
    }
    return `<span aria-hidden="true" class="of-icon ${c}">${esc(Array.from(r.name.replace(/[「」]/g,''))[0]||'？')}</span>`;
  }
  const breakdown=r=>r.losses.map(x=>esc(x.name)+' '+x.count+'連 ＋ ').join('')+esc(r.name)+' '+r.count+'連';
  function card(c,r,i,duplicates){
    const copies=c==='limited'?'M'+Math.min(6,r.copy-1):'★'+Math.min(5,r.copy);
    return `<div class="of-row">${icon(c,r)}<div><b>${esc(r.name)}</b> <small>${r.copy}回目 · 推定${copies}</small>
      <div>${r.up?(r.sure?'確定PU':'通常PU'):'すり抜け'} · Sまで ${r.count}連${duplicates.has(c+':'+r.sort)?' · 手入力と一致候補':''}</div>
      <small>S級${i}件目 · 累計${format(r.sort)}連 · v${r.version.replace(/^v/i,'')}<br>${m.jst(r.time)} JST</small></div>
      <div class="of-cost">${r.up?'<strong>'+r.cost+'連</strong>'+grade(r):'非PU'}</div>
      ${r.losses.length?'<small class="of-line">'+breakdown(r)+'</small>':''}</div>`;
  }
  function pair(a,b){
    const select=(key,list)=>`<label>${m.labels[key]}<select id="of-${key}"><option value="">PUを選択</option>${[...list].reverse().map(r=>`<option value="${r.sort}">${esc(r.name)} · ${r.cost}連（累計${r.sort}）</option>`).join('')}</select></label>`;
    el('Pair').innerHTML=`<summary>キャラ＋モチーフの合算</summary><p>対応するPUを1件ずつ選んでください。すり抜け分も含みます。</p>
      ${select('limited',a)}${select('engine',b)}<p id="ofSum" role="status">未選択</p>`;
    el('Pair').onchange=()=>{
      const x=a.find(r=>r.sort===+el('-limited').value),y=b.find(r=>r.sort===+el('-engine').value);
      el('Sum').innerHTML=x&&y?`<strong>合計 ${x.cost+y.cost}連</strong><br>限定 ${x.cost}連（${breakdown(x)}）<br>音動機 ${y.cost}連（${breakdown(y)}）`:'未選択';
    };
  }
  function luckView(a,b){
    const agents=m.byItem(a),engines=m.byItem(b);
    const panel=el('Luck');
    if(!agents.size){panel.innerHTML='<p>限定キャラのPU獲得後にキャラ別の総合運を確認できます。</p>';return}
    if(!agents.has(focusAgent))focusAgent=a.at(-1).id;
    const key='pair:'+focusAgent;
    const rows=agents.get(focusAgent),weapons=engines.get(display.values[key])||[];
    const n=agentLimit||rows.length,w=engineLimit<0?weapons.length:Math.min(weapons.length,engineLimit);
    const selected=rows.slice(0,n),equipped=weapons.slice(0,w);
    const score=m.luck(selected,equipped);
    const count=(c,i)=>c==='limited'?'M'+Math.min(i-1,6)+(i>7?'超':''):'W'+Math.min(i,5)+(i>5?'超':'');
    function stages(c,list,chosen){
      return list.map((r,i)=>`<option value="${i+1}" ${i+1===chosen?'selected':''}>${count(c,i+1)}（${i+1}回）</option>`).join('');
    }
    function line(c,list){
      if(!list.length)return '';
      const sum=list.reduce((v,r)=>v+r.cost,0);
      return `<div class="of-part">${icon(c,list[0])}<div><b>${esc(list[0].name)}</b> · ${count(c,list.length)}
        <small>${list.length>1?list.map(r=>r.cost).join(' + ')+' ＝ ':''}${sum}連</small></div>
        ${grade({grade:m.grade(c,sum/list.length)})}</div>`;
    }
    panel.innerHTML=`<div class="of-head"><h3>キャラ別の総合運</h3><small>PU実質連数 · 暫定評価</small></div>
      <div class="of-choose"><label>限定キャラ<select id="ofAgent">${Array.from(agents,([id,list])=>`<option value="${id}" ${id===focusAgent?'selected':''}>${esc(list[0].name)} · ${list.length}回</option>`).join('')}</select></label>
      <label>何凸まで<select id="ofCopies">${stages('limited',rows,n)}</select></label></div>
      <div class="of-choose"><label>モチーフ音動機<select id="ofWeapon"><option value="0">未指定・未取得</option>${Array.from(engines,([id,list])=>`<option value="${id}" ${id===display.values[key]?'selected':''}>${esc(list[0].name)} · ${list.length}回</option>`).join('')}</select></label>
      <label>重ね数<select id="ofRefine" ${weapons.length?'':'disabled'}><option value="0">含めない</option>${stages('engine',weapons,w)}</select></label></div>
      <div class="of-verdict" aria-live="polite"><div><small>${w?'キャラ＋音動機':'キャラのみ'} · すり抜け ${score.losses}回込み</small>
        <strong>${format(score.total)}連</strong></div>${grade(score)}</div>
      ${line('limited',selected)}${line('engine',equipped)}
      <details><summary>各凸までの累計と評価基準</summary>
      <p>指定した音動機${w}回分を各段階に加算。PUで獲得した順に数え、配布・常設・すり抜けでの入手は凸数に含めません。M・Wは比較用の目安です。</p>
      ${rows.map((r,i)=>{const step=m.luck(rows.slice(0,i+1),equipped);return `<div class="of-step"><b>${count('limited',i+1)}${w?' ＋ W'+w:''}</b><span>${step.a} ＋ ${step.b} ＝ ${step.total}連</span>${grade(step)}</div>`}).join('')}
      <p>各PUの直前のすり抜けを含め、限定と音動機それぞれの6段階の上限を獲得数分足して比較します。今回の境界は ${score.grade.limits.join(' / ')} 連。確率順位ではありません。</p></details>
      <small>音動機の対応をキャラ別に保存します。表示範囲は選び直すと全獲得分に戻ります。</small>`;
    const redraw=()=>{luckView(a,b);refreshIcons()};
    el('Agent').onchange=()=>{focusAgent=+el('Agent').value;agentLimit=0;engineLimit=-1;redraw()};
    el('Copies').onchange=()=>{agentLimit=+el('Copies').value;redraw()};
    el('Refine').onchange=()=>{engineLimit=+el('Refine').value;redraw()};
    el('Weapon').onchange=()=>{
      const id=+el('Weapon').value;
      if(!id||engines.has(id))display.edit({[key]:id});
      engineLimit=-1;redraw();
    };
  }
  function render(){
    const doc=store.values.snapshot;
    const body=el('Body');
    if(!doc){
      body.innerHTML='<p>公式統計は未取得です。手入力・画像からの記録は下の欄で管理できます。</p>';
      el('Setup').open=true;return;
    }
    el('Setup').open=false;
    const {channels,wallet}=doc;
    const a=m.analyze('limited',channels.limited),b=m.analyze('engine',channels.engine);
    const d=channels[channel],results=channel==='limited'?a:b;
    const {wins,normal,sure,average,pu,rows,unspent}=results;
    const dup=matches(doc);
    body.innerHTML=`<div class="of-summary"><div>生涯・2種合計<strong>${format(channels.limited.total+channels.engine.total)}連</strong></div>
      <div>S級<strong>${format(channels.limited.s+channels.engine.s)}件</strong></div><div>PU<strong>${format(channels.limited.up+channels.engine.up)}件</strong></div></div>
      <div id="ofLuck"></div>
      <div class="of-tabs">${m.keys.map(c=>`<button data-channel="${c}" aria-pressed="${c===channel}">${m.labels[c]}</button>`).join('')}</div>
      <p>${format(d.total)}連 ／ S級 ${d.s}件 ／ PU ${d.up}件 ／ すり抜け ${d.s-d.up}件</p>
      <div class="of-summary"><div>S消化<strong>${d.pity} / ${d.max}</strong></div><div>通常枠勝率<strong>${pct(wins,normal)}</strong></div>
        <div>平均PU<strong>${average===null?'—':average.toFixed(1)+'連'}</strong></div></div>
      <p>次のSは${sure?'PU確定':'通常枠'} · 勝ち ${wins} / ${normal}（確定PUを除外）<br>直近PU以降 ${unspent}連 · PU実質連数はすり抜け込み</p>
      <label>獲得順・ランキング<select id="ofOrder"><option value="recent">新しい順</option><option value="best">PUが早い順</option><option value="worst">PUが遅い順</option></select></label>
      <div id="ofRows"></div><details><summary>6段階評価と推定の見方</summary>
      <p>大幸運・幸運・好調・標準・苦戦・大苦戦の順です。各段階の上限は限定 30 / 60 / 80 / 110 / 140連、音動機 25 / 50 / 70 / 90 / 120連。超過分は大苦戦です。独自の暫定目安で、確率順位ではありません。</p>
      <p>凸・重ねはこのチャンネルの同一アイテム獲得順から推定。配布や他の入手先は含まず、所持には反映しません。平均PUは最後のPUまでを集計します。</p></details>
      <details id="ofPair"></details>
      <p>ポリクローム ${format(wallet.Poly)} ／ 暗号化マスターテープ ${format(wallet.Tapes)}</p>
      <button id="ofCompare">凸計画との差分を確認</button>
      <p>手入力・画像との一致候補 ${dup.size}件。公式統計と手入力は別集計です。</p>`;
    for(const button of body.querySelectorAll('[data-channel]'))button.onclick=()=>{channel=button.dataset.channel;limit=6;render()};
    luckView(a.pu,b.pu);
    pair(a.pu,b.pu);
    function draw(){
      const list=order==='recent'?[...rows].reverse():[...pu].sort((x,y)=>(order==='best'?1:-1)*(x.cost-y.cost)||x.sort-y.sort);
      el('Rows').innerHTML=list.slice(0,limit).map((r,i)=>(order==='recent'?'':'<small>第'+(i+1)+'位</small>')+
        card(channel,r,rows.indexOf(r)+1,dup)).join('')+(list.length>limit?'<button id="ofMore">さらに表示</button>':'')+
        (!list.length?'<p>この条件の獲得記録はありません。</p>':'');
      refreshIcons();
      if(el('More'))el('More').onclick=()=>{limit+=20;draw()};
    }
    el('Order').value=order;el('Order').onchange=()=>{order=el('Order').value;limit=6;draw()};
    draw();
    el('Compare').onclick=()=>compare(doc,a.sure);
  }
  function compare(doc,sure){
    const values=plan.values,gen=epoch,box=el('Plan');
    const labels={Pity:'限定S消化',Sure:'次回PU保証',Poly:'ポリクローム',Tapes:'暗号化マスターテープ'};
    const fields=Object.entries({Pity:doc.channels.limited.pity,Sure:Number(sure),...doc.wallet})
      .filter(([k,v])=>v!==null&&values[k]!==v&&plan.valid(k,v));
    const display=(k,v)=>v===undefined?'未設定':k==='Sure'?(v?'確定':'通常'):format(v);
    box.innerHTML=`<h3>凸計画への反映</h3><p>選んだ現在値だけを置き換えます。過去の消費を差し引きません。A級天井・余波・所持数は変更しません。</p>
      ${fields.map(([k,v],i)=>`<label><input type="checkbox" value="${i}"> ${labels[k]}　${display(k,values[k])} → ${display(k,v)}</label>`).join('')||'<p>変更できる差分はありません。</p>'}
      ${fields.length?'<button id="ofApply">選択した現在値を反映</button>':''} <button id="ofClose">閉じる</button><p id="ofStatus" role="status"></p>`;
    el('Close').onclick=()=>box.replaceChildren();
    box.scrollIntoView({block:'nearest'});
    if(!fields.length)return;
    const btn=el('Apply');
    btn.onclick=async()=>{
      const chosen=Array.from(box.querySelectorAll('input:checked'),input=>fields[+input.value]);
      if(!chosen.length){el('Status').textContent='反映する項目を選んでください。';return}
      if(!(window.archiveLocale?.confirm??window.confirm)('選択した現在値で凸計画を更新しますか？'))return;
      btn.disabled=true;
      const live=()=>gen===epoch&&doc===store.values.snapshot&&btn.isConnected;
      try{
        await store.fresh(store.values);
        await plan.apply(values,Object.fromEntries(chosen),live);
        if(live()){
          box.innerHTML='<p>反映しました。</p><button id="ofRecalc">現在の目標で再計算</button>';
          el('Recalc').onclick=()=>{
            document.querySelector('nav a[href="#calc"]').click();
            document.getElementById('planRun').click();
            document.getElementById('planner').scrollIntoView({block:'start'});
          };
        }
      }catch{if(live())el('Status').textContent=err}
    };
  }
  window.zzzOfficial=Object.freeze({receive,destination});
  store.open(null);display.open(null);
  document.querySelector('nav a[href="#pulls"]').addEventListener('click',render);
  return {open,dirty:display.dirty,failure:()=>{synced=false;store.failure();display.failure()},async sync(client,id,current){
    await store.sync(client,id,current);
    if(!current()||id!==owner)return;
    synced=true;
    if(store.values.snapshot||display.dirty()){
      try{await display.sync(client,id,current)}catch{if(current())display.failure()}
    }
  }};
}

// 変調の実績。日付は画面上の時刻をそのまま扱う。シミュレーション結果とは独立。
function pullModel(){
  const channels={limited:'独占',engine:'音動機',standard:'常設',bangboo:'ボンプ',rerun:'独占再上映',replay:'音動機再奏'};
  const hits={unknown:'不明・対象外',pu:'PU（保証不明）',win:'通常PU',lost:'すり抜け',sure:'確定PU',special:'特別確定PU'};
  const kinds={agent:'エージェント',engine:'音動機',bangboo:'ボンプ'};
  const special=c=>['rerun','replay'].includes(c);
  const eligible=c=>['limited','engine'].includes(c)||special(c);
  const max=c=>['engine','bangboo','replay'].includes(c)?80:90;
  const integer=(v,n)=>Number.isInteger(v)&&v>=0&&v<=n;
  const clean=v=>typeof v==='string'&&v.length<=50&&!/[<>\u0000-\u001f]|uid|https?:|[0-9]{8}/i.test(v.normalize('NFKC').replace(/[\s._-]+/g,''));
  const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(v)&&
    Number.isFinite(Date.parse(v+'Z'))&&new Date(v+'Z').toISOString().slice(0,19)===v;
  const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
  const nullable=(n,x)=>n===null||integer(n,x);
  const initial=()=>({s:null,a:null,sg:null,ag:null});
  function valid(k,v){
    if(!v||typeof v!=='object'||Array.isArray(v))return false;
    if(k.startsWith('base:'))return Object.hasOwn(channels,k.slice(5))&&nullable(v.s,max(k.slice(5))-1)&&
      nullable(v.a,9)&&nullable(v.sg,1)&&nullable(v.ag,1);
    if(!uuid(k)||!uuid(v.rev))return false;
    if(v.deleted===true)return Object.keys(v).length===2;
    return Object.hasOwn(channels,v.channel)&&clean(v.pu)&&integer(v.order,9999)&&typeof v.ordered==='boolean'&&
      ['tapes','poly','spent'].every(x=>nullable(v[x],1e9))&&Array.isArray(v.rows)&&v.rows.length>=1&&v.rows.length<=60&&
      v.rows.every(r=>r&&date(r.time)&&clean(r.name)&&r.name.trim()&&Object.hasOwn(kinds,r.kind)&&
        ['S','A','B'].includes(r.rank)&&Object.hasOwn(hits,r.hit)&&(r.hit!=='special'||(special(v.channel)&&r.rank==='S'))&&nullable(r.prior,7)&&nullable(r.gain,100));
  }
  const key=r=>r.time+'|'+r.name.normalize('NFKC').replace(/\s/g,'').toLowerCase();
  const records=db=>Object.entries(db).filter(([k,b])=>uuid(k)&&!b.deleted);
  function overlaps(db,id,channel,rows){
    const seen=new Set(records(db).filter(([k,b])=>k!==id&&b.channel===channel).flatMap(([,b])=>b.rows.map(key)));
    const count=new Map();
    for(const r of rows)count.set(key(r),(count.get(key(r))||0)+1);
    return rows.map(r=>!!r.name&&(seen.has(key(r))||count.get(key(r))>1));
  }
  function reward(r,channel){
    if(r.gain!==null)return r.gain;
    if(channel==='bangboo'||r.rank==='B'||r.kind==='bangboo')return 0;
    if(r.kind==='engine')return r.rank==='S'?40:8;
    if(r.prior===null)return null;
    if(!r.prior)return 0;
    return r.rank==='S'?(r.prior===7?100:40):(r.prior===7?20:8);
  }
  function analyze(db,filter='all'){
    const states={},samples=[],entries=[],agents=new Map();
    const totals={count:0,s:0,loss:0,den:0,unknown:0,refund:0,missing:0,equiv:0,tapes:0,poly:0,spent:0,unknownCost:0};
    const ties=new Map();
    for(const [id,b] of records(db)){
      const ch=b.channel;
      if(filter!=='all'&&ch!==filter)continue;
      states[ch]??={...initial(),...db['base:'+ch]};
      for(const x of ['tapes','poly','spent'])totals[x]+=b[x]??0;
      if(b.tapes===null||b.poly===null||b.spent===null)totals.unknownCost++;
      b.rows.forEach((r,i)=>{
        const slot=[ch,r.time,b.order].join('/');
        if(!ties.has(slot))ties.set(slot,id);
        else if(ties.get(slot)!==id)ties.set(slot,null);
        entries.push({r,id,b,i,slot});
      });
    }
    entries.sort((x,y)=>x.r.time.localeCompare(y.r.time)||x.b.order-y.b.order||x.id.localeCompare(y.id)||x.i-y.i);
    for(const e of entries){
      const {r,b,slot}=e,ch=b.channel,t=states[ch],isS=r.rank==='S',isA=r.rank==='A';
      const uncertain=!b.ordered||!ties.get(slot);
      e.uncertain=uncertain;
      totals.count++;
      if(ch!=='bangboo')totals.equiv+=160;
      const gain=reward(r,ch);
      if(gain===null)totals.missing++;else totals.refund+=gain;
      if(isS)totals.s++;
      const hasPU=eligible(ch);
      if(uncertain){
        Object.assign(t,initial());
        if(isS&&hasPU)totals.unknown++;
        continue;
      }
      if(t.s!==null)t.s++;
      if(t.a!==null)t.a++;
      if(isS){
        const cost=t.s;
        if(cost!==null&&cost<=max(ch)){
          samples.push(cost);
          if(r.kind==='agent'){
            const list=agents.get(r.name)||[];
            list.push(cost);agents.set(r.name,list);
          }
        }
        if(hasPU){
          const normal=t.sg!==1&&(r.hit==='win'||r.hit==='lost'||(r.hit==='pu'&&t.sg===0&&!special(ch)));
          if(normal){totals.den++;if(r.hit==='lost')totals.loss++}
          else if(r.hit==='unknown'||(r.hit==='pu'&&(t.sg===null||special(ch)))||(['lost','win'].includes(r.hit)&&t.sg===1))totals.unknown++;
        }
        t.s=0;
      }
      if(isS||isA){
        t.a=0;
        // 再上映・再奏の初回特別確定は通常保証を消費しない。
        if(r.hit!=='special'){
          const ambiguous=isS&&special(ch)&&r.hit==='pu'&&t.sg!==0;
          t[isS?'sg':'ag']=!hasPU||ambiguous||r.hit==='unknown'?null:r.hit==='lost'?1:0;
        }
      }
      if(t.s>=max(ch))t.s=null;
      if(t.a>=10)t.a=null;
    }
    return {states,samples,entries,agents,totals};
  }
  // 実績反映は確定した差分だけ。消費・獲得前の所持・天井を補完しない。
  function proposal(db,id,plan,ownerKey,validField){
    const batch=db[id],patch={},notes=[];
    const set=(k,v)=>{if(validField(k,v))patch[k]=v;else notes.push('範囲外または残高不足の項目を除外しました。')};
    const {states,entries}=analyze(db,batch.channel);
    const gains=batch.rows.map(r=>reward(r,batch.channel));
    const adjust=(key,n)=>{
      if(!n)return;
      if(plan[key]===undefined)notes.push(({Poly:'ポリクローム',Tapes:'テープ',Residual:'余波'})[key]+'の現在値が未設定です。');
      else set(key,plan[key]+n);
    };
    if(batch.channel==='limited'){
      const t=states.limited;
      if(entries.at(-1)?.id===id&&batch.ordered){
        for(const [k,v] of Object.entries({Pity:t.s,APity:t.a,Sure:t.sg,ASure:t.ag})){
          if(v!==null)set(k,v);else notes.push('不明な天井・保証は変更しません。');
        }
      }else notes.push('独占の最新の確定順ではないため天井と保証は変更しません。');
    }
    if(['limited','engine','rerun','replay'].includes(batch.channel))adjust('Tapes',-batch.tapes);
    if(batch.channel!=='bangboo'){
      adjust('Poly',-batch.poly);
      adjust('Residual',gains.reduce((s,v)=>s+(v??0),0)-(batch.spent??0));
    }
    if(gains.includes(null))notes.push('不明な獲得余波は加算しません。');
    if([batch.tapes,batch.spent,batch.poly].includes(null))notes.push('不明な消費分は差し引きません。');
    const skip=new Set();
    for(const r of batch.rows){
      if(r.kind!=='agent')continue;
      const k=ownerKey(r.name);
      if(skip.has(k))continue;
      if(r.prior===null||!batch.ordered||((patch[k]??plan[k])!==undefined&&(patch[k]??plan[k])!==r.prior)){
        notes.push(r.name+'の獲得前の所持数・順番が不明、または現在値と不一致です。');
        skip.add(k);delete patch[k];continue;
      }
      set(k,Math.min(7,r.prior+1));
    }
    for(const [k,v] of Object.entries(patch))if(plan[k]===v)delete patch[k];
    return {patch,notes:[...new Set(notes)]};
  }
  return {channels,hits,kinds,max,eligible,special,valid,initial,records,overlaps,reward,analyze,proposal,date,clean};
}

// OCR の出力そのものは保存しない。時刻を含む行を抽出し、候補だけを入力欄へ渡す。
function pullCandidates(text){
  const rows=[];
  for(let line of text.normalize('NFKC').split(/\r?\n/)){
    line=line.replace(/\s+/g,'');
    if(!line||/uid|ユーザーID|https?:/i.test(line))continue;
    const m=line.match(/(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})日?(\d\d):(\d\d)(?::(\d\d))?/);
    if(!m&&!/\d\d:\d\d|[SAB]級/.test(line))continue;
    line=line.replace(m?.[0]||'','');
    if(/\d{8}/.test(line))continue;
    const rank=line.match(/^([SAB])級?|([SAB])級|([SAB])$/);
    line=line.replace(/エージェエント/g,'エージェント').replace(/普動機/g,'音動機').replace(/^_+|_+$/g,'');
    const kind=/エージェント/.test(line)?'agent':/音動機/.test(line)?'engine':/ボンプ/.test(line)?'bangboo':'';
    const name=line.replace(rank?.[0]||'','').replace(/エージェント|音動機|ボンプ|[|丨【】]/g,'');
    rows.push({time:m&&m[6]?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')+'T'+m.slice(4).join(':'):'',
      rank:rank?.slice(1).find(Boolean)||'',kind,name:pullModel().clean(name)?name:'',hit:'unknown',prior:null,gain:null});
  }
  return rows;
}

async function readPullImages(files,signal,notify){
  const urls=[];
  let worker,timer;
  const stop=()=>worker?.terminate();
  signal.addEventListener('abort',stop);
  const asset=async(path,hash)=>{
    const response=await fetch('https://cdn.jsdelivr.net/npm/'+path,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('OCR download');
    const bytes=new Uint8Array(await response.arrayBuffer());
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')!==hash)throw Error('OCR integrity');
    if(path.endsWith('.gz'))return bytes;
    const url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
    urls.push(url);
    return url;
  };
  try{
    notify('日本語の読み取り機能を準備中…');
    const [js,workerPath,core,data]=await Promise.all([
      window.Tesseract?null:asset('tesseract.js@6.0.1/dist/tesseract.min.js','10fff78484067759c43028a02a72d76d0b90eb17302bb23b58a9ec5410bc928b'),
      asset('tesseract.js@6.0.1/dist/worker.min.js','38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842'),
      asset('tesseract.js-core@6.0.0/tesseract-core-lstm.wasm.js','775a35df6f2ae100e02609443e6bd5cafcd07983dd6175454ca4a432a7730687'),
      asset('@tesseract.js-data/jpn@1.0.0/4.0.0_best_int/jpn.traineddata.gz','2b63ebfbf1484de4a08ce53b29ef98a1c17658a93cbd38acb665d7d316d0be88')
    ]);
    if(js)await new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.onload=()=>{s.remove();resolve()};s.onerror=reject;s.src=js;document.head.append(s);
    });
    signal.throwIfAborted();
    const error=new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('OCR timeout')),120000);
      signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});
    });
    const run=async()=>{
      // Worker が組み立てる辞書 URL を検証済みのローカル Blob に限定する。
      const dict=URL.createObjectURL(new Blob([data]));
      const source='const read=self.fetch.bind(self);self.fetch=(u,o)=>read(String(u).startsWith("data:")?u:'+JSON.stringify(dict)+',o);importScripts('+JSON.stringify(workerPath)+');';
      const local=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      urls.push(dict,local);
      worker=await Tesseract.createWorker('jpn',1,{workerPath:local,workerBlobURL:false,
        corePath:core+'#core.js',cacheMethod:'none',gzip:true,errorHandler:()=>{}});
      if(signal.aborted){stop();return}
      await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
      const pages=[];
      for(const file of files){
        signal.throwIfAborted();
        notify('端末内で読み取り中　'+(pages.length+1)+' / '+files.length);
        const bitmap=await createImageBitmap(file);
        const canvas=document.createElement('canvas');
        const scale=Math.min(2,2100/bitmap.width,2500/bitmap.height);
        canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
        const ctx=canvas.getContext('2d');
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),p=pixels.data;
        let light=0;
        for(let i=0;i<p.length;i+=40)light+=p[i+1];
        const dark=light*40/p.length<125;
        for(let i=0;i<p.length;i+=4){
          const v=(p[i]+2*p[i+1]+p[i+2])/4;
          p[i]=p[i+1]=p[i+2]=((dark?255-v:v)-120)*1.45+120;
        }
        ctx.putImageData(pixels,0,0);
        const result=await worker.recognize(canvas);
        canvas.width=canvas.height=0;
        pages.push(pullCandidates(result.data.text));
      }
      return pages;
    };
    return await Promise.race([run(),error]);
  }finally{
    clearTimeout(timer);stop();signal.removeEventListener('abort',stop);
    urls.forEach(url=>URL.revokeObjectURL(url));
  }
}

function setupPulls(plan,storage){
  const m=pullModel(),app=document.getElementById('pullApp');
  const el=id=>document.getElementById('pull'+id);
  const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const opts=(obj,value)=>Object.entries(obj).map(([k,v])=>`<option value="${k}" ${String(value)===k?'selected':''}>${v}</option>`).join('');
  const grade=n=>n?'M'+(n-1):'未所持';
  const prior={'':'不明',...Object.fromEntries(Array.from({length:8},(_,i)=>[i,grade(i)]))};
  const sure={'':'不明',0:'通常',1:'次回確定'};
  const input=(key,label,v,max=1e9)=>`<label>${label}<input name="${key}" type="number" inputmode="numeric" min="0" max="${max}" placeholder="不明" value="${esc(v)}"></label>`;
  const select=(key,label,items,v)=>`<label>${label}<select name="${key}">${opts(items,v??'')}</select></label>`;
  const value=(root,k)=>root.querySelector('[name="'+k+'"]').value.trim();
  const num=(root,k)=>value(root,k)===''?null:Number(value(root,k));
  const uuid=()=>crypto.randomUUID();
  const now=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,19)};
  const blank=(time=now())=>({time,rank:'',kind:'engine',name:'',hit:'unknown',prior:null,gain:null});
  let page=0,session=0,controller,draft,preview;
  app.innerHTML=`<div class="pl-tools"><label>集計範囲<select id="pullFilter"><option value="all">すべて</option>${opts(m.channels)}</select></label>
    <div class="pl-actions"><button id="pullOne">＋ 単発</button><button id="pullTen">＋ 10連</button><button id="pullPhoto">画像から</button></div></div>
    <p id="pullSaved" role="status"></p><p id="pullMessage" role="status"></p>
    <form id="pullEditor" hidden></form><div id="pullReview" hidden></div>
    <details id="pullStart"><summary>記録開始時の天井・PU保証</summary>
    <form id="pullBase"><p>最初の記録の直前までに消化した回数を入力。分からない値は空欄のままにします。</p>
    ${select('channel','チャンネル',m.channels,'limited')}<div class="pl-grid" id="pullInitial"></div>
    <button type="submit">開始状態を保存</button></form></details>
    <div id="pullStats"></div><div id="pullList"></div>
    <details><summary>集計方法と参考資料</summary><p>古い順に、同じチャンネルの前回Sから次のSまでを1区間として集計。通常の同種PUは引き継ぎ、再上映・再奏は別枠として扱う暫定集計です。SまたはAでA以上の天井をリセットします。抜けがある区間は「順番・連続性を確認」のチェックを外してください。</p>
    <p>独占・音動機と再上映・再奏のSのみ、すり抜け ÷（すり抜け＋通常PU）で計算。保証不明のPUは直前の状態で判断できる場合だけ集計。再上映・再奏の初回特別確定は通常保証と独立し、開催期が判別できないため排出区分の明示が必要です。余波は獲得前の所持と種類から算出し、実数の入力を優先。実際の提供内容と交換条件はゲーム内の詳細を優先してください。</p>
    <a href="https://wikiwiki.jp/zenless/変調" target="_blank" rel="noopener">変調の仕様（Wiki）</a> ／ <a href="https://zenless.hoyoverse.com/ja-jp/news/167503" target="_blank" rel="noopener">公式のお知らせ</a></details>`;
  const filter=el('Filter'),editor=el('Editor'),review=el('Review'),base=el('Base');
  const message=s=>el('Message').textContent=s;
  const show=node=>node.scrollIntoView({block:'start'});
  const store=storage(null,(_,full)=>{
    if(full){session++;cancel();el('Start').open=false;filter.value='all';page=0;base.elements.channel.value='limited';message('')}
    render();if(full||!el('Start').open)initial();
  },s=>el('Saved').textContent=s,{row:'zzz-pull-log-v1',valid:m.valid});
  function initial(){
    const c=value(base,'channel'),v=store.values['base:'+c]||m.initial();
    el('Initial').innerHTML=input('s','S消化',v.s,m.max(c)-1)+input('a','A以上消化',v.a,9)+
      (m.eligible(c)?select('sg','S保証',sure,v.sg)+select('ag','A保証',sure,v.ag):'');
  }
  base.elements.channel.onchange=initial;
  base.onsubmit=e=>{
    e.preventDefault();
    const c=value(base,'channel');
    const patch=Object.fromEntries(['s','a','sg','ag'].map(k=>[k,base.elements[k]?num(base,k):null]));
    if(store.edit({['base:'+c]:patch})){el('Start').open=false;filter.value=c;page=0;render();message('開始状態を保存しました。')}
  };
  let lastPlan;
  function render(){
    lastPlan=plan.values;
    const db=store.values,c=filter.value,{totals:t,states,samples,agents,entries}=m.analyze(db,c);
    const bars=Array.from({length:9},(_,i)=>samples.filter(n=>n>i*10&&n<=i*10+10).length);
    const mean=a=>(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1);
    const metrics=[['累計',t.count+'連'],['S級',t.s+'件'],['すり抜け',t.den?(100*t.loss/t.den).toFixed(1)+'%':'—'],['獲得余波',t.refund+'個']];
    const channels=c==='all'?Object.keys(m.channels).filter(k=>states[k]||db['base:'+k]):[c];
    el('Stats').innerHTML=`<div class="pl-metrics">${metrics.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')}</div>
      <p>すり抜け ${t.loss} / ${t.den}件（判定保留 ${t.unknown}件） · 余波不明 ${t.missing}件</p>
      ${channels.map(ch=>{const v=states[ch]||db['base:'+ch]||m.initial();
        return `<div class="pl-state"><b>${m.channels[ch]}</b> S消化 ${v.s??'—'} / ${m.max(ch)}　A以上 ${v.a??'—'} / 10
          ${m.eligible(ch)?' · S '+sure[v.sg??'']+' ／ A '+sure[v.ag??'']:''}</div>`}).join('')}
      <details ${samples.length?'open':''}><summary>S級までの分布 · 有効 ${samples.length}件</summary>
      <p>${samples.length?'平均 '+mean(samples)+'連　最短 '+Math.min(...samples)+'連　最長 '+Math.max(...samples)+'連':'確定した区間はありません。'}　除外 ${t.s-samples.length}件</p>
      <div class="pl-chart">${bars.map((n,i)=>`<div><b>${n}</b><i style="height:${Math.round(65*n/Math.max(...bars,1))}px"></i><small>〜${10*(i+1)}</small></div>`).join('')}</div>
      <p>キャラ別のS獲得コスト（確定区間）</p>${Array.from(agents,([name,a])=>`<div>${esc(name)} × ${a.length}　平均 ${mean(a)}連 ／ 合計 ${a.reduce((x,y)=>x+y,0)}連</div>`).join('')||'—'}</details>
      <details><summary>実消費とポリクローム換算</summary><p>実消費の入力分　テープ等 ${t.tapes} ／ ポリクローム ${t.poly} ／ 余波 ${t.spent}（未入力を含む記録 ${t.unknownCost}件）</p>
      <p>定価換算 ${t.equiv} ポリクローム（ボンプ以外 × 160、無料分・割引を考慮しない目安）</p></details>`;
    const ids=[...new Set(entries.reverse().map(e=>e.id))],uncertain=new Set(entries.filter(e=>e.uncertain).map(e=>e.id));
    page=Math.min(page,Math.max(0,Math.ceil(ids.length/10)-1));
    el('List').innerHTML='<h3>登録履歴 · '+ids.length+'組</h3>'+(!ids.length?'<p>単発・10連・画像から実績を追加できます。凸計画への反映は任意です。</p>':'')+
      ids.slice(page*10,page*10+10).map(id=>{
        const b=db[id],receipt=plan.values['receipt:'+id],rows=b.rows;
        return `<div class="pl-batch" data-id="${id}"><details><summary>${rows.at(-1).time.replace('T',' ')}　${m.channels[b.channel]} · ${rows.length}連　${esc(b.pu)}
          ${uncertain.has(id)?'（順番要確認）':''}</summary>
          ${rows.map((r,i)=>`<div class="pl-result"><b class="pl-${r.rank}">${i+1} · ${r.rank}</b> ${esc(r.name)}（${m.kinds[r.kind]}）${r.rank==='B'?'':m.hits[r.hit]} <small>${r.time.replace('T',' ')} ／ 余波 ${m.reward(r,b.channel)??'不明'}</small></div>`).join('')}
          <p>テープ等 ${b.tapes??'—'} ／ ポリ ${b.poly??'—'} ／ 余波消費 ${b.spent??'—'}</p></details>
          <div class="pl-actions"><button data-action="review">${receipt?(receipt.rev===b.rev?'反映済み':'訂正差分'):'凸計画へ反映'}</button><button data-action="edit">編集</button><button data-action="delete">削除</button></div></div>`;
      }).join('')+(ids.length>10?`<button data-page="-1" ${page?'':'disabled'}>前へ</button> ${page+1} / ${Math.ceil(ids.length/10)} <button data-page="1" ${(page+1)*10>=ids.length?'disabled':''}>次へ</button>`:'');
  }
  filter.onchange=()=>{page=0;render();if(filter.value!=='all'){base.elements.channel.value=filter.value;initial()}};
  function cancel(){
    controller?.abort();controller=null;draft=preview=null;
    editor.hidden=review.hidden=true;editor.replaceChildren();review.replaceChildren();
  }
  el('List').onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    if(button.dataset.page){page+=Number(button.dataset.page);render();show(el('List'));return}
    const id=button.closest('[data-id]').dataset.id;
    if(button.dataset.action==='delete'){
      if((window.archiveLocale?.confirm??window.confirm)('この履歴を削除しますか？ 反映済みの凸計画は変わりません。')&&store.edit({[id]:{rev:uuid(),deleted:true}})){
        cancel();render();message('履歴を削除しました。');
      }
    }else if(button.dataset.action==='review')inspect(id);
    else start(0,id);
  };
  function start(count,id){
    cancel();message('');
    const time=now();
    const b=store.values[id]||{channel:filter.value==='all'?'limited':filter.value,order:0,ordered:true,rows:Array.from({length:count},()=>blank(time))};
    draft={id:id||uuid(),rev:b.rev,photo:!count&&!id};
    editor.hidden=false;
    editor.innerHTML=`<h3>${id?'履歴の訂正':count?count+'連を記録':'画像から候補を作成'}</h3>
      <div class="pl-grid">${select('channel','チャンネル',m.channels,b.channel)}
      <label>当時のPU対象<input name="pu" maxlength="50" value="${esc(b.pu)}" placeholder="不明なら空欄"></label></div>
      ${draft.photo?`<p>UIDを除いた日本語の履歴表を選択してください。画像は端末内でのみ処理し、保存しません。初回は辞書等を約6 MBダウンロードします。</p>
        <label>画面上の順序<select name="direction"><option value="new">上が新しい</option><option value="old">上が古い</option></select></label>
        <input id="pullFiles" type="file" multiple accept="image/*" aria-label="履歴画像"><p role="status" id="pullReading">複数ページは新しいページから選択。誤認識・抜け・順序を確認してください。</p>`:''}
      <div class="pl-grid"><label>まとめて日時を指定<input type="datetime-local" step="1" name="time" value="${b.rows[0]?.time||now()}"></label>
      <button type="button" id="pullTime">全行に日時を適用</button></div>
      <p>古い順に上から入力。異なる時刻は保存時に自動整列します。同時刻内は矢印で並べ替えられます。</p>
      <div id="pullRows"></div><button type="button" id="pullAdd">＋ 行を追加</button>
      <label class="pl-check"><input type="checkbox" name="ordered" ${b.ordered&&!draft.photo?'checked':''}>順番・連続性を確認（未確認なら天井は不明）</label>
      <details ${id?'open':''}><summary>実消費・同時刻の順序（任意）</summary><p>今回の合計を入力。交換した分は二重に数えず、元の通貨で記録してください。未消費は0、不明は空欄。</p>
      <div class="pl-grid">${input('tapes','テープ等',b.tapes)}${input('poly','ポリクローム',b.poly)}${input('spent','余波消費',b.spent)}${input('order','同時刻の組順（小さい順）',b.order,9999)}</div></details>
      <p id="pullError" role="alert"></p><div class="pl-actions"><button type="submit" id="pullSave">履歴のみ保存</button><button type="button" id="pullCancel">キャンセル</button></div>`;
    el('Cancel').onclick=cancel;
    el('Add').onclick=()=>{if(nodes().length<60)draw([...read(),blank()])};
    el('Time').onclick=()=>{if(editor.elements.time.value)for(const n of nodes())n.querySelector('[name=at]').value=editor.elements.time.value;duplicates()};
    if(draft.photo)el('Files').onchange=scan;
    draw(b.rows);show(editor);
  }
  const nodes=()=>Array.from(el('Rows').children);
  const timestamp=s=>s.length===16?s+':00':s;
  const read=()=>nodes().map(n=>({time:timestamp(value(n,'at')),name:value(n,'item'),rank:value(n,'rank'),kind:value(n,'kind'),
    hit:value(n,'hit'),prior:num(n,'prior'),gain:num(n,'gain')}));
  function draw(rows){
    el('Rows').innerHTML=rows.map((r,i)=>`<div class="pl-row"><div class="pl-actions"><b>${i+1}</b><span class="pl-warning"></span>
      <button type="button" data-move="-1" aria-label="上へ" ${i?'':'disabled'}>↑</button>
      <button type="button" data-move="1" aria-label="下へ" ${i+1<rows.length?'':'disabled'}>↓</button>
      <button type="button" data-move="0">除外</button></div>
      <div class="pl-grid"><label>日時<input required name="at" type="datetime-local" step="1" value="${esc(r.time)}"></label>
      <label>獲得名<input required name="item" maxlength="50" autocomplete="off" value="${esc(r.name)}"></label>
      ${select('rank','ランク',{'':'要確認',S:'S',A:'A',B:'B'},r.rank)}${select('kind','種類',{'':'要確認',...m.kinds},r.kind)}
      ${select('hit','排出区分',m.hits,r.hit)}${select('prior','獲得前の所持',prior,r.prior)}
      ${input('gain','獲得余波（実数優先）',r.gain,100)}</div></div>`).join('');
    duplicates();
  }
  function duplicates(){
    const rows=read(),dup=m.overlaps(store.values,draft.id,value(editor,'channel'),rows);
    nodes().forEach((n,i)=>{
      const r=rows[i];
      n.querySelector('.pl-warning').textContent=[dup[i]?'重複候補':'',!r.kind||!r.rank||!r.name||!m.date(r.time)?'要確認':''].filter(Boolean).join(' · ');
    });
    return dup.some(Boolean);
  }
  editor.oninput=()=>{if(draft)duplicates()};
  editor.onclick=e=>{
    const btn=e.target.closest('[data-move]');
    if(!btn)return;
    const rows=read(),i=nodes().indexOf(btn.closest('.pl-row')),d=Number(btn.dataset.move);
    if(d)rows.splice(i+d,0,...rows.splice(i,1));else rows.splice(i,1);
    draw(rows);
  };
  async function scan(){
    const files=Array.from(el('Files').files),status=el('Reading');
    if(!files.length)return;
    const job=controller=new AbortController();
    el('Files').disabled=el('Save').disabled=true;
    const direction=value(editor,'direction');
    try{
      const pages=await readPullImages(files,job.signal,s=>status.textContent=s);
      if(job.signal.aborted)return;
      const rows=pages.flat();
      if(direction==='new')rows.reverse();
      const all=read().concat(rows).sort((a,b)=>a.time.localeCompare(b.time));
      if(all.length>60){status.textContent='1組60行までです。ページを分けてください。';return}
      draw(all);editor.elements.ordered.checked=false;
      status.textContent=rows.length?rows.length+'行の候補です。各行を確認し、重複分は除外してください。':'読み取れませんでした。表だけを切り出すか、手入力してください。';
    }catch{status.textContent='読み取りに失敗しました。通信と画像を確認するか、手入力してください。'}
    finally{if(!job.signal.aborted){el('Files').value='';el('Files').disabled=el('Save').disabled=false}}
  }
  editor.onsubmit=e=>{
    e.preventDefault();
    const {id,rev,photo}=draft;
    const fail=s=>el('Error').textContent=s;
    if(store.values[id]?.rev!==rev)return fail('別の変更があります。開き直して確認してください。');
    const b={rev:uuid(),channel:value(editor,'channel'),pu:value(editor,'pu'),order:num(editor,'order')??0,
      ordered:editor.elements.ordered.checked,tapes:num(editor,'tapes'),poly:num(editor,'poly'),spent:num(editor,'spent'),
      rows:read().sort((a,b)=>a.time.localeCompare(b.time))};
    if(b.rows.some(r=>r.hit==='special'&&(!m.special(b.channel)||r.rank!=='S')))return fail('特別確定PUは独占再上映・音動機再奏のS級のみ指定できます。');
    if(!m.valid(id,b))return fail('日時・名前・ランク・種類と数値を確認してください。UIDやURLは登録できません。');
    if(duplicates()&&!(window.archiveLocale?.confirm??window.confirm)('同時刻・同名の重複候補があります。別の獲得としてすべて残しますか？'))return;
    if((photo||rev)&&!(window.archiveLocale?.confirm??window.confirm)(b.rows.length+'件の内容と順序を確認しましたか？ 履歴のみ保存します。'))return;
    if(!store.edit({[id]:b}))return fail('保存できません。保存状態を確認してください。');
    cancel();page=0;filter.value=b.channel;filter.onchange();message('履歴を保存しました。凸計画は変更していません。');
    if(plan.values['receipt:'+id])inspect(id);else show(el('Stats'));
  };
  el('One').onclick=()=>start(1);el('Ten').onclick=()=>start(10);el('Photo').onclick=()=>start(0);
  function inspect(id){
    cancel();message('');
    const db=store.values,values=plan.values,receipt='receipt:'+id,old=values[receipt],original={...values};
    for(const [k,v] of old?.fields||[]){if(v===null)delete original[k];else original[k]=v}
    const {patch,notes}=m.proposal(db,id,original,plan.ownerKey,plan.valid);
    const labels={Pity:'独占 S消化',APity:'独占 A以上消化',Sure:'S保証',ASure:'A保証',Residual:'余波',Poly:'ポリクローム',Tapes:'暗号化マスターテープ'};
    for(const r of db[id].rows)if(r.kind==='agent')labels[plan.ownerKey(r.name)]=r.name;
    const format=(k,v)=>v==null?'未設定':k.endsWith('Sure')?sure[v]:k.includes(':')?grade(v):v;
    const fields=Object.entries(patch).map(([k,v])=>[k,original[k]??null,v]);
    const corrected=old&&db[id].rev!==old.rev;
    preview={id};
    review.hidden=false;
    review.innerHTML=`<h3>${old?corrected?'訂正差分':'反映済み':'凸計画に反映する項目'}</h3>
      <p>${esc(db[id].pu)} · ${db[id].rows.length}連 ／ ${m.channels[db[id].channel]}　${db[id].rows.at(-1).time.replace('T',' ')}</p>
      ${old?'<p>反映済みのため再加算しません。訂正分は凸計画で手動調整してください。</p>':'<p>既に計上した項目は選ばないでください。反映はこの組につき一度だけです。</p>'}
      ${old?old.fields.map(([k,v,w])=>`<p>${esc(labels[k]||k)}　${format(k,v)} → ${format(k,w)}${corrected?' ／ 訂正後 '+format(k,patch[k]??v):''}（現在 ${format(k,values[k])}）</p>`).join(''):''}
      ${fields.map(([k,v,w],i)=>old?.fields.some(f=>f[0]===k)?'':`<label class="pl-check">${old?'訂正候補':'<input type="checkbox" value="'+i+'">'} ${esc(labels[k]||k)}　${format(k,v)} → ${format(k,w)}</label>`).join('')}
      ${!old&&!fields.length?'<p>反映できる変更はありません。</p>':''}
      ${notes.map(n=>'<p>'+esc(n)+'</p>').join('')}
      <p id="pullNotice" role="alert"></p><div class="pl-actions">${old||!fields.length?'':'<button id="pullApply">選択して反映</button>'}
      <button id="pullForecast">現在の目標で再計算</button><button id="pullClose">閉じる</button></div>`;
    el('Close').onclick=cancel;
    el('Forecast').onclick=()=>{
      document.querySelector('nav a[href="#calc"]').click();
      document.getElementById('planRun').click();show(document.getElementById('planner'));
    };
    const ticket=preview;
    if(el('Apply'))el('Apply').onclick=async()=>{
      const selected=Array.from(review.querySelectorAll('input:checked'),n=>fields[+n.value]);
      if(!selected.length){el('Notice').textContent='反映する項目を選んでください。';return}
      if(!(window.archiveLocale?.confirm??window.confirm)('選択した'+selected.length+'項目だけを一度反映します。よろしいですか？'))return;
      const active=()=>preview===ticket&&db===store.values;
      const patch=Object.fromEntries(selected.map(([k,,v])=>[k,v]));
      patch[receipt]={rev:db[id].rev,fields:selected};
      const generation=session;
      el('Apply').disabled=true;
      try{
        await store.fresh(db);
        if(!active())throw Error();
        await plan.apply(values,patch,active);
        if(generation!==session)return;
        render();
        if(preview===ticket){inspect(id);message('選択した項目を反映しました。')}
      }catch{
        if(preview===ticket)el('Notice').textContent='反映結果を確認できません。同期完了後に差分を開き直してください。';
        if(generation===session)window.syncProgress?.();
      }
    };
    show(review);
  }
  document.querySelector('nav a[href="#pulls"]').addEventListener('click',()=>{
    const search=document.getElementById('search');
    if(search.value){search.value='';search.dispatchEvent(new Event('input'))}
    render();
  });
  store.open(null);
  return {records:()=>store.values,open:store.open,dirty:store.dirty,failure:store.failure,async sync(...args){await store.sync(...args);if(lastPlan!==plan.values)render()}};
}

if(typeof module!=='undefined')module.exports={pullModel,pullCandidates};

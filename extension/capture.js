// 実行するのは拡張ボタンを押したタブの最上位文書のみ。通信や認証情報には触れない。
(async function capture(){
  if(window!==top||location.origin!=='https://act.hoyolab.com'||location.pathname!=='/zzz/event/gacha-record/index.html')return {error:'page'};
  const types=['GACHA_TYPE_CHARACTER_UP','GACHA_TYPE_WEAPON_UP'];
  const wallets=['GACHA_TICKET_TYPE_POLYCHROME','GACHA_TICKET_TYPE_ENCRYPTED_MASTER_TAPE'];
  // 公式の静的画像だけを対象にする。クエリ、署名、アカウント情報は受け付けない。
  const asset=v=>typeof v==='string'&&v.length<=300&&
    /^(?:game_record\/zzzv2|darkmatter\/nap\/prod_[a-z_]+)\/(?:[a-zA-Z0-9_-]+\/){1,5}[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(?:png|webp|jpe?g)$/.test(v);
  const pathOf=v=>{
    const cdn='https://act-webstatic.hoyoverse.com/';
    const path=typeof v==='string'&&v.startsWith(cdn)?v.slice(cdn.length):'';
    return asset(path)?path:'';
  };
  const delay=()=>new Promise(resolve=>setTimeout(resolve,100));
  const deadline=Date.now()+90000;
  const wait=async(check,ms=15000)=>{
    const limit=Math.min(deadline,Date.now()+ms);
    while(!check()){
      if(Date.now()>limit)throw Error('timeout');
      await delay();
    }
  };
  const pick=(item,keys)=>Object.fromEntries(keys.map(k=>{
    const value=item[k];
    if(value!=null&&!['number','string','boolean'].includes(typeof value))throw Error('format');
    if(typeof value==='string'&&(value.length>70||/https?:|uid|[<>]/i.test(value)||
       k==='name'&&/\d{8}/.test(value.normalize('NFKC').replace(/[\s._-]+/g,''))))throw Error('format');
    return [k,value??null];
  }));
  const root=()=>document.querySelector('main.page');
  const state=()=>{
    const vm=root()?.__vue__;
    return vm?.$store?.state||vm?._setupProxy?.s||vm?.$children?.find(child=>child.$el===root())?._setupProxy?.s;
  };
  const buttons=()=>Array.from(root().querySelectorAll('.body-panel .tabs > button'));
  const topY=window.scrollY;
  let original,info;
  try{
    await wait(()=>root()?.matches('.page-logged-out,.page-no-role')||state()?.accountInited,20000);
    const s=state();
    if(!s?.loggedIn||root().matches('.page-logged-out,.page-no-role'))return {error:'login'};
    await wait(()=>!s.loading&&s.indexSyncStatus!=='loading'&&
      (s.indexSyncStatus==='error'||buttons().length>=2||root().matches('.page-no-role')));
    if(root().matches('.page-no-role'))return {error:'login'};
    if(s.indexSyncStatus!=='success'||!s.indexInfo?.type_stats)return {error:'partial'};
    info=s.indexInfo;
    const check=()=>{
      if(state()!==s||!s.loggedIn||s.indexInfo!==info||s.indexSyncStatus!=='success')throw Error('changed');
    };
    original=buttons().find(b=>b.classList.contains('tab-active'));
    const stats=info.type_stats.filter(t=>types.includes(t.gacha_type)).map(t=>({
      ...pick(t,['gacha_type','total_count','s_count','up_count','next_s_cur_times','new_s_max_times']),
      has_data_vers:Array.from(t.has_data_vers||[],v=>{if(typeof v!=='string'||!/^v?\d{1,3}\.\d{1,3}(?:\.\d{1,2})?$/i.test(v))throw Error();return v})
    }));
    const tickets=(info.cur_tickets||[]).filter(t=>wallets.includes(t.ticket_type)).map(t=>pick(t,['ticket_type','ticket_cnt']));
    const list=[];
    for(const [index,type] of types.entries()){
      check();
      // 公式の独占・音動機タブを順に押し、状態の一致を確かめてから読む。
      if(s.activeType!==type)buttons()[index].click();
      await wait(()=>{check();return s.activeType===type&&!s.loading});
      const band=()=>s.bandCache[type];
      const history=()=>band()?.history;
      for(let page=0;;page++){
        check();
        const h=history();
        if(page>120||!band()?.ready||!h||h.failed||s.syncStatus==='error'||s.activeType!==type)throw Error();
        if(h.next===h.versions.length)break;
        const before=h.next;
        await wait(()=>!!root().querySelector('.history-end')&&!s.historyLoadingByType[type]);
        const end=root().querySelector('.history-end');
        end.scrollIntoView({block:'center',behavior:'instant'});
        // 同じスクロール位置でも、公式画面が処理する下向きホイール操作を通知。
        end.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:100}));
        await wait(()=>{check();return history()?.failed||s.syncStatus==='error'||
          (!s.historyLoadingByType[type]&&history()?.next>before)});
      }
      for(const part of [band().cur,band().hist]){
        for(const pool of part.list||[]){
          if(pool.gacha_type!==type||['GACHA_STATE_NOT_START',3,'3'].includes(pool.gacha_state))continue;
          const cur_records=(pool.cur_records||[]).filter(r=>r.item_id!=='0'&&r.item_id!==0)
            .map(r=>{
              const record=pick(r,['item_id','name','rarity','is_up','count','sort','record_time']);
              const path=pathOf(r.icon);
              if(path)record.icon_path=path;
              return record;
            });
          if(cur_records.length)list.push({...pick(pool,['gacha_type','version']),cur_records});
        }
      }
    }
    check();
    return {schema:1,type_stats:stats,cur_tickets:tickets,list};
  }catch{
    return {error:!state()?'unsupported':!state().loggedIn?'login':'partial'};
  }finally{
    if(info&&state()?.indexInfo===info&&original?.isConnected&&!original.classList.contains('tab-active'))original.click();
    window.scrollTo({top:topY,behavior:'instant'});
  }
})()

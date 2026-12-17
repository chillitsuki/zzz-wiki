// MV3 のボタン操作だけを入口にする。外部メッセージや常駐スクリプトは使わない。
const wiki='https://chillitsuki.github.io/zzz-wiki/';
const messages={
  page:'対象外のページです。HoYoLABの公式変調統計ページを開いてください。',
  login:'公式ページのログインとゲームアカウントの選択を確認してください。',
  partial:'一部の統計を取得できませんでした。ログイン・通信・公式ページの読み込みを確認してください。保存はしていません。',
  unsupported:'このページまたはブラウザに対応していません。PC版Chrome・Edgeで公式の変調統計を開いてください。',
  account:'前回とWikiの保存先が異なります。元のアカウントでログインしてください。',
  wiki:'Wikiにログインし、同期の完了後にもう一度押してください。ゲストへは自動保存しません。',
  failed:'取り込みを確認できませんでした。Wikiの同期状態を確認して再試行してください。'
};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const run=async(tabId,options,documentId)=>{
  const [result]=await chrome.scripting.executeScript({
    target:documentId?{tabId,documentIds:[documentId]}:{tabId},...options
  });
  if(!result||result.frameId!==0||!result.documentId)throw Error();
  return result;
};
function sourcePage(){
  return location.origin==='https://act.hoyolab.com'&&location.pathname==='/zzz/event/gacha-record/index.html'&&window===top;
}
function destination(){
  if(location.origin!=='https://chillitsuki.github.io'||location.pathname!=='/zzz-wiki/'||window!==top)return null;
  return window.zzzOfficial?.destination()||{status:'waiting'};
}
function deliver(data,link){
  if(location.origin!=='https://chillitsuki.github.io'||location.pathname!=='/zzz-wiki/'||window!==top)return 'failed';
  return window.zzzOfficial.receive(data,link);
}
async function target(){
  const [existing]=await chrome.tabs.query({url:wiki+'*',currentWindow:true});
  const tab=existing||await chrome.tabs.create({url:'about:blank',active:false});
  if(!existing)await chrome.tabs.update(tab.id,{url:wiki+'#pulls'});
  const limit=Date.now()+25000;
  while(Date.now()<limit){
    await pause(300);
    if((await chrome.tabs.get(tab.id)).status!=='complete')continue;
    const {result,documentId}=await run(tab.id,{world:'MAIN',func:destination});
    if(!result)throw Error();
    if(result.status==='waiting')continue;
    await chrome.tabs.update(tab.id,{active:true});
    return {tabId:tab.id,documentId,status:result.status,link:result.link};
  }
  throw Error();
}
async function importStats(tabId){
  let source;
  try{source=await run(tabId,{func:sourcePage})}catch{return 'unsupported'}
  if(!source.result)return 'page';
  // 長時間開いていたページでも、同じタブの公式画面を再読込して最新状態から開始。
  const prior=source.documentId;
  await chrome.tabs.reload(tabId);
  const limit=Date.now()+30000;
  let current;
  while(Date.now()<limit){
    await pause(400);
    if((await chrome.tabs.get(tabId)).status!=='complete')continue;
    current=await run(tabId,{func:sourcePage});
    if(!current.result)return 'login';
    if(current.documentId!==prior)break;
  }
  if(!current||current.documentId===prior)return 'partial';
  const {result:data}=await run(tabId,{world:'MAIN',files:['capture.js']},current.documentId);
  if(!data||data.error)return Object.hasOwn(messages,data?.error)?data.error:'partial';
  if(data.schema!==1||!Array.isArray(data.list)||data.type_stats?.length!==2||JSON.stringify(data).length>4000000)return 'partial';
  const dst=await target();
  if(dst.status!=='ready')return 'wiki';
  const {link}=await chrome.storage.local.get('link');
  if(link&&dst.link!==link)return 'account';
  const {result}=await run(dst.tabId,{world:'MAIN',func:deliver,args:[data,link||null]},dst.documentId);
  if(result?.status==='ok'&&/^[0-9a-f-]{36}$/.test(result.link)){
    await chrome.storage.local.set({link:result.link});
    return 'ok';
  }
  return result?.status==='shown'?'shown':'failed';
}
let busy=false;
async function handleAction(tab){
  if(busy)return;
  busy=true;
  let status='unsupported';
  const badge=text=>chrome.action.setBadgeText({text});
  try{
    await badge('…');
    await chrome.action.setTitle({title:'独占・音動機を取得中…'});
    status=await importStats(tab.id);
  }catch{status='failed'}
  finally{busy=false}
  await badge(status==='ok'?'OK':'!');
  await chrome.action.setTitle({title:messages[status]||'Wikiの変調履歴で結果を確認してください'});
  if(Object.hasOwn(messages,status))await chrome.tabs.create({url:chrome.runtime.getURL('notice.html#'+status)});
}
chrome.action.onClicked.addListener(handleAction);

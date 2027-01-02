// The source text stays Japanese. Only display nodes and accessible labels change.
// Keys used by profiles, images, form values, saved progress and cloud sync stay intact.
(() => {
  'use strict';
  const bar = document.getElementById('language');
  const messages = window.archiveZh;
  if (!bar || !messages) return;
  const { labels, parts } = messages;
  const has = key => Object.prototype.hasOwnProperty.call(labels,key);
  const keyOf = text => text.trim().replace(/\s+/g,' ');
  const escapeRE = text => text.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
  const pieces = new RegExp(parts.sort((a,b)=>b.length-a.length).map(escapeRE).join('|'),'gu');
  const key = 'zzz-v2-language';
  const localeCode = value => /^(zh|zh-cn|zh-hans)$/i.test(value) ? 'zh' : value==='ja' ? 'ja' : '';
  const getLang = () => {
    const link = localeCode(new URLSearchParams(location.search).get('lang'));
    if (link) return link;
    try { return localeCode(localStorage.getItem(key)) || 'ja'; } catch { return 'ja'; }
  };
  let lang = getLang();
  function translate(text) {
    if (!/[一-龥ぁ-ヿ々]/.test(text)) return text;
    const source = keyOf(text);
    if (has(source)) return text.replace(/\S(?:[\s\S]*\S)?/,()=>labels[source]);
    if (/^残り \d+ 件$/.test(source)) return '剩余'+source.match(/\d+/)[0]+'项';
    if (/^\d+セット ／ \d+(用途|人)$/.test(source)) return source.replace('セット','套').replace('用途','种用途');
    text=text.replace(/(\d+)番を外した/g,'卸下$1号位后的');
    if (source.startsWith('個人画像 · ')) text=text.replace(/(\d+)点/,'$1张');
    else text=text.replace(/(\d+(?:\.\d+)?)点$/,'$1分');
    return text.replace(pieces,match=>labels[match]);
  }

  // Keep the original text available for switching back and for bilingual searches.
  const original = new WeakMap();
  const attrs = ['title','placeholder','aria-label','aria-description','alt'];
  const skip = 'script,style,svg,[translate="no"],#language,#termcards h3';
  const skipNode = el => !el || !!el.closest(skip);
  const raw = (node,attr='') => {
    const saved = original.get(node)?.[attr];
    const value = attr ? node.getAttribute(attr) : node.data;
    return saved && saved.shown===value ? saved.source : value;
  };
  function apply(node,attr='') {
    const source = raw(node,attr);
    if (source==null) return;
    if (!attr && node.parentElement?.matches('#termcards .tag') && !has(keyOf(source))) return;
    const shown = lang==='zh' ? translate(source) : source;
    const now = attr ? node.getAttribute(attr) : node.data;
    if (shown===now) return;
    if (!original.has(node)) original.set(node,Object.create(null));
    original.get(node)[attr]={source,shown};
    if (attr) node.setAttribute(attr,shown);
    else node.data=shown;
  }
  function visit(node) {
    if (node.nodeType===3) {
      if (node.parentElement?.tagName!=='TEXTAREA' && !skipNode(node.parentElement)) apply(node);
      return;
    }
    if (node.nodeType!==1 || skipNode(node)) return;
    const walker = document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
      acceptNode(el) {
        return el.nodeType===1 && el.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    do {
      const item = walker.currentNode;
      if(item.nodeType===3) {
        if(item.parentElement?.tagName!=='TEXTAREA') apply(item);
      }
      else for (const attr of attrs) if(item.hasAttribute(attr)) apply(item,attr);
    } while(walker.nextNode());
  }

  const observer=new MutationObserver(records=>{
    // Avoid feedback from translations and visit only newly rendered content.
    observer.disconnect();
    try {
      for (const record of records) {
        if (!record.target.isConnected) continue;
        if(record.type==='attributes') {
          if(!skipNode(record.target)) apply(record.target,record.attributeName);
        } else if(record.type==='characterData') visit(record.target);
        else for(const node of record.addedNodes) if(node.isConnected) visit(node);
      }
    } finally { watch(); }
  });
  function watch(){
    if (lang==='zh') observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributeFilter:attrs});
  }
  function render(initial=false) {
    observer.disconnect();
    document.documentElement.lang=lang==='zh'?'zh-Hans':'ja';
    bar.setAttribute('aria-label',lang==='zh'?'显示语言':'表示言語');
    for(const button of bar.querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.lang===lang));
    bar.hidden=false;
    if (!initial || lang==='zh') visit(document.body);
    watch();
  }
  function use(next) {
    lang=next;
    try { localStorage.setItem(key,lang); } catch {}
    const url=new URL(location.href);
    url.searchParams.set('lang',lang);
    try { history.replaceState(history.state,'',url); } catch {}
    render();
  }
  for(const button of bar.querySelectorAll('button')) button.addEventListener('click',()=>use(button.dataset.lang));
  function searchText(el,agents=[]) {
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    let ja='',cn='';
    while(walker.nextNode()){
      const s=raw(walker.currentNode);
      ja+=s;
      cn+=translate(s);
    }
    // A concise translation can omit names mentioned in the longer Japanese guide.
    for(const [name] of agents) if(ja.includes(name)) cn+=' '+translate(name);
    return (ja+' '+cn).toLowerCase();
  }
  const both = s => s+' '+translate(s);
  window.archiveLocale={both,translate,searchText,raw,confirm:message=>window.confirm(lang==='zh'?message.split('\n').map(translate).join('\n'):message)};
  document.addEventListener('DOMContentLoaded',()=>render(true),{once:true});
})();

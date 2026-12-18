import { CATEGORIES } from "./categories.js";

export function renderApp(siteName = "我的书架") {
  const safeName = String(siteName).replace(/[<>&"]/g, "");
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0f766e">
<title>${safeName}</title>
<style>
:root{--bg:#eef3f1;--card:#fff;--ink:#17332f;--muted:#71817d;--line:#dce6e2;--brand:#0f766e;--brand2:#115e59;--soft:#e2efec;--warm:#f7f0df;--shadow:0 12px 34px rgba(20,55,50,.10);--radius:20px}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
a{color:inherit;text-decoration:none}button,input,select{font:inherit}button{cursor:pointer}.wrap{width:min(1120px,100%);margin:0 auto;padding:0 18px 96px}
.topbar{position:sticky;top:0;z-index:20;background:rgba(238,243,241,.88);backdrop-filter:blur(16px);border-bottom:1px solid rgba(15,118,110,.10)}
.topbar-inner{width:min(1120px,100%);margin:auto;padding:14px 18px;display:flex;align-items:center;gap:18px}.brand{font-size:25px;font-weight:900;letter-spacing:.02em}.brand small{display:block;font-size:11px;color:var(--muted);font-weight:600;letter-spacing:.16em;margin-top:1px}
.nav{margin-left:auto;display:flex;gap:8px}.nav a{padding:9px 14px;border-radius:999px;color:var(--muted);font-weight:700}.nav a.active{background:var(--brand);color:#fff}
.hero{padding:28px 0 8px}.hero h1{font-size:clamp(30px,5vw,52px);line-height:1.08;margin:0}.hero p{color:var(--muted);font-size:16px}
.searchbar{display:flex;gap:10px;margin:22px 0 14px}.searchbar input{flex:1;min-width:0;border:1px solid var(--line);background:#fff;border-radius:999px;padding:15px 20px;outline:none;box-shadow:var(--shadow)}.searchbar input:focus{border-color:var(--brand)}
.btn{border:0;border-radius:999px;padding:12px 20px;background:var(--brand);color:#fff;font-weight:800;display:inline-flex;align-items:center;justify-content:center;gap:8px}.btn:hover{background:var(--brand2)}.btn.secondary{background:#fff;color:var(--brand);border:1px solid #b9d5cf}.btn.ghost{background:var(--soft);color:var(--brand2)}.btn:disabled{opacity:.45;cursor:not-allowed}
.category-label{font-size:13px;color:var(--muted);font-weight:800;margin:2px 2px 6px}
.chips{display:flex;gap:9px;overflow-x:auto;padding:4px 0 12px;scrollbar-width:none}.chip{white-space:nowrap;border:1px solid var(--line);background:#fff;color:var(--muted);padding:8px 15px;border-radius:999px;font-weight:700}.chip.active{background:var(--brand);border-color:var(--brand);color:#fff}
.section{margin-top:28px}.section-head{display:flex;align-items:end;justify-content:space-between;gap:16px;margin-bottom:15px}.section-head h2{margin:0;font-size:24px}.section-head span{color:var(--muted);font-size:14px}
.continue-card{background:linear-gradient(135deg,#e0efeb,#fff);border:1px solid #cfe3de;border-radius:24px;padding:16px;display:flex;gap:16px;align-items:center;box-shadow:var(--shadow)}
.cover{width:92px;aspect-ratio:3/4;object-fit:cover;border-radius:12px;background:var(--brand);box-shadow:0 10px 24px rgba(0,0,0,.18);flex:none}.cover.small{width:58px;border-radius:9px}.cover.large{width:150px;border-radius:16px}
.progress{height:7px;background:#d5e2de;border-radius:99px;overflow:hidden;margin-top:10px}.progress i{display:block;height:100%;background:var(--brand);border-radius:99px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:26px 22px}.book-card{min-width:0}.book-card .cover{width:min(100%,190px)}.book-card h3{margin:12px 0 4px;font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.meta{color:var(--muted);font-size:14px;line-height:1.55}.tags{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}.tag{background:var(--soft);color:var(--brand2);border-radius:999px;padding:5px 10px;font-size:12px;font-weight:700}
.list{display:grid;gap:12px}.row-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:13px;display:flex;gap:14px;align-items:center}.row-card h3{margin:0 0 4px}.row-card .spacer{flex:1}.icon-btn{border:0;background:var(--soft);color:var(--brand2);width:40px;height:40px;border-radius:50%;font-size:18px}
.empty{background:#fff;border:1px dashed #bfd2cc;border-radius:22px;padding:42px 22px;text-align:center;color:var(--muted)}.loading{padding:50px;text-align:center;color:var(--muted)}
.detail{display:grid;grid-template-columns:170px 1fr;gap:28px;padding-top:30px}.detail h1{font-size:clamp(30px,5vw,48px);margin:0 0 8px}.author{font-size:18px;color:var(--muted)}.intro{line-height:1.85;color:#405650;max-width:760px}.actions{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}.source{font-size:13px;color:var(--muted);line-height:1.7}.source a{color:var(--brand);text-decoration:underline}
.chapter-tools{display:flex;gap:10px;align-items:center;margin-bottom:10px}.chapter-tools input{flex:1;border:1px solid var(--line);border-radius:999px;padding:11px 16px;background:#fff;outline:none}
.chapters{background:#fff;border:1px solid var(--line);border-radius:22px;overflow:hidden}.chapter-link{display:flex;gap:16px;align-items:center;padding:16px 18px;border-bottom:1px solid #edf2f0}.chapter-link:last-child{border-bottom:0}.chapter-link:hover{background:#f4f8f7}.chapter-link .num{color:var(--muted);min-width:74px}.chapter-link .read{margin-left:auto;color:var(--brand);font-size:13px;font-weight:700}
.reader-shell{min-height:100vh;background:#f8f1df;color:#2d2a24}.reader-shell.night{background:#111827;color:#d7dee9}.reader-top{position:sticky;top:0;z-index:15;background:rgba(248,241,223,.92);backdrop-filter:blur(14px);border-bottom:1px solid rgba(90,70,30,.12)}.reader-shell.night .reader-top{background:rgba(17,24,39,.92);border-color:rgba(255,255,255,.1)}
.reader-top-inner{width:min(820px,100%);margin:auto;padding:12px 18px;display:flex;align-items:center;gap:12px}.reader-top .title{min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:800}.text-btn{border:0;background:transparent;color:inherit;font-weight:800;padding:8px}
.reading-progress{height:3px;background:rgba(15,118,110,.15)}.reading-progress i{display:block;height:100%;width:0;background:var(--brand)}
.reader{width:min(760px,100%);margin:auto;padding:34px 22px 54px}.reader .chapter-no{color:#8a7a5c;font-size:14px}.reader-shell.night .chapter-no{color:#93a4b8}.chapter-image{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:18px;margin:0 0 28px;box-shadow:0 14px 36px rgba(0,0,0,.18);background:#ddd}.reader h1{font-family:Georgia,"Songti SC","SimSun",serif;font-size:36px;line-height:1.25;margin:8px 0 30px}.reader article{font-family:Georgia,"Songti SC","SimSun",serif;line-height:2;text-align:justify}.reader article p{margin:0 0 1.15em;text-indent:2em}
.reader-panel{width:min(760px,calc(100% - 36px));margin:0 auto 22px;background:rgba(255,255,255,.62);border:1px solid rgba(90,70,30,.14);border-radius:20px;padding:16px}.reader-shell.night .reader-panel{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.12)}
.setting-row{display:flex;align-items:center;gap:14px;padding:9px 0}.setting-row label{width:82px;font-weight:700}.setting-row input[type=range]{flex:1;accent-color:var(--brand)}.switch{margin-left:auto;width:54px;height:30px;border-radius:99px;border:0;background:#cbd5d1;position:relative}.switch:after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:.2s}.switch.on{background:var(--brand)}.switch.on:after{left:27px}
.reader-actions{width:min(760px,calc(100% - 36px));margin:0 auto 70px;display:grid;grid-template-columns:1fr 1fr;gap:14px}.reader-actions .btn{padding:15px}
.update-row{display:flex;align-items:center;gap:12px;margin:2px 0 12px}.update-row span{color:var(--muted);font-size:14px}.update-row .btn{margin-left:auto;padding:10px 17px}
.modal-backdrop{position:fixed;inset:0;z-index:60;background:rgba(10,35,31,.48);display:none;align-items:center;justify-content:center;padding:18px}.modal-backdrop.show{display:flex}.modal{width:min(420px,100%);background:#fff;border-radius:24px;padding:24px;box-shadow:var(--shadow)}.modal h2{margin:0 0 8px}.modal p{color:var(--muted);line-height:1.6}.modal input{width:100%;border:1px solid var(--line);border-radius:14px;padding:14px 16px;outline:none}.modal input:focus{border-color:var(--brand)}.modal-actions{display:flex;gap:10px;margin-top:16px}.modal-actions .btn{flex:1}.sync-status{min-height:24px;margin-top:14px;color:var(--muted);line-height:1.6}.sync-status.error{color:#b42318}.sync-status.success{color:var(--brand2);font-weight:700}
.bottom-nav{display:none}.toast{position:fixed;left:50%;bottom:92px;transform:translate(-50%,20px);background:#17332f;color:#fff;padding:11px 17px;border-radius:999px;opacity:0;pointer-events:none;transition:.25s;z-index:50;box-shadow:var(--shadow)}.toast.show{opacity:1;transform:translate(-50%,0)}
@media(min-width:760px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}.wrap{padding-bottom:60px}}
@media(max-width:640px){.nav{display:none}.wrap{padding:0 16px 96px}.hero{padding-top:20px}.grid{gap:24px 16px}.detail{grid-template-columns:118px 1fr;gap:18px}.detail .cover.large{width:118px}.detail h1{font-size:30px}.intro{grid-column:1/-1}.actions{grid-column:1/-1}.source{grid-column:1/-1}.chapter-link .num{min-width:62px;font-size:14px}
.bottom-nav{display:grid;grid-template-columns:repeat(4,1fr);position:fixed;left:0;right:0;bottom:0;z-index:30;background:rgba(255,255,255,.94);backdrop-filter:blur(16px);border-top:1px solid var(--line);padding:7px 8px calc(7px + env(safe-area-inset-bottom))}.bottom-nav a{text-align:center;color:var(--muted);font-size:12px;font-weight:700;padding:5px}.bottom-nav b{display:block;font-size:20px;line-height:1.15}.bottom-nav a.active{color:var(--brand)}}
</style>
</head>
<body>
<div id="app"><div class="loading">正在打开书架…</div></div>
<nav class="bottom-nav" id="bottomNav">
  <a href="#/" data-route="home"><b>⌂</b>首页</a>
  <a href="#/shelf" data-route="shelf"><b>▦</b>书架</a>
  <a href="#/continue" data-route="continue"><b>◷</b>继续</a>
  <a href="#/mine" data-route="mine"><b>○</b>我的</a>
</nav>
<div class="toast" id="toast"></div>
<div class="modal-backdrop" id="manualSyncModal" role="dialog" aria-modal="true" aria-labelledby="manualSyncTitle">
  <form class="modal" id="manualSyncForm">
    <h2 id="manualSyncTitle">手动更新书源</h2>
    <p>输入更新密码后立即同步公开书源。每天凌晨 01:00 也会自动更新。</p>
    <input id="manualSyncPassword" type="password" autocomplete="current-password" placeholder="更新密码" required>
    <div class="sync-status" id="manualSyncStatus" aria-live="polite"></div>
    <div class="modal-actions">
      <button class="btn secondary" type="button" id="manualSyncCancel">取消</button>
      <button class="btn" type="submit" id="manualSyncSubmit">开始更新</button>
    </div>
  </form>
</div>
<script>
const SITE_NAME=${JSON.stringify(safeName)};
const CATEGORIES=${JSON.stringify(CATEGORIES)};
const app=document.getElementById('app');
const store={
  get(key,fallback){try{return JSON.parse(localStorage.getItem('novel:'+key))??fallback}catch{return fallback}},
  set(key,value){localStorage.setItem('novel:'+key,JSON.stringify(value))}
};
let shelf=store.get('shelf',{});
let shelfProtection=store.get('shelfProtection',{reported:{},pending:{}});
if(!shelfProtection||typeof shelfProtection!=='object')shelfProtection={reported:{},pending:{}};
shelfProtection.reported=shelfProtection.reported||{};
shelfProtection.pending=shelfProtection.pending||{};
let progress=store.get('progress',{});
let settings=store.get('settings',{fontSize:20,night:false});
let homeState={q:'',category:'全部',offset:0,books:[],categories:['全部',...CATEGORIES]};
let detailState={chapters:[],order:'desc',shown:200,filter:''};
let readerCleanup=null;

function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function fmtWords(n){n=Number(n||0);return n>=10000?(n/10000).toFixed(n>=100000?0:1)+'万字':n+'字'}
function fmtViews(n){n=Number(n||0);return n>=10000?(n/10000).toFixed(1)+'万人读':n+'次阅读'}
function toast(message){const el=document.getElementById('toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),1800)}
async function api(path){const res=await fetch(path,{headers:{accept:'application/json'}});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||'加载失败');return data}

let manualSyncBusy=false;
function openManualSync(){
  const modal=document.getElementById('manualSyncModal');
  const status=document.getElementById('manualSyncStatus');
  status.textContent='';status.className='sync-status';
  modal.classList.add('show');
  setTimeout(()=>document.getElementById('manualSyncPassword').focus(),30);
}
function closeManualSync(){
  if(manualSyncBusy)return;
  document.getElementById('manualSyncModal').classList.remove('show');
  document.getElementById('manualSyncPassword').value='';
}
document.addEventListener('click',event=>{
  if(event.target.closest('[data-manual-sync]'))openManualSync();
  if(event.target.id==='manualSyncModal')closeManualSync();
});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeManualSync()});
document.getElementById('manualSyncCancel').onclick=closeManualSync;
document.getElementById('manualSyncForm').onsubmit=async event=>{
  event.preventDefault();
  if(manualSyncBusy)return;
  const passwordInput=document.getElementById('manualSyncPassword');
  const submit=document.getElementById('manualSyncSubmit');
  const cancel=document.getElementById('manualSyncCancel');
  const status=document.getElementById('manualSyncStatus');
  manualSyncBusy=true;submit.disabled=true;cancel.disabled=true;passwordInput.disabled=true;
  submit.textContent='更新中…';status.className='sync-status';status.textContent='正在同步公开书源，请不要关闭页面…';
  try{
    const res=await fetch('/api/manual-sync',{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({password:passwordInput.value})});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(data.error||'更新失败，请稍后再试');
    status.className='sync-status success';
    status.textContent='更新完成：新增 '+Number(data.imported||0)+' 本，更新 '+Number(data.updated||0)+' 本，跳过 '+Number(data.skipped||0)+' 本'+(data.errors?'，'+Number(data.errors)+' 个来源有错误':'')+'。';
    passwordInput.value='';
    if(document.getElementById('bookGrid')){homeState.offset=0;homeState.books=[];await loadBooks(false)}
    toast('书源更新完成');
  }catch(error){
    status.className='sync-status error';status.textContent=error.message||'更新失败，请稍后再试';
  }finally{
    manualSyncBusy=false;submit.disabled=false;cancel.disabled=false;passwordInput.disabled=false;submit.textContent='开始更新';
  }
};
function routeParts(){return location.hash.replace(/^#\\/?/,'').split('/').filter(Boolean).map(decodeURIComponent)}
function setActive(name){document.querySelectorAll('[data-route]').forEach(a=>a.classList.toggle('active',a.dataset.route===name))}
function header(active){return '<header class="topbar"><div class="topbar-inner"><a class="brand" href="#/">'+esc(SITE_NAME)+'<small>NOVEL READER</small></a><nav class="nav"><a data-route="home" href="#/">首页</a><a data-route="shelf" href="#/shelf">书架</a><a data-route="continue" href="#/continue">继续阅读</a><a data-route="mine" href="#/mine">我的</a></nav></div></header>'}
function cover(book,cls=''){return '<img class="cover '+cls+'" loading="lazy" src="/cover/'+encodeURIComponent(book.id)+'" alt="'+esc(book.title)+'封面">'}
function latestProgress(){return Object.values(progress).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0]}
function saveProgress(book,chapter,percent){
  progress[book.id]={book:{id:book.id,title:book.title,author:book.author,category:book.category,chapterCount:book.chapterCount},chapterIndex:chapter.idx,chapterTitle:chapter.title,percent:Math.round(percent||0),updatedAt:Date.now()};
  store.set('progress',progress);
}
function saveShelfProtection(){store.set('shelfProtection',shelfProtection)}
let shelfProtectionFlushing=false;
async function flushShelfProtection(){
  if(shelfProtectionFlushing)return;
  shelfProtectionFlushing=true;
  try{
    for(const action of ['protect','unprotect']){
      const ids=Object.keys(shelfProtection.pending).filter(id=>shelfProtection.pending[id]===action);
      if(!ids.length)continue;
      const res=await fetch('/api/shelf-protection',{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({action,bookIds:ids})});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(data.error||'书架保护上报失败');
      for(const id of data.bookIds||[]){
        delete shelfProtection.pending[id];
        if(action==='protect')shelfProtection.reported[id]=1;
        else delete shelfProtection.reported[id];
      }
      // 书已不存在时保留本地书架条目，但不再反复上报不存在的 ID。
      for(const id of data.missing||[])delete shelfProtection.pending[id];
      saveShelfProtection();
    }
  }catch{/* 下次打开网站或增删书架时自动重试 */}
  finally{shelfProtectionFlushing=false}
}
function queueShelfProtection(id,action){
  if(action==='protect'){
    if(shelfProtection.reported[id])delete shelfProtection.pending[id];
    else shelfProtection.pending[id]='protect';
  }else{
    if(shelfProtection.reported[id])shelfProtection.pending[id]='unprotect';
    else delete shelfProtection.pending[id];
  }
  saveShelfProtection();
  flushShelfProtection();
}
function reportExistingShelfProtection(){
  let changed=false;
  for(const id of Object.keys(shelf)){
    if(!shelfProtection.reported[id]&&shelfProtection.pending[id]!=='protect'){
      shelfProtection.pending[id]='protect';changed=true;
    }
  }
  if(changed)saveShelfProtection();
  flushShelfProtection();
}
function toggleShelf(book){
  if(shelf[book.id]){delete shelf[book.id];queueShelfProtection(book.id,'unprotect');toast('已移出书架')}else{shelf[book.id]={id:book.id,title:book.title,author:book.author,category:book.category,chapterCount:book.chapterCount,addedAt:Date.now()};queueShelfProtection(book.id,'protect');toast('已加入书架，更新时不会删除')}
  store.set('shelf',shelf);
}
function bookCard(book){
  return '<article class="book-card"><a href="#/book/'+encodeURIComponent(book.id)+'">'+cover(book)+'<h3>'+esc(book.title)+'</h3></a><div class="meta">'+esc(book.author||'佚名')+' · '+esc(book.category||'')+'<br>'+esc(book.chapterCount||0)+'章 · '+fmtWords(book.wordCount)+' · '+fmtViews(book.views)+'</div><div class="tags"><span class="tag">'+esc(book.category||'')+'</span><span class="tag">'+esc(book.status||'连载中')+'</span>'+(book.qualityLabel?'<span class="tag">'+esc(book.qualityLabel)+'</span>':'')+(book.sourceName?'<span class="tag">'+esc(book.sourceName)+'</span>':'')+'</div></article>';
}
async function renderHome(append=false){
  setActive('home');
  if(!append){
    app.innerHTML=header('home')+'<main class="wrap"><section class="hero"><h1>我的书架</h1><p>公开书源自动同步，本地书架与阅读进度保存在这台设备。</p><form class="searchbar" id="searchForm"><input id="searchInput" placeholder="搜索书名 / 作者" value="'+esc(homeState.q)+'"><button class="btn">搜索</button></form><div class="update-row"><span>每天凌晨 01:00 自动更新</span><button class="btn secondary" type="button" data-manual-sync>手动更新</button></div><div class="category-label">男频分类</div><div class="chips" id="chips"></div></section><div id="continueBox"></div><section class="section"><div class="section-head"><h2>热门推荐</h2><span id="bookCount"></span></div><div id="bookGrid" class="grid"><div class="loading">正在加载…</div></div><div style="text-align:center;margin-top:28px"><button class="btn secondary" id="moreBtn" hidden>加载更多</button></div></section></main>';
    document.getElementById('searchForm').onsubmit=e=>{e.preventDefault();homeState.q=document.getElementById('searchInput').value.trim();homeState.offset=0;homeState.books=[];loadBooks(false)};
    const recent=latestProgress();
    if(recent){
      document.getElementById('continueBox').innerHTML='<section class="section"><div class="section-head"><h2>继续阅读</h2></div><a class="continue-card" href="#/read/'+encodeURIComponent(recent.book.id)+'/'+recent.chapterIndex+'">'+cover(recent.book,'small')+'<div style="flex:1;min-width:0"><strong style="font-size:19px">'+esc(recent.book.title)+'</strong><div class="meta">'+esc(recent.chapterTitle||'')+' · '+esc(recent.percent||0)+'%</div><div class="progress"><i style="width:'+Math.min(100,recent.percent||0)+'%"></i></div></div><span style="color:var(--brand);font-weight:900">继续 ›</span></a></section>';
    }
    document.getElementById('moreBtn').onclick=()=>loadBooks(true);
  }
  await loadBooks(append);
}
async function loadBooks(append){
  const grid=document.getElementById('bookGrid');if(!grid)return;
  if(!append)grid.innerHTML='<div class="loading">正在加载…</div>';
  const params=new URLSearchParams({limit:'24',offset:String(homeState.offset)});
  if(homeState.q)params.set('q',homeState.q);
  if(homeState.category&&homeState.category!=='全部')params.set('category',homeState.category);
  try{
    const data=await api('/api/books?'+params);
    homeState.categories=['全部',...(data.categories||[])];
    homeState.books=append?[...homeState.books,...data.books]:data.books;
    homeState.offset=homeState.books.length;
    const chips=document.getElementById('chips');
    if(chips)chips.innerHTML=homeState.categories.map(c=>'<button class="chip '+(c===homeState.category?'active':'')+'" data-category="'+esc(c)+'">'+esc(c)+'</button>').join('');
    chips?.querySelectorAll('[data-category]').forEach(btn=>btn.onclick=()=>{homeState.category=btn.dataset.category;homeState.offset=0;homeState.books=[];loadBooks(false)});
    document.getElementById('bookCount').textContent='共 '+data.total+' 本';
    grid.innerHTML=homeState.books.length?homeState.books.map(bookCard).join(''):'<div class="empty" style="grid-column:1/-1">还没有符合条件的小说。公开书源会在定时同步后自动加入。</div>';
    document.getElementById('moreBtn').hidden=homeState.books.length>=data.total;
  }catch(error){grid.innerHTML='<div class="empty" style="grid-column:1/-1">'+esc(error.message)+'</div>'}
}
function renderShelf(){
  setActive('shelf');
  const books=Object.values(shelf).sort((a,b)=>(b.addedAt||0)-(a.addedAt||0));
  app.innerHTML=header('shelf')+'<main class="wrap"><section class="hero"><h1>书架</h1><p>共 '+books.length+' 本，保存在当前浏览器。</p></section><section class="section"><div class="list">'+(books.length?books.map(book=>{
    const p=progress[book.id];
    return '<div class="row-card"><a href="#/book/'+encodeURIComponent(book.id)+'">'+cover(book,'small')+'</a><div style="min-width:0"><a href="#/book/'+encodeURIComponent(book.id)+'"><h3>'+esc(book.title)+'</h3></a><div class="meta">'+esc(book.author||'佚名')+' · '+esc(book.category||'')+(p?'<br>读到 '+esc(p.chapterTitle||'')+' · '+esc(p.percent||0)+'%':'')+'</div></div><div class="spacer"></div>'+(p?'<a class="btn ghost" href="#/read/'+encodeURIComponent(book.id)+'/'+p.chapterIndex+'">继续</a>':'')+'<button class="icon-btn" data-remove="'+esc(book.id)+'" title="移出书架">×</button></div>';
  }).join(''):'<div class="empty">书架还是空的，去首页挑一本吧。</div>')+'</div></section></main>';
  app.querySelectorAll('[data-remove]').forEach(btn=>btn.onclick=()=>{const id=btn.dataset.remove;delete shelf[id];store.set('shelf',shelf);queueShelfProtection(id,'unprotect');renderShelf();toast('已移出书架')});
}
function renderContinue(){
  setActive('continue');
  const items=Object.values(progress).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  app.innerHTML=header('continue')+'<main class="wrap"><section class="hero"><h1>继续阅读</h1><p>阅读进度只保存在当前设备。</p></section><section class="section"><div class="list">'+(items.length?items.map(item=>'<a class="row-card" href="#/read/'+encodeURIComponent(item.book.id)+'/'+item.chapterIndex+'">'+cover(item.book,'small')+'<div style="flex:1;min-width:0"><h3>'+esc(item.book.title)+'</h3><div class="meta">'+esc(item.chapterTitle||'')+' · '+esc(item.percent||0)+'%</div><div class="progress"><i style="width:'+Math.min(100,item.percent||0)+'%"></i></div></div><strong style="color:var(--brand)">继续 ›</strong></a>').join(''):'<div class="empty">还没有阅读记录。</div>')+'</div></section></main>';
}
function renderMine(){
  setActive('mine');
  app.innerHTML=header('mine')+'<main class="wrap"><section class="hero"><h1>我的</h1><p>无需账号，书架、进度和阅读设置都保存在当前浏览器。</p></section><section class="section"><div class="list"><div class="row-card"><div><h3>书架</h3><div class="meta">'+Object.keys(shelf).length+' 本</div></div><div class="spacer"></div><a class="btn ghost" href="#/shelf">打开</a></div><div class="row-card"><div><h3>阅读记录</h3><div class="meta">'+Object.keys(progress).length+' 本正在读</div></div><div class="spacer"></div><a class="btn ghost" href="#/continue">打开</a></div><div class="row-card"><div><h3>阅读设置</h3><div class="meta">字号 '+settings.fontSize+'px · '+(settings.night?'夜间模式':'日间模式')+'</div></div></div><div class="row-card"><div><h3>书源说明</h3><div class="meta">只收现代白话简体小说，古文/文言/半文半白不导入。同步中文维基文库现代白话精选、Project Gutenberg 现代中文、Internet Archive 现代中文公共领域/开放获取全文及配置的公开/授权 OPDS、RSS 来源；五类原创小说作者林小满。每本书详情页标注来源与授权。</div></div></div><div class="row-card"><div><h3>手动更新书源</h3><div class="meta">输入密码后立即同步；每天凌晨 01:00 自动更新。</div></div><div class="spacer"></div><button class="btn ghost" type="button" data-manual-sync>手动更新</button></div></div></section></main>';
}
document.addEventListener('click',async event=>{
  if(event.target.id!=='logoutBtn')return;
  await fetch('/api/site-logout',{method:'POST'}).catch(()=>{});
  location.reload();
});
async function renderDetail(id){
  setActive('home');
  app.innerHTML=header('home')+'<main class="wrap"><div class="loading">正在加载小说…</div></main>';
  try{
    const [bookData,chapterData]=await Promise.all([api('/api/books/'+encodeURIComponent(id)),api('/api/books/'+encodeURIComponent(id)+'/chapters')]);
    const book=bookData.book;
    detailState={chapters:chapterData.chapters||[],order:'desc',shown:200,filter:''};
    const p=progress[book.id];
    const inShelf=Boolean(shelf[book.id]);
    app.innerHTML=header('home')+'<main class="wrap"><section class="detail"><div>'+cover(book,'large')+'</div><div><h1>'+esc(book.title)+'</h1><div class="author">'+esc(book.author||'佚名')+'</div><div class="tags"><span class="tag">'+esc(book.category||'')+'</span><span class="tag">'+esc(book.status||'连载中')+'</span><span class="tag">'+fmtWords(book.wordCount)+'</span><span class="tag">'+esc(book.chapterCount||0)+'章</span><span class="tag">'+fmtViews(book.views)+'</span></div><p class="intro">'+esc(book.intro||'暂无简介。')+'</p><div class="actions"><a class="btn" href="#/read/'+encodeURIComponent(book.id)+'/'+(p?p.chapterIndex:0)+'">'+(p?'继续阅读':'开始阅读')+'</a><button class="btn secondary" id="shelfBtn">'+(inShelf?'移出书架':'加入书架')+'</button></div><div class="source">'+(book.sourceName?'来源：'+esc(book.sourceName)+(book.sourceUrl?' · <a target="_blank" rel="noopener" href="'+esc(book.sourceUrl)+'">查看原来源</a>':'')+'<br>':'')+(book.qualityLabel?'评分/热度：'+esc(book.qualityLabel)+(book.qualitySource?'（'+esc(book.qualitySource)+'）':'')+'<br>':'')+(book.license?'授权：'+esc(book.license):'')+'</div></div></section>'
      +(p?'<section class="section"><a class="continue-card" href="#/read/'+encodeURIComponent(book.id)+'/'+p.chapterIndex+'"><div style="flex:1"><strong>阅读进度</strong><div class="meta">读到 '+esc(p.chapterTitle||'')+' · '+esc(p.percent||0)+'%</div><div class="progress"><i style="width:'+Math.min(100,p.percent||0)+'%"></i></div></div><strong style="color:var(--brand)">继续 ›</strong></a></section>':'')
      +'<section class="section"><div class="section-head"><h2>章节目录</h2><span>共 '+detailState.chapters.length+' 章</span></div><div class="chapter-tools"><input id="chapterFilter" placeholder="搜索章节"><button class="btn secondary" id="orderBtn">倒序</button></div><div class="chapters" id="chapterList"></div><div style="text-align:center;margin-top:18px"><button class="btn secondary" id="moreChapters">显示更多章节</button></div></section></main>';
    document.getElementById('shelfBtn').onclick=e=>{toggleShelf(book);e.currentTarget.textContent=shelf[book.id]?'移出书架':'加入书架'};
    document.getElementById('orderBtn').onclick=e=>{detailState.order=detailState.order==='desc'?'asc':'desc';detailState.shown=200;e.currentTarget.textContent=detailState.order==='desc'?'倒序':'正序';drawChapters(book)};
    document.getElementById('chapterFilter').oninput=e=>{detailState.filter=e.target.value.trim();detailState.shown=200;drawChapters(book)};
    document.getElementById('moreChapters').onclick=()=>{detailState.shown+=300;drawChapters(book)};
    drawChapters(book);
  }catch(error){app.innerHTML=header('home')+'<main class="wrap"><div class="empty">'+esc(error.message)+'</div></main>'}
}
function drawChapters(book){
  const list=document.getElementById('chapterList');if(!list)return;
  let chapters=[...detailState.chapters];
  if(detailState.filter)chapters=chapters.filter(c=>c.title.includes(detailState.filter));
  if(detailState.order==='desc')chapters.reverse();
  const shown=chapters.slice(0,detailState.shown);
  const readIndex=progress[book.id]?.chapterIndex;
  list.innerHTML=shown.length?shown.map(c=>'<a class="chapter-link" href="#/read/'+encodeURIComponent(book.id)+'/'+c.idx+'"><span class="num">第 '+(c.idx+1)+' 章</span><span>'+esc(c.title)+'</span>'+(readIndex!=null&&c.idx<=readIndex?'<span class="read">已读</span>':'')+'</a>').join(''):'<div class="empty">没有找到章节。</div>';
  document.getElementById('moreChapters').hidden=shown.length>=chapters.length;
}
async function renderReader(id,index){
  setActive('continue');
  app.innerHTML='<div class="loading">正在打开章节…</div>';
  try{
    const data=await api('/api/books/'+encodeURIComponent(id)+'/chapters/'+encodeURIComponent(index));
    const book=data.book,chapter=data.chapter;
    const paragraphs=String(chapter.content||'').split(/\\n{2,}/).filter(Boolean);
    app.innerHTML='<div class="reader-shell '+(settings.night?'night':'')+'" id="readerShell"><header class="reader-top"><div class="reader-top-inner"><a class="text-btn" href="#/book/'+encodeURIComponent(book.id)+'">‹ 目录</a><div class="title">'+esc(book.title)+'</div><button class="text-btn" id="nightBtn">'+(settings.night?'日间':'夜间')+'</button><button class="text-btn" id="shelfReaderBtn">'+(shelf[book.id]?'已在书架':'加入书架')+'</button></div><div class="reading-progress"><i id="readBar"></i></div></header><main class="reader"><div class="chapter-no">第 '+(chapter.idx+1)+' 章 / 共 '+book.chapterCount+' 章</div><h1>'+esc(chapter.title)+'</h1>'+(chapter.imageUrl?'<img class="chapter-image" src="'+esc(chapter.imageUrl)+'" alt="'+esc(chapter.title)+'配图" loading="lazy" onerror="this.remove()">':'')+'<article id="article" style="font-size:'+settings.fontSize+'px">'+paragraphs.map(p=>'<p>'+esc(p).replace(/\\n/g,'<br>')+'</p>').join('')+'</article></main><section class="reader-panel"><div class="setting-row"><label>字体</label><button class="text-btn" id="fontMinus">A-</button><input id="fontRange" type="range" min="16" max="28" step="1" value="'+settings.fontSize+'"><button class="text-btn" id="fontPlus">A+</button><span id="fontValue">'+settings.fontSize+'px</span></div><div class="setting-row"><label>夜间模式</label><button class="switch '+(settings.night?'on':'')+'" id="nightSwitch" aria-label="夜间模式"></button></div><div class="setting-row"><label>本章进度</label><span id="percentText">0%</span><div class="progress" style="flex:1;margin:0"><i id="percentBar" style="width:0%"></i></div></div></section><nav class="reader-actions">'+(data.prev?'<a class="btn secondary" href="#/read/'+encodeURIComponent(book.id)+'/'+data.prev.idx+'">‹ 上一章</a>':'<button class="btn secondary" disabled>‹ 上一章</button>')+(data.next?'<a class="btn" href="#/read/'+encodeURIComponent(book.id)+'/'+data.next.idx+'">下一章 ›</a>':'<button class="btn" disabled>已是最后一章</button>')+'</nav></div>';
    window.scrollTo(0,0);
    const shell=document.getElementById('readerShell');
    const article=document.getElementById('article');
    function applySettings(){
      settings.fontSize=Math.min(28,Math.max(16,Number(settings.fontSize)||20));
      store.set('settings',settings);
      article.style.fontSize=settings.fontSize+'px';
      document.getElementById('fontRange').value=settings.fontSize;
      document.getElementById('fontValue').textContent=settings.fontSize+'px';
      shell.classList.toggle('night',settings.night);
      document.getElementById('nightBtn').textContent=settings.night?'日间':'夜间';
      document.getElementById('nightSwitch').classList.toggle('on',settings.night);
    }
    document.getElementById('fontRange').oninput=e=>{settings.fontSize=Number(e.target.value);applySettings()};
    document.getElementById('fontMinus').onclick=()=>{settings.fontSize--;applySettings()};
    document.getElementById('fontPlus').onclick=()=>{settings.fontSize++;applySettings()};
    const toggleNight=()=>{settings.night=!settings.night;applySettings()};
    document.getElementById('nightBtn').onclick=toggleNight;
    document.getElementById('nightSwitch').onclick=toggleNight;
    document.getElementById('shelfReaderBtn').onclick=e=>{toggleShelf(book);e.currentTarget.textContent=shelf[book.id]?'已在书架':'加入书架'};
    let ticking=false;
    const onScroll=()=>{
      if(ticking)return;ticking=true;
      requestAnimationFrame(()=>{
        const max=document.documentElement.scrollHeight-innerHeight;
        const percent=max>0?Math.min(100,Math.max(0,scrollY/max*100)):100;
        document.getElementById('readBar').style.width=percent+'%';
        document.getElementById('percentBar').style.width=percent+'%';
        document.getElementById('percentText').textContent=Math.round(percent)+'%';
        saveProgress(book,chapter,percent);
        ticking=false;
      });
    };
    const onKey=e=>{
      if(e.key==='ArrowLeft'&&data.prev)location.hash='#/read/'+encodeURIComponent(book.id)+'/'+data.prev.idx;
      if(e.key==='ArrowRight'&&data.next)location.hash='#/read/'+encodeURIComponent(book.id)+'/'+data.next.idx;
    };
    addEventListener('scroll',onScroll,{passive:true});
    addEventListener('keydown',onKey);
    readerCleanup=()=>{removeEventListener('scroll',onScroll);removeEventListener('keydown',onKey)};
    saveProgress(book,chapter,progress[book.id]?.chapterIndex===chapter.idx?progress[book.id].percent:0);
    onScroll();
  }catch(error){app.innerHTML=header('home')+'<main class="wrap"><div class="empty">'+esc(error.message)+'</div></main>'}
}
async function router(){
  if(readerCleanup){readerCleanup();readerCleanup=null}
  const parts=routeParts();
  if(parts[0]==='shelf')return renderShelf();
  if(parts[0]==='continue')return renderContinue();
  if(parts[0]==='mine')return renderMine();
  if(parts[0]==='book'&&parts[1])return renderDetail(parts[1]);
  if(parts[0]==='read'&&parts[1])return renderReader(parts[1],parts[2]||0);
  homeState.offset=0;homeState.books=[];
  return renderHome(false);
}
addEventListener('hashchange',router);
reportExistingShelfProtection();
router();
</script>
</body>
</html>`;
}

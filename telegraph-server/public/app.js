/* ══════════════════════════════════════
   ZGRAM
══════════════════════════════════════ */

const API_BASE = window.location.origin;

const S = {
  session:null, user:null, dialogs:[], messages:{},
  activeChat:null, replyTo:null, filter:'all',
  dark:false, premium:false, sessionLabel:'', pollTimer:null, lastMsgIds:{},
};

function loadPrefs(){
  S.dark    = localStorage.getItem('zg_dark')==='1';
  S.premium = localStorage.getItem('zg_premium')==='1';
  S.sessionLabel = localStorage.getItem('zg_session_label')||'';
  if(S.dark)document.documentElement.setAttribute('data-dark','');
  if(S.premium)document.documentElement.setAttribute('data-premium','');
}
loadPrefs();

/* ── keep layout stable on mobile when the keyboard opens / address bar hides ── */
function setAppHeight(){
  const h=(window.visualViewport?window.visualViewport.height:window.innerHeight);
  document.documentElement.style.setProperty('--app-height',h+'px');
}
setAppHeight();
window.addEventListener('resize',setAppHeight);
window.addEventListener('orientationchange',()=>setTimeout(setAppHeight,150));
if(window.visualViewport){
  window.visualViewport.addEventListener('resize',setAppHeight);
  window.visualViewport.addEventListener('scroll',setAppHeight);
}

const $=id=>document.getElementById(id);
const q=s=>document.querySelector(s);
const qAll=s=>document.querySelectorAll(s);
const COLORS=['#E53935','#D81B60','#8E24AA','#5E35B1','#1E88E5','#039BE5','#00ACC1','#00897B','#43A047','#7CB342','#FB8C00','#F4511E'];

function aColor(n=''){let h=0;for(const c of n)h=(h*31+c.charCodeAt(0))&0xffff;return COLORS[h%COLORS.length]}
function initials(n=''){return n.trim().split(/\s+/).map(w=>w[0]).join('').toUpperCase().slice(0,2)||'?'}
function fmtTime(ts){return new Date(ts*1000).toLocaleTimeString('en',{hour:'2-digit',minute:'2-digit',hour12:false})}
function fmtDate(ts){
  if(!ts)return'';
  const now=new Date(),d=new Date(ts*1000),diff=now-d;
  if(diff<60000)return'now';
  if(diff<3600000)return Math.floor(diff/60000)+'m';
  if(diff<86400000)return fmtTime(ts);
  if(diff<604800000)return['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()];
  return d.toLocaleDateString('en',{day:'numeric',month:'short'});
}
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>')}

function toast(msg,dur=2500){
  const t=q('.toast');if(!t)return;
  t.textContent=msg;t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),dur);
}

async function api(endpoint,body){
  try{
    const r=await fetch(API_BASE+'/api/'+endpoint,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({sessionString:S.session,...body})
    });
    return await r.json();
  }catch(e){return{error:'خطای شبکه: '+e.message};}
}

/* ══════════════════════════════
   SESSION TYPE — CLIENT SIDE PREVIEW
══════════════════════════════ */
function detectLocal(s){
  s=(s||'').trim();
  if(!s)return null;
  if(s.startsWith('1BvE'))return'mtcute';
  if(s.startsWith('1')){
    const p=s.slice(1);
    return(p.includes('+')||p.includes('/'))? 'GramJS':'Telethon';
  }
  try{
    const bytes=atob(s.replace(/-/g,'+').replace(/_/g,'/')).length;
    if(bytes===271)return'Pyrogram';
  }catch(_){}
  return'Unknown';
}

/* ══════════════════════════════
   APP UI
══════════════════════════════ */
function buildApp(){
  document.body.innerHTML=`
    <div class="loading-screen" id="loadingScreen">
      <div class="ls-logo">✈️</div>
      <div class="ls-title">Zgram</div>
      <div class="spin2"></div>
      <div class="ls-sub" id="loadTxt">در حال اتصال به تلگرام...</div>
    </div>
    <div id="appWrap" class="hidden">
      <aside class="sb" id="sb">
        <div class="sb-hdr">
          <button class="ib" id="menuBtn">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"/></svg>
          </button>
          <div class="sb-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="var(--text3)"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
            <input type="text" id="searchIn" placeholder="Search"/>
          </div>
        </div>
        <div class="filters">
          <button class="pill on" data-f="all">All</button>
          <button class="pill" data-f="unread">Unread</button>
          <button class="pill" data-f="user">Personal</button>
          <button class="pill" data-f="group">Groups</button>
          <button class="pill" data-f="channel">Channels</button>
          <button class="pill" data-f="bot">Bots</button>
        </div>
        <div class="chat-list" id="chatList"><div style="padding:20px;text-align:center;color:var(--text3)">در حال بارگذاری...</div></div>
        <nav class="sb-nav">
          <button class="sb-nav-btn on">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>Chats
          </button>
          <button class="sb-nav-btn" id="settingsNavBtn">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>Settings
          </button>
        </nav>
      </aside>
      <main class="ca" id="ca">
        <div class="empty-st" id="emptySt">
          <div class="eico">✈️</div>
          <h3>Zgram</h3>
          <p>یک چت انتخاب کن</p>
        </div>
        <div class="chat-view" id="chatView">
          <div class="ch">
            <button class="ib mob-back" id="backBtn">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>
            </button>
            <div class="ch-av" id="chAv"></div>
            <div class="ch-info">
              <div class="ch-name" id="chName">...</div>
              <div class="ch-sub" id="chSub">...</div>
            </div>
            <div class="ch-acts">
              <button class="ib" id="chatInfoBtn">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
              </button>
            </div>
          </div>
          <div class="msgs" id="msgs"></div>
          <div class="rp-preview hidden" id="rpPrev">
            <div class="rp-bar"></div>
            <div class="rp-info">
              <div class="rp-name" id="rpName"></div>
              <div class="rp-text" id="rpTxt"></div>
            </div>
            <button class="rp-cls" id="rpCls">✕</button>
          </div>
          <div class="inp-bar">
            <button class="ib" id="emojiBtn">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z"/></svg>
            </button>
            <textarea id="msgInp" class="msg-inp" rows="1" placeholder="پیام بنویس..."></textarea>
            <button class="send-btn" id="sendBtn">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
            </button>
          </div>
        </div>
      </main>
      <div class="rp" id="rp">
        <div class="rp-hdr">
          <button class="ib" id="rpClose">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>
          </button>
          <h3 id="rpTitle">Info</h3>
        </div>
        <div class="rp-body" id="rpBody"></div>
      </div>
    </div>
    <div class="ctx hidden" id="ctx"></div>
    <div class="toast"></div>
    <div id="overlay" style="display:none;position:fixed;inset:0;z-index:49" onclick="closeAll()"></div>`;
  bindEvents();
}

async function initApp(){
  buildApp();
  $('loadTxt').textContent='در حال بارگذاری چت‌ها...';
  const res=await api('dialogs',{limit:50});
  if(res.error){
    toast('⚠️ '+res.error);
    $('chatList').innerHTML=`<div style="padding:20px;text-align:center;color:var(--red);font-size:13px;line-height:1.6">❌ ${esc(res.error)}</div>`;
  }else{S.dialogs=res.dialogs||[];renderDialogs();}
  $('loadingScreen').style.display='none';
  $('appWrap').classList.remove('hidden');
  startPolling();
}

function renderDialogs(filter='all',search=''){
  const list=$('chatList');
  let chats=[...S.dialogs];
  if(search)chats=chats.filter(c=>c.name.toLowerCase().includes(search.toLowerCase()));
  if(filter==='unread')chats=chats.filter(c=>c.unreadCount>0);
  if(['user','group','channel','bot'].includes(filter))chats=chats.filter(c=>c.type===filter);
  chats.sort((a,b)=>(b.pinned-a.pinned)||(b.date-a.date));
  if(!chats.length){list.innerHTML='<div style="padding:24px;text-align:center;color:var(--text3);font-size:13px">چتی پیدا نشد</div>';return;}
  list.innerHTML=chats.map(ch=>{
    const col=aColor(ch.name),av=initials(ch.name);
    const ico=ch.type==='channel'?'📢 ':ch.type==='group'?'👥 ':ch.type==='bot'?'🤖 ':'';
    const badge=ch.unreadCount?`<span class="badge">${ch.unreadCount>99?'99+':ch.unreadCount}</span>`:'';
    return `<div class="ci${S.activeChat===ch.id?' active':''}" data-id="${ch.id}"
      onclick="openChat('${ch.id}')" oncontextmenu="chatCtx(event,'${ch.id}')">
      <div class="ci-av" style="background:${col}">${av}</div>
      <div class="ci-body">
        <div class="ci-top"><span class="ci-name">${ico}${esc(ch.name)}</span><span class="ci-time">${fmtDate(ch.date)}</span></div>
        <div class="ci-bot"><span class="ci-prev">${esc(ch.message||'')}</span>${badge}</div>
      </div></div>`;
  }).join('');
}

async function openChat(chatId){
  S.activeChat=chatId;
  const chat=S.dialogs.find(c=>c.id===chatId);if(!chat)return;
  chat.unreadCount=0;renderDialogs(S.filter,$('searchIn').value);
  $('chAv').style.background=aColor(chat.name);$('chAv').textContent=initials(chat.name);
  $('chName').textContent=chat.name;
  $('chSub').textContent=chat.type==='channel'?'channel':chat.type==='group'?'group':chat.type==='bot'?'bot':'last seen recently';
  $('emptySt').style.display='none';$('chatView').classList.add('open');
  $('ca').classList.add('slide-in');$('sb').classList.add('slide-out');
  $('msgs').innerHTML='<div class="msg-loading"><div class="spin2"></div> در حال بارگذاری...</div>';
  const res=await api('messages',{chatId,limit:50});
  if(res.error){$('msgs').innerHTML=`<div class="msg-loading" style="color:var(--red)">خطا: ${esc(res.error)}</div>`;return;}
  S.messages[chatId]=res.messages||[];
  if(res.messages?.length)S.lastMsgIds[chatId]=res.messages[res.messages.length-1].id;
  renderMessages(chatId);$('msgInp').focus();
}

function renderMessages(chatId){
  const area=$('msgs'),msgs=S.messages[chatId]||[];
  if(!msgs.length){area.innerHTML='<div class="msg-loading" style="color:var(--text3)">هنوز پیامی وجود ندارد</div>';return;}
  const chat=S.dialogs.find(c=>c.id===chatId);
  const isGroup=chat&&(chat.type==='group'||chat.type==='channel');
  area.innerHTML='<div class="date-sep"><span>پیام‌های اخیر</span></div>';
  msgs.forEach(m=>appendMsg(m,isGroup,false));area.scrollTop=area.scrollHeight;
}

function appendMsg(msg,isGroup,scroll=true){
  const area=$('msgs'),row=document.createElement('div');
  row.className='msg-row '+(msg.out?'out':'in');row.dataset.id=msg.id;
  let av='',sn='';
  if(!msg.out&&isGroup&&msg.senderName){
    const c=aColor(msg.senderName);
    av=`<div class="msg-av" style="background:${c}">${initials(msg.senderName)}</div>`;
    sn=`<div class="msg-sender" style="color:${c}">${esc(msg.senderName)}</div>`;
  }
  row.innerHTML=`${av}<div class="bubble">${sn}<div>${esc(msg.text)}</div>
    <div class="bubble-meta"><span class="btime">${fmtTime(msg.date)}</span>${msg.out?'<span class="tick">✓✓</span>':''}</div>
  </div>`;
  row.addEventListener('contextmenu',e=>msgCtx(e,msg));
  area.appendChild(row);if(scroll)area.scrollTop=area.scrollHeight;
}

async function sendMsg(){
  const inp=$('msgInp'),text=inp.value.trim();
  if(!text||!S.activeChat)return;
  inp.value='';inp.style.height='auto';cancelReply();
  const tmp={id:Date.now(),text,date:Math.floor(Date.now()/1000),out:true};
  if(!S.messages[S.activeChat])S.messages[S.activeChat]=[];
  S.messages[S.activeChat].push(tmp);
  const chat=S.dialogs.find(c=>c.id===S.activeChat);
  appendMsg(tmp,chat&&(chat.type==='group'||chat.type==='channel'));
  const res=await api('send',{chatId:S.activeChat,text,replyToId:S.replyTo?.id||null});
  if(res.error)toast('⚠️ '+res.error);
  else{if(chat){chat.message=text;chat.date=Math.floor(Date.now()/1000);}renderDialogs(S.filter,$('searchIn').value);}
}

function startPolling(){
  if(S.pollTimer)clearInterval(S.pollTimer);
  S.pollTimer=setInterval(async()=>{
    if(!S.activeChat)return;
    try{
      const res=await api('messages',{chatId:S.activeChat,limit:5});
      if(res.error||!res.messages?.length)return;
      const lastId=S.lastMsgIds[S.activeChat]||0;
      const newMsgs=res.messages.filter(m=>m.id>lastId);
      if(newMsgs.length){
        const chat=S.dialogs.find(c=>c.id===S.activeChat);
        const isGroup=chat&&(chat.type==='group'||chat.type==='channel');
        newMsgs.forEach(m=>{S.messages[S.activeChat].push(m);appendMsg(m,isGroup);});
        S.lastMsgIds[S.activeChat]=newMsgs[newMsgs.length-1].id;
      }
    }catch(_){}
  },3000);
}

function setReply(msg){S.replyTo=msg;$('rpName').textContent=msg.out?(S.user?.firstName||'You'):msg.senderName||'User';$('rpTxt').textContent=msg.text.slice(0,80);$('rpPrev').classList.remove('hidden');$('msgInp').focus();}
function cancelReply(){S.replyTo=null;$('rpPrev').classList.add('hidden');}

function msgCtx(e,msg){
  e.preventDefault();const ctx=$('ctx');
  ctx.innerHTML=`
    <button class="ctx-item" onclick='setReply(${JSON.stringify(msg).replace(/</g,"\\u003c")});closeAll()'>↩️ Reply</button>
    <button class="ctx-item" onclick="navigator.clipboard.writeText(${JSON.stringify(msg.text)});toast('📋 کپی شد');closeAll()">📋 Copy</button>
    <button class="ctx-item danger" onclick="q('.msg-row[data-id=\\'${msg.id}\\']')?.remove();closeAll()">🗑️ Delete</button>`;
  ctx.classList.remove('hidden');
  ctx.style.left=Math.min(e.clientX,window.innerWidth-180)+'px';
  ctx.style.top=Math.min(e.clientY,window.innerHeight-130)+'px';
  $('overlay').style.display='block';
}
function chatCtx(e,chatId){
  e.preventDefault();const ctx=$('ctx');
  const c=S.dialogs.find(x=>x.id===chatId);
  ctx.innerHTML=`
    <button class="ctx-item" onclick="toast('✅ خوانده شد');closeAll()">✅ Mark as Read</button>
    <button class="ctx-item" onclick="togglePin('${chatId}');closeAll()">${c?.pinned?'📌 Unpin':'📌 Pin'}</button>`;
  ctx.classList.remove('hidden');
  ctx.style.left=Math.min(e.clientX,window.innerWidth-180)+'px';
  ctx.style.top=Math.min(e.clientY,window.innerHeight-100)+'px';
  $('overlay').style.display='block';
}
function togglePin(id){const c=S.dialogs.find(x=>x.id===id);if(c){c.pinned=!c.pinned;renderDialogs(S.filter,$('searchIn').value);toast(c.pinned?'📌 پین شد':'آنپین شد');}}
function closeAll(){$('ctx').classList.add('hidden');$('overlay').style.display='none';closeEmoji();}

const EMOJIS=['😀','😂','🥰','😎','😭','😡','🤔','🥳','😇','🤩','😏','😴','👍','👎','👏','🙏','❤️','🔥','✨','💯','🎉','🎁','🌟','⭐','💎','🚀','✈️','🏆','💪','🫶','🤝','👌','😊','😉','🤗'];
let emojiOpen=false;
function closeEmoji(){q('.emoji-panel')?.remove();emojiOpen=false;}
function toggleEmoji(){
  if(emojiOpen){closeEmoji();return;}emojiOpen=true;
  const p=document.createElement('div');p.className='emoji-panel';
  Object.assign(p.style,{position:'absolute',bottom:'65px',left:'10px',background:'var(--bg)',border:'1px solid var(--border)',borderRadius:'14px',padding:'10px',display:'grid',gridTemplateColumns:'repeat(8,1fr)',gap:'2px',boxShadow:'0 10px 40px rgba(0,0,0,.12)',zIndex:'50',maxHeight:'200px',overflowY:'auto'});
  EMOJIS.forEach(em=>{const b=document.createElement('button');b.textContent=em;Object.assign(b.style,{fontSize:'22px',padding:'4px',borderRadius:'8px',border:'none',background:'transparent',cursor:'pointer',lineHeight:'1'});b.onclick=()=>{$('msgInp').value+=em;$('msgInp').focus();closeEmoji();};p.appendChild(b);});
  q('.inp-bar').appendChild(p);
}

function openRP(type){
  $('rp').classList.add('open');
  if(type==='info'){const c=S.dialogs.find(x=>x.id===S.activeChat);if(!c){renderSettings();return;}renderChatInfo(c);}
  else if(type==='backup')renderBackupPanel();
  else if(type==='devices')renderDevicesPanel();
  else renderSettings();
}
function renderChatInfo(chat){
  const col=aColor(chat.name);$('rpTitle').textContent='Info';
  $('rpBody').innerHTML=`<div class="prof-cov" style="background:linear-gradient(135deg,${col},${col}99)"><div class="prof-av">${initials(chat.name)}</div><div class="prof-names"><div class="pn">${esc(chat.name)}</div><div class="pu">${chat.type}</div></div></div>`;
}
const ACCENTS=['#2AABEE','#8E24AA','#E53935','#43A047','#FB8C00','#00897B','#5E35B1'];
function renderSettings(){
  const u=S.user||{};const name=(u.firstName||'')+' '+(u.lastName||'');const col=aColor(name);
  $('rpTitle').textContent='Settings';
  $('rpBody').innerHTML=`
    <div class="prof-cov"><div class="prof-av" style="background:${col}">${initials(name)}</div>
    <div class="prof-names"><div class="pn">${esc(name)}${S.premium?'<span class="prem-badge">⭐</span>':''}</div><div class="pu">@${u.username||''}</div></div></div>
    <div class="isec">
      <div class="irow"><span class="iico">📱</span><div class="iinfo"><div class="ival">+${u.phone||''}</div><div class="ilbl">Phone</div></div></div>
      <div class="irow"><span class="iico">🔑</span><div class="iinfo"><div class="ival">${u.sessionType||'Session String'}</div><div class="ilbl">Login Method</div></div></div>
      <div class="irow" onclick="renameSession()"><span class="iico">🏷️</span><div class="iinfo"><div class="ival">${esc(S.sessionLabel||'بدون نام — برای تنظیم ضربه بزن')}</div><div class="ilbl">Session Label</div></div></div>
    </div>
    <div class="shdr">Zgram Premium</div>
    <div class="isec">
      <div class="tog-wrap"><div class="tog-info"><div class="tog-ttl">فعال‌سازی پرمیوم داخلی ⭐</div><div class="tog-sub">افکت‌ها و امکانات ظاهری محلی — جایگزین Telegram Premium واقعی نیست</div></div>
        <label class="tog"><input type="checkbox" ${S.premium?'checked':''} onchange="togglePremium(this)"><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
      ${S.premium?`<div class="accent-row">${ACCENTS.map(c=>`<div class="accent-sw${S.accent===c?' on':''}" style="background:${c}" onclick="setAccent('${c}')"></div>`).join('')}</div>`
                 :`<div class="prem-lock">🔒 رنگ تم اختصاصی، افکت پیام و برچسب ⭐ با فعال‌سازی پرمیوم</div>`}
    </div>
    <div class="shdr">Appearance</div>
    <div class="isec">
      <div class="tog-wrap"><div class="tog-info"><div class="tog-ttl">Dark Mode</div></div>
        <label class="tog"><input type="checkbox" ${S.dark?'checked':''} onchange="toggleDark(this)"><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
    </div>
    <div class="shdr">Data &amp; Backup</div>
    <div class="isec">
      <button class="mitem" onclick="openRP('backup')"><span class="mic">🗂️</span><div><div class="mit">بکاپ‌گیری از چت‌ها</div></div></button>
      <button class="mitem" onclick="exportContacts()"><span class="mic">👥</span><div><div class="mit">خروجی مخاطبین (HTML)</div></div></button>
      <button class="mitem" onclick="openRP('devices')"><span class="mic">💻</span><div><div class="mit">نشست‌های فعال (Devices)</div></div></button>
    </div>
    <div class="shdr">Account</div>
    <div class="isec">
      <button class="mitem" onclick="cpSess()"><span class="mic">📋</span><div><div class="mit">Copy Session String</div></div></button>
      <button class="mitem danger" onclick="doLogout()"><span class="mic">🚪</span><span class="mit">Log Out</span></button>
    </div>`;
}
function toggleDark(el){S.dark=el.checked;localStorage.setItem('zg_dark',el.checked?'1':'0');el.checked?document.documentElement.setAttribute('data-dark',''):document.documentElement.removeAttribute('data-dark');toast(el.checked?'🌙 تم تاریک':'☀️ تم روشن');}
function togglePremium(el){
  S.premium=el.checked;localStorage.setItem('zg_premium',el.checked?'1':'0');
  el.checked?document.documentElement.setAttribute('data-premium',''):document.documentElement.removeAttribute('data-premium');
  toast(el.checked?'⭐ پرمیوم محلی فعال شد':'پرمیوم غیرفعال شد');
  renderSettings();
}
function setAccent(c){
  S.accent=c;localStorage.setItem('zg_accent',c);
  document.documentElement.style.setProperty('--blue',c);
  renderSettings();
}
(function(){const a=localStorage.getItem('zg_accent');if(a){S.accent=a;document.documentElement.style.setProperty('--blue',a);}})();
function renameSession(){
  const v=prompt('یک نام برای این نشست/سشن انتخاب کن (مثلاً: گوشی شخصی):',S.sessionLabel||'');
  if(v===null)return;
  S.sessionLabel=v.trim();localStorage.setItem('zg_session_label',S.sessionLabel);
  renderSettings();toast('✅ ذخیره شد');
}
function cpSess(){if(S.session)navigator.clipboard.writeText(S.session).then(()=>toast('📋 کپی شد')).catch(()=>toast('خطا'));}
async function doLogout(){
  if(!confirm('خروج؟'))return;
  await api('logout',{});if(S.pollTimer)clearInterval(S.pollTimer);
  S.session=null;S.user=null;S.dialogs=[];S.messages={};
  localStorage.removeItem('tg_session');localStorage.removeItem('tg_user');
  location.reload();
}

/* ══════════════════════════════
   HTML EXPORT / BACKUP
══════════════════════════════ */
function downloadText(filename,content,mime='text/html'){
  const blob=new Blob([content],{type:mime+';charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},1000);
}
function exportPage(title,bodyHtml){
  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{font-family:Tahoma,'Segoe UI',Arial,sans-serif;background:#F4F4F5;color:#111827;margin:0;padding:0}
.hd{background:linear-gradient(135deg,#2a5f8f,#1a8dc8);color:#fff;padding:22px 24px}
.hd h1{margin:0 0 4px;font-size:20px}.hd p{margin:0;opacity:.8;font-size:13px}
.wrap{max-width:860px;margin:0 auto;padding:18px}
.card{background:#fff;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.06);margin-bottom:18px;overflow:hidden}
.card h2{margin:0;padding:14px 18px;font-size:15px;background:#EFEFF4;border-bottom:1px solid #E5E7EB}
table{width:100%;border-collapse:collapse}
td,th{padding:9px 14px;font-size:13px;border-bottom:1px solid #F0F0F0;text-align:right}
th{color:#6B7280;font-weight:600;background:#FAFAFA}
.msgs{padding:10px 14px}
.m{max-width:72%;margin:6px 0;padding:8px 12px;border-radius:12px;font-size:13.5px;line-height:1.6;white-space:pre-wrap;word-break:break-word}
.m.out{background:#EFFDDE;margin-left:auto;border-bottom-left-radius:3px}
.m.in{background:#fff;border:1px solid #eee;margin-right:auto;border-bottom-right-radius:3px}
.m .sn{font-size:11.5px;font-weight:700;color:#1a8dc8;margin-bottom:2px}
.m .mt{font-size:10.5px;color:#9CA3AF;margin-top:3px;text-align:left}
.toc a{display:block;padding:8px 18px;color:#1a8dc8;text-decoration:none;font-size:13.5px;border-bottom:1px solid #F5F5F5}
.toc a:hover{background:#F8FAFC}
.footer{text-align:center;color:#9CA3AF;font-size:11.5px;padding:20px}
</style></head><body>
<div class="hd"><h1>Zgram — ${esc(title)}</h1><p>خروجی تهیه‌شده در ${new Date().toLocaleString('fa-IR')}</p></div>
<div class="wrap">${bodyHtml}</div>
<div class="footer">تهیه‌شده با Zgram · فقط برای استفاده شخصی</div>
</body></html>`;
}

async function exportContacts(){
  toast('⏳ در حال دریافت مخاطبین...');
  const res=await api('contacts',{});
  if(res.error){toast('⚠️ '+res.error);return;}
  const rows=(res.contacts||[]).map(c=>`<tr><td>${esc(((c.firstName||'')+' '+(c.lastName||'')).trim()||'—')}</td>
    <td>${c.username?'@'+esc(c.username):'—'}</td><td>+${esc(c.phone||'—')}</td>
    <td>${c.premium?'⭐':''}${c.bot?'🤖':''}${c.mutual?'🤝':''}</td></tr>`).join('');
  const body=`<div class="card"><h2>👥 مخاطبین (${(res.contacts||[]).length})</h2>
    <table><tr><th>نام</th><th>یوزرنیم</th><th>شماره</th><th></th></tr>${rows||'<tr><td colspan=4>موردی نیست</td></tr>'}</table></div>`;
  downloadText('zgram-contacts.html',exportPage('مخاطبین',body));
  toast('✅ فایل مخاطبین دانلود شد');
}

/* ── DEVICES / ACTIVE SESSIONS ── */
function fmtDT(ts){return ts?new Date(ts*1000).toLocaleString('fa-IR'):'—';}
async function renderDevicesPanel(){
  $('rpTitle').textContent='Active Sessions';
  $('rpBody').innerHTML='<div style="padding:24px;text-align:center;color:var(--text3)">در حال بارگذاری...</div>';
  const res=await api('sessions',{});
  if(res.error){$('rpBody').innerHTML=`<div style="padding:20px;color:var(--red);font-size:13px">${esc(res.error)}</div>`;return;}
  S._sessions=res.sessions||[];
  const rows=S._sessions.map(s=>`
    <div class="dev-row">
      <div class="dev-top"><span class="dev-name">${esc(s.appName||s.deviceModel||'دستگاه ناشناس')} ${s.officialApp?'✅':''}</span>${s.current?'<span class="dev-cur">این دستگاه</span>':''}</div>
      <div class="dev-sub">${esc(s.deviceModel||'')} · ${esc(s.platform||'')} ${esc(s.systemVersion||'')}
      <br>📍 ${esc(s.country||'—')} ${s.ip?'· '+esc(s.ip):''}
      <br>🕒 آخرین فعالیت: ${fmtDT(s.dateActive)} — ایجاد: ${fmtDT(s.dateCreated)}</div>
      ${s.current?'':`<button class="dev-term" onclick="terminateSession('${s.hash}')">🗑️ پایان دادن به این نشست</button>`}
    </div>`).join('');
  $('rpBody').innerHTML=`
    <div class="isec" style="border-bottom:none">
      <button class="mitem" onclick="exportSessions()"><span class="mic">📄</span><div><div class="mit">خروجی HTML از لیست نشست‌ها</div></div></button>
    </div>
    ${rows||'<div style="padding:20px;text-align:center;color:var(--text3)">نشستی یافت نشد</div>'}`;
}
async function terminateSession(hash){
  if(!confirm('این نشست قطع شود؟ دستگاه مربوطه از اکانت خارج می‌شود.'))return;
  const res=await api('sessions/terminate',{hash});
  if(res.error){toast('⚠️ '+res.error);return;}
  toast('✅ نشست قطع شد');renderDevicesPanel();
}
function exportSessions(){
  const rows=(S._sessions||[]).map(s=>`<tr><td>${esc(s.appName||s.deviceModel||'—')}${s.current?' (این دستگاه)':''}</td>
    <td>${esc(s.platform||'')} ${esc(s.systemVersion||'')}</td><td>${esc(s.country||'—')}</td>
    <td>${fmtDT(s.dateActive)}</td><td>${fmtDT(s.dateCreated)}</td></tr>`).join('');
  const body=`<div class="card"><h2>💻 نشست‌های فعال (${(S._sessions||[]).length})</h2>
    <table><tr><th>دستگاه</th><th>پلتفرم</th><th>کشور</th><th>آخرین فعالیت</th><th>ایجاد</th></tr>${rows||'<tr><td colspan=5>موردی نیست</td></tr>'}</table></div>`;
  downloadText('zgram-sessions.html',exportPage('نشست‌های فعال',body));
  toast('✅ فایل دانلود شد');
}

/* ── CHAT BACKUP ── */
const BK={sel:new Set(),tab:'all',q:''};
function renderBackupPanel(){
  $('rpTitle').textContent='بکاپ‌گیری';
  const types=[['all','همه'],['user','خصوصی'],['group','گروه'],['channel','کانال'],['bot','بات']];
  $('rpBody').innerHTML=`
    <div class="bk-tabs">${types.map(([k,l])=>`<button class="bk-tab${BK.tab===k?' on':''}" onclick="bkSetTab('${k}')">${l}</button>`).join('')}</div>
    <div class="bk-toolbar">
      <input type="text" placeholder="جستجوی چت..." value="${esc(BK.q)}" oninput="bkSearch(this.value)"/>
      <button class="bk-link" onclick="bkSelectAll()">انتخاب همه</button>
      <button class="bk-link" onclick="bkClearSel()">هیچ‌کدام</button>
    </div>
    <div class="bk-list" id="bkList"></div>
    <div class="bk-opts">
      <div class="bk-opt-row"><span>حداکثر پیام هر چت</span>
        <select id="bkLimit"><option value="100">۱۰۰</option><option value="300">۳۰۰</option><option value="500" selected>۵۰۰</option><option value="1000">۱۰۰۰</option><option value="999999">کامل (ممکن است طول بکشد)</option></select>
      </div>
      <div class="bk-opt-row"><span>حداکثر حجم هر فایل</span>
        <select id="bkSize"><option value="1">۱ مگابایت</option><option value="3" selected>۳ مگابایت</option><option value="8">۸ مگابایت</option><option value="999">بدون محدودیت</option></select>
      </div>
      <div class="bk-opt-row"><span>یک فایل جدا برای هر چت</span>
        <label class="tog"><input type="checkbox" id="bkSplit"><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
    </div>
    <button class="btn btn-blue bk-go" onclick="runBackup()">⬇️ شروع بکاپ‌گیری (<span id="bkCount">0</span> چت)</button>
    <div class="bk-progress" id="bkProg"></div>`;
  bkRenderList();
}
function bkSetTab(k){BK.tab=k;bkRenderList();}
function bkSearch(v){BK.q=v;bkRenderList();}
function bkSelectAll(){bkVisible().forEach(c=>BK.sel.add(c.id));bkRenderList();}
function bkClearSel(){BK.sel.clear();bkRenderList();}
function bkVisible(){
  let chats=[...S.dialogs];
  if(BK.tab!=='all')chats=chats.filter(c=>c.type===BK.tab);
  if(BK.q)chats=chats.filter(c=>c.name.toLowerCase().includes(BK.q.toLowerCase()));
  return chats;
}
function bkToggle(id){BK.sel.has(id)?BK.sel.delete(id):BK.sel.add(id);bkRenderList();}
function bkRenderList(){
  const chats=bkVisible();
  $('bkList').innerHTML=chats.map(c=>`
    <div class="bk-row" onclick="bkToggle('${c.id}')">
      <input type="checkbox" onclick="event.stopPropagation();bkToggle('${c.id}')" ${BK.sel.has(c.id)?'checked':''}/>
      <div class="bk-av" style="background:${aColor(c.name)}">${initials(c.name)}</div>
      <div class="bk-name">${esc(c.name)}</div>
    </div>`).join('')||'<div style="padding:16px;text-align:center;color:var(--text3)">چتی نیست</div>';
  const cnt=$('bkCount');if(cnt)cnt.textContent=BK.sel.size;
}
async function fetchChatMessagesForBackup(chatId,maxMsgs,maxBytes){
  let all=[],offsetId=0,sizeBytes=0,guard=0;
  while(all.length<maxMsgs&&guard<60){
    guard++;
    const res=await api('messages',{chatId,limit:Math.min(100,maxMsgs-all.length),offsetId});
    if(res.error||!res.messages?.length)break;
    const batch=res.messages; // oldest→newest within this page
    for(const m of batch){
      const sz=(m.text||'').length+40;
      if(sizeBytes+sz>maxBytes)return all;
      sizeBytes+=sz;all.push(m);
    }
    if(batch.length<Math.min(100,maxMsgs-all.length))break;
    offsetId=batch[0].id; // fetch older than the oldest one we just got
  }
  return all.sort((a,b)=>a.date-b.date);
}
async function runBackup(){
  const ids=[...BK.sel];
  if(!ids.length){toast('⚠️ حداقل یک چت انتخاب کن');return;}
  const maxMsgs=parseInt($('bkLimit').value||'500');
  const maxBytes=parseFloat($('bkSize').value||'3')*1024*1024;
  const split=$('bkSplit').checked;
  const prog=$('bkProg');
  let toc='',sections='';
  for(let i=0;i<ids.length;i++){
    const chat=S.dialogs.find(c=>c.id===ids[i]);if(!chat)continue;
    prog.textContent=`در حال دریافت «${chat.name}» (${i+1}/${ids.length})...`;
    const msgs=await fetchChatMessagesForBackup(chat.id,maxMsgs,maxBytes);
    const bubbles=msgs.map(m=>`<div class="m ${m.out?'out':'in'}">${!m.out&&m.senderName?`<div class="sn">${esc(m.senderName)}</div>`:''}${esc(m.text)}<div class="mt">${fmtDT(m.date)}</div></div>`).join('');
    const anchor='c'+chat.id;
    const sec=`<div class="card" id="${anchor}"><h2>${chat.type==='channel'?'📢':chat.type==='group'?'👥':chat.type==='bot'?'🤖':'👤'} ${esc(chat.name)} <span style="font-weight:400;color:#9CA3AF;font-size:12px">(${msgs.length} پیام)</span></h2><div class="msgs">${bubbles||'<p style="padding:14px;color:#9CA3AF">پیامی یافت نشد</p>'}</div></div>`;
    if(split){
      downloadText(`zgram-chat-${(chat.name||'chat').replace(/[^\p{L}\p{N}]+/gu,'_').slice(0,40)}.html`,exportPage(chat.name,sec));
    }else{
      toc+=`<a href="#${anchor}">${esc(chat.name)} — ${msgs.length} پیام</a>`;
      sections+=sec;
    }
  }
  if(!split){
    const full=`<div class="card"><h2>فهرست</h2><div class="toc">${toc}</div></div>${sections}`;
    downloadText('zgram-backup.html',exportPage('بکاپ چت‌ها',full));
  }
  prog.textContent='✅ بکاپ‌گیری تمام شد.';
  toast('✅ فایل(های) بکاپ دانلود شد');
}

function bindEvents(){
  $('sendBtn').addEventListener('click',sendMsg);
  $('msgInp').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMsg();}});
  $('msgInp').addEventListener('input',function(){this.style.height='auto';this.style.height=Math.min(this.scrollHeight,120)+'px';});
  $('backBtn').addEventListener('click',()=>{$('ca').classList.remove('slide-in');$('sb').classList.remove('slide-out');$('chatView').classList.remove('open');$('emptySt').style.display='';S.activeChat=null;renderDialogs(S.filter,$('searchIn').value);});
  $('chatInfoBtn').addEventListener('click',()=>openRP('info'));
  $('settingsNavBtn').addEventListener('click',()=>openRP('settings'));
  $('menuBtn').addEventListener('click',()=>openRP('settings'));
  $('rpClose').addEventListener('click',()=>$('rp').classList.remove('open'));
  $('emojiBtn').addEventListener('click',toggleEmoji);
  $('rpCls').addEventListener('click',cancelReply);
  $('searchIn').addEventListener('input',e=>renderDialogs(S.filter,e.target.value));
  qAll('.pill').forEach(p=>p.addEventListener('click',()=>{qAll('.pill').forEach(x=>x.classList.remove('on'));p.classList.add('on');S.filter=p.dataset.f;renderDialogs(S.filter,$('searchIn').value);}));
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAll();});
  document.addEventListener('click',e=>{if(!q('.emoji-panel')?.contains(e.target)&&e.target.id!=='emojiBtn')closeEmoji();});
}

/* ══════════════════════════════
   LOGIN SCREEN
══════════════════════════════ */
function buildLogin(){
  document.body.innerHTML=`
    <div id="loginWrap">
      <div class="login-card">
        <div class="login-top">
          <div class="login-logo">✈️</div>
          <div class="login-title">Zgram</div>
          <div class="login-sub">کلاینت واقعی تلگرام</div>
        </div>
        <div class="login-body">
          <div class="src-tabs">
            <button class="src-tab active" data-src="paste" onclick="switchSrc(this)">✏️ Paste</button>
            <button class="src-tab" data-src="file"  onclick="switchSrc(this)">📂 File</button>
          </div>

          <!-- PASTE -->
          <div id="src-paste" class="src-panel active">
            <label class="lbl">Session String</label>
            <textarea id="sessIn" class="inp" rows="4"
              placeholder="Pyrogram:  BQA...&#10;Telethon:  1ApW...&#10;GramJS:    1Bk5...&#10;&#10;هر کدام باشد، خودکار تشخیص داده می‌شود"
              oninput="showTypeHint(this.value,'typeHint')"></textarea>
            <div id="typeHint" class="type-hint"></div>
          </div>

          <!-- FILE -->
          <div id="src-file" class="src-panel">
            <label class="lbl">فایل Session</label>
            <div class="file-drop" id="fileDrop" onclick="$('fi').click()">
              <div class="di">📂</div>
              <div>فایل را اینجا بنداز یا کلیک کن</div>
              <div style="font-size:11px;margin-top:4px;opacity:.4">.session · .txt · .env</div>
            </div>
            <input type="file" id="fi" accept=".session,.txt,.env" style="display:none"/>
            <div class="file-loaded hidden" id="fl">
              <span>✅</span>
              <span class="fn" id="fn"></span>
              <button onclick="clearF()" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:16px">✕</button>
            </div>
            <div id="fileHint" class="type-hint"></div>
          </div>

          <button class="btn btn-blue" id="loginBtn" onclick="doLogin()">🔐 ورود به تلگرام</button>

          <div class="warn-box">⚠️ هرگز Session String خود را با کسی به اشتراک نگذارید.</div>

          <div id="ldr" class="ldr hidden"><div class="spin"></div><span id="ldrTxt">در حال اتصال...</span></div>
          <div id="errBox" class="err-box hidden"></div>
        </div>
      </div>
    </div>
    <div class="toast"></div>
    <style>
      .type-hint{font-size:12px;min-height:18px;margin-top:5px;transition:color .2s}
      .file-info-box{font-size:12px;color:rgba(255,255,255,.5);margin-bottom:8px;line-height:1.6;padding:8px 10px;background:rgba(255,255,255,.04);border-radius:8px}
    </style>`;

  const drop=$('fileDrop'),fi=$('fi');
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over')});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');handleF(e.dataTransfer.files[0])});
  fi.addEventListener('change',e=>handleF(e.target.files[0]));
}

function showTypeHint(val,hintId){
  const h=$(hintId);if(!h)return;
  const t=detectLocal(val);
  if(!val.trim()){h.textContent='';return;}
  const ok=t!=='Unknown';
  h.style.color=ok?'rgba(42,171,238,.9)':'rgba(245,158,11,.8)';
  h.textContent=ok?`✅ فرمت: ${t} — شناخته شد`:`⚠️ فرمت ناشناخته — بررسی کن`;
}

function switchSrc(btn){
  qAll('.src-tab').forEach(b=>b.classList.remove('active'));btn.classList.add('active');
  qAll('.src-panel').forEach(p=>p.classList.remove('active'));
  $('src-'+btn.dataset.src).classList.add('active');
}

// ── FILE HANDLER ──────────────────────────────
function handleF(file){
  if(!file)return;
  const reader=new FileReader();
  reader.onload=async e=>{
    const isSQLite=file.name.endsWith('.session');
    const h=$('fileHint');

    if(isSQLite){
      // فایل SQLite رو به سرور بفرست تا session string استخراج بشه
      h.style.color='rgba(255,255,255,.5)';
      h.textContent='⏳ در حال خواندن فایل SQLite...';

      const base64=btoa(String.fromCharCode(...new Uint8Array(e.target.result)));
      try{
        const res=await fetch(API_BASE+'/api/read-session-file',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({fileBase64:base64})
        }).then(r=>r.json());

        if(res.error){
          h.style.color='rgba(239,68,68,.8)';
          h.textContent='❌ خطا: '+res.error;
          return;
        }
        $('fileDrop').dataset.sess=res.sessionString;
        $('fn').textContent=file.name+' ('+res.type+')';
        $('fl').classList.remove('hidden');
        $('fileDrop').style.display='none';
        h.style.color='rgba(42,171,238,.9)';
        h.textContent=`✅ فایل SQLite خوانده شد — فرمت: ${res.type}`;

      }catch(err){
        h.style.color='rgba(239,68,68,.8)';
        h.textContent='❌ خطا در ارتباط با سرور';
      }
    } else {
      // فایل txt یا env — متن ساده
      const content=(typeof e.target.result==='string'?e.target.result:new TextDecoder().decode(e.target.result)).trim();
      const m=content.match(/(?:SESSION|STRING|SESSION_STRING)[^\n=]*=\s*["']?([A-Za-z0-9+\/=_\-]{20,})["']?/i);
      const sess=m?m[1]:content.replace(/\s+/g,'');
      $('fileDrop').dataset.sess=sess;
      $('fn').textContent=file.name;
      $('fl').classList.remove('hidden');
      $('fileDrop').style.display='none';
      showTypeHint(sess,'fileHint');
    }
  };
  // SQLite باید arrayBuffer بخونه، txt باید text
  if(file.name.endsWith('.session'))reader.readAsArrayBuffer(file);
  else reader.readAsText(file);
}

function clearF(){
  $('fileDrop').dataset.sess='';$('fl').classList.add('hidden');
  $('fileDrop').style.display='';$('fi').value='';
  const h=$('fileHint');if(h)h.textContent='';
}

// ── LOGIN ─────────────────────────────────────
async function doLogin(){
  const tab=q('.src-tab.active')?.dataset.src;
  let sess=tab==='paste'?($('sessIn')?.value||'').trim():($('fileDrop')?.dataset.sess||'').trim();
  if(!sess){showErr('لطفاً Session String را وارد یا فایل بارگذاری کنید.');return;}
  if(sess.length<20){showErr('Session String خیلی کوتاه است.');return;}

  clearErr();
  const localType=detectLocal(sess);
  showLdr(`در حال اتصال (${localType})...`);
  $('loginBtn').disabled=true;

  try{
    const res=await fetch(API_BASE+'/api/login',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({sessionString:sess})
    }).then(r=>r.json());

    if(res.error){
      hideLdr();$('loginBtn').disabled=false;
      let msg='❌ '+res.error;
      if(res.hint)msg+='\n\n💡 '+res.hint;
      showErr(msg);return;
    }

    S.session=sess;S.user={...res.user,sessionType:res.sessionType};
    localStorage.setItem('tg_session',sess);
    localStorage.setItem('tg_user',JSON.stringify(S.user));
    hideLdr();initApp();

  }catch(err){
    hideLdr();$('loginBtn').disabled=false;
    showErr('❌ خطای شبکه: '+err.message);
  }
}

function showLdr(t){$('ldrTxt').textContent=t;$('ldr').classList.remove('hidden');}
function hideLdr(){$('ldr').classList.add('hidden');}
function showErr(m){const e=$('errBox');e.style.whiteSpace='pre-line';e.textContent=m;e.classList.remove('hidden');}
function clearErr(){$('errBox').classList.add('hidden');}

/* ══════════════════════════════
   ENTRY
══════════════════════════════ */
(async function(){
  const sess=localStorage.getItem('tg_session');
  const user=localStorage.getItem('tg_user');
  if(sess&&user){
    S.session=sess;S.user=JSON.parse(user);
    document.body.innerHTML=`<div class="loading-screen"><div class="ls-logo">✈️</div><div class="ls-title">Zgram</div><div class="spin2"></div><div class="ls-sub">در حال بارگذاری...</div></div>`;
    try{
      const v=await fetch(API_BASE+'/api/me',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionString:sess})}).then(r=>r.json());
      if(v.error){localStorage.removeItem('tg_session');localStorage.removeItem('tg_user');buildLogin();}
      else{S.user={...v.user,sessionType:S.user.sessionType};initApp();}
    }catch(_){localStorage.removeItem('tg_session');localStorage.removeItem('tg_user');buildLogin();}
  }else{buildLogin();}
})();

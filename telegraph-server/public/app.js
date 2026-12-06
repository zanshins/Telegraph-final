/* ══════════════════════════════════════════════════════════
   ZGRAM v3.0 — Full Telegram-style Client
   t.me/zanshin_channel
══════════════════════════════════════════════════════════ */
'use strict';

const API_BASE = window.location.origin;

/* ── STATE ─────────────────────────────────────────────── */
const S = {
  session: null, user: null, dialogs: [], messages: {},
  activeChat: null, activeChatObj: null,
  replyTo: null, filter: 'all', search: '',
  dark: false, premium: true,
  themeColor: '#2AABEE',
  bubbleColor: '#EFFDDE',
  replyColor: '#2AABEE',
  wallpaper: 'default',
  fontSize: 'medium',
  pollTimer: null, lastMsgIds: {},
  sessions: [],        // active sessions
  contacts: [],        // contacts list
  notifications: true,
  soundEnabled: true,
  sessionLabel: '',
};

/* ── PREFS ─────────────────────────────────────────────── */
function loadPrefs() {
  S.dark         = localStorage.getItem('zg_dark') === '1';
  S.premium      = localStorage.getItem('zg_premium') !== '0'; // default on
  S.themeColor   = localStorage.getItem('zg_color')     || '#2AABEE';
  S.bubbleColor  = localStorage.getItem('zg_bubble_color') || '#EFFDDE';
  S.replyColor   = localStorage.getItem('zg_reply_color') || S.themeColor;
  S.wallpaper    = localStorage.getItem('zg_wallpaper') || 'default';
  S.fontSize     = localStorage.getItem('zg_fontsize')  || 'medium';
  S.notifications= localStorage.getItem('zg_notif')    !== '0';
  S.soundEnabled = localStorage.getItem('zg_sound')    !== '0';
  S.sessionLabel = localStorage.getItem('zg_session_label') || '';

  if (S.dark)    document.documentElement.setAttribute('data-dark', '');
  if (S.premium) document.documentElement.setAttribute('data-premium', '');
  applyThemeColor(S.themeColor);
  document.documentElement.style.setProperty('--bg-bubble-out', S.bubbleColor);
  document.documentElement.style.setProperty('--reply-accent', S.replyColor);
  applyFontSize(S.fontSize);
  applyWallpaper(S.wallpaper);
}

function savePrefs() {
  localStorage.setItem('zg_dark',    S.dark    ? '1' : '0');
  localStorage.setItem('zg_premium', S.premium ? '1' : '0');
  localStorage.setItem('zg_color',      S.themeColor);
  localStorage.setItem('zg_bubble_color', S.bubbleColor);
  localStorage.setItem('zg_reply_color', S.replyColor);
  localStorage.setItem('zg_wallpaper',  S.wallpaper);
  localStorage.setItem('zg_fontsize',   S.fontSize);
  localStorage.setItem('zg_notif',  S.notifications ? '1' : '0');
  localStorage.setItem('zg_sound',  S.soundEnabled  ? '1' : '0');
}

function applyThemeColor(hex) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  const dark = `rgba(${Math.max(0,r-30)},${Math.max(0,g-30)},${Math.max(0,b-30)},1)`;
  document.documentElement.style.setProperty('--blue', hex);
  document.documentElement.style.setProperty('--blue-dark', dark);
  document.documentElement.style.setProperty('--blue-light', `rgba(${r},${g},${b},.12)`);
  document.documentElement.style.setProperty('--reply-accent', S.replyColor || hex);
}

function applyFontSize(size) {
  const sizes = { small: '13px', medium: '14px', large: '16px', xlarge: '18px' };
  document.body.style.fontSize = sizes[size] || '14px';
}

function applyWallpaper(wp) {
  const bg = document.getElementById('caBg');
  if (!bg) return;
  if (wp === 'default' || !wp) {
    bg.style.backgroundImage = '';
    bg.style.backgroundColor = '';
  } else if (wp.startsWith('#')) {
    bg.style.backgroundImage = 'none';
    bg.style.backgroundColor = wp;
  } else if (wp.startsWith('data:') || wp.startsWith('http')) {
    bg.style.backgroundImage = `url(${wp})`;
    bg.style.backgroundSize = 'cover';
    bg.style.backgroundPosition = 'center';
  }
}

loadPrefs();

/* ── APP HEIGHT (mobile keyboard fix) ─────────────────── */
function setAppHeight() {
  const h = (window.visualViewport ? window.visualViewport.height : window.innerHeight);
  document.documentElement.style.setProperty('--app-height', h + 'px');
}
setAppHeight();
window.addEventListener('resize', setAppHeight);
window.addEventListener('orientationchange', () => setTimeout(setAppHeight, 150));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', setAppHeight);
  window.visualViewport.addEventListener('scroll',  setAppHeight);
}

/* ── HELPERS ───────────────────────────────────────────── */
const $ = id => document.getElementById(id);
const q  = s  => document.querySelector(s);
const qA = s  => document.querySelectorAll(s);

const COLORS = [
  '#E53935','#D81B60','#8E24AA','#5E35B1','#3949AB',
  '#1E88E5','#039BE5','#00ACC1','#00897B','#43A047',
  '#7CB342','#C0CA33','#FB8C00','#F4511E','#6D4C41','#546E7A',
];

function aColor(n='') {
  let h = 0;
  for (const c of String(n)) h = (h*31 + c.charCodeAt(0)) & 0xffff;
  return COLORS[h % COLORS.length];
}
function initials(n='') {
  return String(n).trim().split(/\s+/).map(w=>w[0]).join('').toUpperCase().slice(0,2) || '?';
}
function fmtTime(ts) {
  return new Date(ts*1000).toLocaleTimeString('en', {hour:'2-digit', minute:'2-digit', hour12:false});
}
function fmtDate(ts) {
  if (!ts) return '';
  const now = new Date(), d = new Date(ts*1000), diff = now - d;
  if (diff < 60000)   return 'just now';
  if (diff < 3600000) return Math.floor(diff/60000) + 'm';
  if (diff < 86400000) return fmtTime(ts);
  if (diff < 604800000) return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()];
  return d.toLocaleDateString('en', {day:'numeric', month:'short'});
}
function fmtFullDate(ts) {
  return new Date(ts*1000).toLocaleDateString('en', {
    weekday:'long', year:'numeric', month:'long', day:'numeric'
  });
}
function esc(s) {
  return String(s||'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/\n/g,'<br>');
}
function linkify(text) {
  return esc(text).replace(
    /(https?:\/\/[^\s<>"]+)/g,
    '<a href="$1" target="_blank" rel="noopener" style="color:var(--text-link);text-decoration:none">$1</a>'
  );
}

/* ── TOAST ─────────────────────────────────────────────── */
function toast(msg, dur=2800) {
  let t = q('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), dur);
}

/* ── API ───────────────────────────────────────────────── */
async function api(endpoint, body={}) {
  try {
    const r = await fetch(API_BASE + '/api/' + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionString: S.session, ...body }),
    });
    return await r.json();
  } catch(e) { return { error: 'Network error: ' + e.message }; }
}

/* ── SESSION DETECT ────────────────────────────────────── */
function detectLocal(s) {
  s = (s||'').trim();
  if (!s) return null;
  if (s.startsWith('1BvE')) return 'MTCute';
  if (s.startsWith('1')) {
    const p = s.slice(1);
    return (p.includes('+') || p.includes('/')) ? 'GramJS' : 'Telethon';
  }
  try {
    const bytes = atob(s.replace(/-/g,'+').replace(/_/g,'/')).length;
    if (bytes === 271) return 'Pyrogram';
  } catch(_) {}
  return 'Unknown';
}

/* ════════════════════════════════════════════════════════
   BUILD APP SHELL
════════════════════════════════════════════════════════ */
function buildApp() {
  document.body.innerHTML = `
<div class="loading-screen" id="loadingScreen">
  <div class="ls-logo">⚡</div>
  <div class="ls-title">Zgram</div>
  <div class="spin2"></div>
  <div class="ls-sub" id="loadTxt">Connecting to Telegram…</div>
</div>

<div id="appWrap" class="hidden">

  <!-- ── SIDEBAR ── -->
  <aside class="sb" id="sb">
    <div class="sb-hdr">
      <button class="ib sb-menu-btn" id="menuBtn" title="Menu">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>
      </button>
      <div class="sb-search">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 14h-.79l-.28-.27A6.5 6.5 0 1 0 14 15.5l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
        <input type="text" id="searchInput" placeholder="Search" autocomplete="off"/>
        <button class="sb-search-clear hidden" id="searchClear">✕</button>
      </div>
    </div>

    <div class="sb-filters" id="filtersBar">
      <button class="pill on" data-f="all">All</button>
      <button class="pill" data-f="unread">Unread</button>
      <button class="pill" data-f="user">Personal</button>
      <button class="pill" data-f="group">Groups</button>
      <button class="pill" data-f="channel">Channels</button>
      <button class="pill" data-f="bot">Bots</button>
    </div>

    <div class="chat-list" id="chatList">
      <div class="msg-loading"><div class="spin2"></div> Loading chats…</div>
    </div>

    <nav class="sb-nav" aria-label="Main navigation">
      <button class="sb-nav-btn on" data-nav="chats" id="navChats" aria-label="Chats">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg><span>Chats</span>
      </button>
      <button class="sb-nav-btn" data-nav="contacts" id="navContacts" aria-label="Contacts">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg><span>Contacts</span>
      </button>
      <button class="sb-nav-btn" data-nav="settings" id="navSettings" aria-label="Settings">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59.24 1.13.56 1.62.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg><span>Settings</span>
      </button>
      <button class="sb-nav-btn" data-nav="profile" id="navProfile" aria-label="Profile">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v3h20v-3c0-3.33-6.67-5-10-5z"/></svg><span>Profile</span>
      </button>
    </nav>
  </aside>

  <!-- ── CHAT AREA ── -->
  <main class="ca" id="ca">
    <div class="ca-bg" id="caBg"></div>

    <!-- Empty state -->
    <div class="empty-state" id="emptyState">
      <div class="empty-state-icon">⚡</div>
      <h3>Zgram</h3>
      <p>Select a chat to start messaging<br><small style="color:var(--text3)">t.me/zanshin_channel</small></p>
    </div>

    <!-- Active chat -->
    <div class="chat-view" id="chatView">

      <!-- Chat header -->
      <div class="chat-hdr">
        <button class="ib back-btn-mob" id="backBtn">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>
        </button>
        <div class="chat-hdr-av" id="chatHdrAv"></div>
        <div class="chat-hdr-info" id="chatHdrInfo">
          <div class="chat-hdr-name" id="chatHdrName">…</div>
          <div class="chat-hdr-sub"  id="chatHdrSub">…</div>
        </div>
        <div class="hdr-actions">
          <button class="ib" id="searchChatBtn" title="Search in chat">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 14h-.79l-.28-.27A6.5 6.5 0 1 0 14 15.5l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
          </button>
          <button class="ib" id="callBtn" title="Voice call">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.5 0 1 .4 1 1V20c0 .5-.4 1-1 1-9.4 0-17-7.6-17-17 0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/></svg>
          </button>
          <button class="ib" id="videoBtn" title="Video call">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/></svg>
          </button>
          <button class="ib" id="chatInfoBtn" title="Chat info">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
          </button>
          <button class="ib" id="chatMoreBtn" title="More">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>
          </button>
        </div>
      </div>

      <!-- Messages -->
      <div class="msgs" id="msgs"></div>

      <!-- Reply preview -->
      <div class="reply-preview hidden" id="replyPreview">
        <div class="reply-preview-bar" id="replyBar" style="background:var(--blue)"></div>
        <div class="reply-preview-info">
          <div class="reply-preview-name" id="replyName"></div>
          <div class="reply-preview-text" id="replyText"></div>
        </div>
        <button class="reply-preview-close" id="replyClose">✕</button>
      </div>

      <!-- Input bar -->
      <div class="input-bar">
        <button class="ib" id="emojiBtn" title="Emoji">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-3l5.5 3-5.5 3v-3zM9.5 11c-.83 0-1.5-.67-1.5-1.5S8.67 8 9.5 8s1.5.67 1.5 1.5S10.33 11 9.5 11zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 8 14.5 8s1.5.67 1.5 1.5S15.33 11 14.5 11zm-2.5 5c-1.65 0-3.08-.83-3.93-2.1l1.46-.88c.49.74 1.33 1.23 2.27 1.23.94 0 1.78-.49 2.27-1.23l1.46.88C15.08 15.17 13.65 16 12 16z"/></svg>
        </button>
        <button class="ib" id="attachBtn" title="Attach">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/></svg>
        </button>
        <div style="flex:1;position:relative">
          <textarea id="msgInput" class="msg-input" rows="1" placeholder="Message…"></textarea>
        </div>
        <button class="ib" id="voiceBtn" title="Voice message" style="color:var(--text2)">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5zm6 6c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/></svg>
        </button>
        <button class="send-btn" id="sendBtn" title="Send">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
        </button>
      </div>

    </div><!-- /chat-view -->
  </main>

  <!-- ── RIGHT PANEL ── -->
  <div class="rp" id="rp">
    <div class="rp-hdr">
      <button class="ib" id="rpClose">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>
      </button>
      <h3 id="rpTitle">Info</h3>
      <button class="ib" id="rpEdit" style="display:none" title="Edit">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
      </button>
    </div>
    <div class="rp-body" id="rpBody"></div>
  </div>

</div><!-- /appWrap -->

<!-- ── LEFT DRAWER (Menu) ── -->
<div class="overlay" id="drawerOverlay"></div>
<div class="sheet" id="drawer" style="left:0;right:auto;bottom:0;top:0;width:280px;border-radius:0 16px 16px 0;max-height:100%;animation:none;transform:translateX(-100%);transition:transform .3s cubic-bezier(.4,0,.2,1)">
  <div style="padding:0">
    <!-- Drawer profile -->
    <div style="background:var(--blue);padding:20px 16px 16px;color:#fff">
      <div style="width:60px;height:60px;border-radius:50%;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700;margin-bottom:10px" id="drawerAv">?</div>
      <div style="font-size:16px;font-weight:700" id="drawerName">Loading…</div>
      <div style="font-size:13px;opacity:.8;margin-top:2px" id="drawerUser"></div>
    </div>
    <div class="sheet-body">
      <button class="menu-item" onclick="openRp('settings');closeDrawer()">
        <span class="mi-icon">⚙️</span><div class="mi-body"><div class="mi-title">Settings</div></div>
      </button>
      <button class="menu-item" onclick="openRp('sessions');closeDrawer()">
        <span class="mi-icon">📱</span><div class="mi-body"><div class="mi-title">Active Sessions</div></div>
      </button>
      <button class="menu-item" onclick="openRp('contacts');closeDrawer()">
        <span class="mi-icon">👥</span><div class="mi-body"><div class="mi-title">Contacts</div></div>
      </button>
      <button class="menu-item" onclick="openRp('premium');closeDrawer()">
        <span class="mi-icon">⭐</span><div class="mi-body"><div class="mi-title">Zgram Premium</div><div class="mi-sub">Exclusive features</div></div>
      </button>
      <button class="menu-item" onclick="openRp('backup');closeDrawer()">
        <span class="mi-icon">💾</span><div class="mi-body"><div class="mi-title">Backup & Export</div></div>
      </button>
      <div class="divider-thick"></div>
      <button class="menu-item" onclick="openRp('appearance');closeDrawer()">
        <span class="mi-icon">🎨</span><div class="mi-body"><div class="mi-title">Appearance</div></div>
      </button>
      <button class="menu-item" onclick="openRp('notifications');closeDrawer()">
        <span class="mi-icon">🔔</span><div class="mi-body"><div class="mi-title">Notifications</div></div>
      </button>
      <div class="divider-thick"></div>
      <button class="menu-item danger" onclick="doLogout()">
        <span class="mi-icon">🚪</span><div class="mi-body"><div class="mi-title">Log Out</div></div>
      </button>
    </div>
  </div>
</div>

<!-- ── CTX MENU ── -->
<div class="ctx-menu hidden" id="ctxMenu"></div>
<div class="overlay" id="ctxOverlay"></div>

<!-- ── MODALS ── -->
<div class="overlay" id="modalOverlay"></div>
<div class="modal" id="modal">
  <div class="modal-card">
    <div class="modal-hdr">
      <div class="modal-title" id="modalTitle">Dialog</div>
      <button class="ib" onclick="closeModal()">✕</button>
    </div>
    <div class="modal-body" id="modalBody"></div>
    <div class="modal-footer" id="modalFooter"></div>
  </div>
</div>

<!-- Emoji panel -->
<div class="emoji-panel hidden" id="emojiPanel"></div>

<!-- Attach menu -->
<div class="attach-menu hidden" id="attachMenu"></div>

<!-- Toast -->
<div class="toast" id="toast"></div>
`;

  applyWallpaper(S.wallpaper);
  bindEvents();
}

/* ════════════════════════════════════════════════════════
   INIT APP (after login)
════════════════════════════════════════════════════════ */
async function initApp() {
  buildApp();
  $('loadTxt').textContent = 'Loading your chats…';

  const res = await api('dialogs', { limit: 50 });
  if (res.error) {
    toast('⚠️ ' + res.error);
    $('chatList').innerHTML = `<div style="padding:20px;text-align:center;color:var(--red);font-size:13px;line-height:1.6">❌ ${esc(res.error)}</div>`;
  } else {
    S.dialogs = res.dialogs || [];
    renderDialogs();
  }

  // Update drawer profile
  if (S.user) {
    const name = [S.user.firstName, S.user.lastName].filter(Boolean).join(' ');
    $('drawerAv').textContent = initials(name);
    $('drawerAv').style.background = aColor(name);
    $('drawerName').textContent = name || 'Unknown';
    $('drawerUser').textContent = S.user.username ? '@' + S.user.username : S.user.phone || '';
  }

  $('loadingScreen').style.display = 'none';
  $('appWrap').classList.remove('hidden');
  startPolling();
}

/* ════════════════════════════════════════════════════════
   CHAT LIST RENDERING
════════════════════════════════════════════════════════ */
function renderDialogs(filter=S.filter, search=S.search) {
  const list = $('chatList');
  let chats = [...S.dialogs];

  if (search) chats = chats.filter(c => c.name.toLowerCase().includes(search.toLowerCase()));
  if (filter === 'unread')  chats = chats.filter(c => c.unreadCount > 0);
  if (['user','group','channel','bot'].includes(filter)) chats = chats.filter(c => c.type === filter);

  chats.sort((a,b) => (b.pinned - a.pinned) || (b.date - a.date));

  if (!chats.length) {
    list.innerHTML = `<div style="padding:32px;text-align:center;color:var(--text3);font-size:14px">
      ${search ? '🔍 No results for "'+esc(search)+'"' : 'No chats yet'}</div>`;
    return;
  }

  list.innerHTML = chats.map(ch => {
    const col = aColor(ch.name);
    const av  = initials(ch.name);
    const typeIco = ch.type==='channel' ? '📢' : ch.type==='group' ? '👥' : ch.type==='bot' ? '🤖' : '';
    const badge   = ch.unreadCount
      ? `<span class="badge${ch.muted?' muted':''}">${ch.unreadCount > 99 ? '99+' : ch.unreadCount}</span>` : '';
    const pin  = ch.pinned  ? '<span class="ci-pin">📌</span>' : '';
    const mute = ch.muted   ? '<span class="ci-mute">🔕</span>' : '';
    const tick = ch.lastOut ? '<span class="ci-tick read">✓✓</span>' : '';
    const isActive = S.activeChat === ch.id;
    const timeClass = ch.unreadCount ? 'ci-time unread' : 'ci-time';

    return `<div class="ci${isActive?' active':''}" data-id="${ch.id}"
      onclick="openChat('${ch.id}')"
      oncontextmenu="chatCtxMenu(event,'${ch.id}')">
      <div class="ci-av" style="background:${col}">${av}${ch.online?'<div class="online-dot"></div>':''}</div>
      <div class="ci-body">
        <div class="ci-top">
          <span class="ci-name">${typeIco ? typeIco+' ' : ''}${esc(ch.name)}</span>
          <span class="${timeClass}">${tick}${fmtDate(ch.date)}</span>
        </div>
        <div class="ci-bot">
          <span class="ci-preview">${esc(ch.message||'')}</span>
          <div class="ci-badges">${mute}${pin}${badge}</div>
        </div>
      </div>
    </div>`;
  }).join('');
}

/* ════════════════════════════════════════════════════════
   OPEN CHAT
════════════════════════════════════════════════════════ */
async function openChat(chatId) {
  S.activeChat = chatId;
  const chat = S.dialogs.find(c => c.id === chatId);
  if (!chat) return;
  S.activeChatObj = chat;

  // Clear unread
  chat.unreadCount = 0;
  renderDialogs();

  // Update header
  const col = aColor(chat.name);
  const av  = $('chatHdrAv');
  av.style.background = col;
  av.textContent = initials(chat.name);
  av.style.fontSize = '15px';
  av.style.fontWeight = '700';
  av.style.color = '#fff';

  $('chatHdrName').textContent = chat.name;
  $('chatHdrSub').textContent =
    chat.type === 'channel' ? 'channel' :
    chat.type === 'group'   ? 'group chat' :
    chat.type === 'bot'     ? 'bot' : 'last seen recently';

  // Show chat
  $('emptyState').style.display = 'none';
  $('chatView').classList.add('open');
  $('ca').classList.add('slide-in');
  $('sb').classList.add('slide-out');

  // Load messages
  $('msgs').innerHTML = '<div class="msg-loading"><div class="spin2"></div> Loading messages…</div>';

  const res = await api('messages', { chatId, limit: 50 });
  if (res.error) {
    $('msgs').innerHTML = `<div class="msg-loading" style="color:var(--red)">❌ ${esc(res.error)}</div>`;
    return;
  }

  S.messages[chatId] = res.messages || [];
  if (res.messages?.length) S.lastMsgIds[chatId] = res.messages[res.messages.length-1].id;
  renderMessages(chatId);
  $('msgInput').focus();
}

/* ════════════════════════════════════════════════════════
   RENDER MESSAGES
════════════════════════════════════════════════════════ */
function renderMessages(chatId) {
  const area = $('msgs');
  const msgs = S.messages[chatId] || [];
  if (!msgs.length) {
    area.innerHTML = '<div class="msg-loading" style="color:var(--text3)">No messages yet</div>';
    return;
  }

  const chat = S.dialogs.find(c => c.id === chatId);
  const isGroup = chat && (chat.type === 'group' || chat.type === 'channel');

  area.innerHTML = '';

  let lastDate = null;
  let lastSender = null;
  let lastOut = null;

  msgs.forEach((msg, idx) => {
    const msgDate = new Date(msg.date * 1000).toDateString();

    // Date separator
    if (msgDate !== lastDate) {
      lastDate = msgDate;
      const sep = document.createElement('div');
      sep.className = 'date-sep';
      sep.innerHTML = `<div class="date-sep-inner">${fmtFullDate(msg.date)}</div>`;
      area.appendChild(sep);
      lastSender = null;
      lastOut = null;
    }

    // Consecutive check
    const isConsec = msg.out === lastOut && msg.senderName === lastSender;
    lastOut = msg.out;
    lastSender = msg.senderName;

    appendMsgEl(msg, isGroup, isConsec, false);
  });

  area.scrollTop = area.scrollHeight;
}

function appendMsgEl(msg, isGroup, isConsec=false, scroll=true) {
  const area = $('msgs');
  const row  = document.createElement('div');
  row.className = `msg-row ${msg.out ? 'out' : 'in'}${isConsec ? ' consec' : ' first-'+(msg.out?'out':'in')}`;
  row.dataset.id = msg.id;

  // Avatar (groups, incoming)
  let avHtml = '';
  if (!msg.out && isGroup) {
    if (!isConsec && msg.senderName) {
      const c = aColor(msg.senderName);
      avHtml = `<div class="msg-av" style="background:${c}">${initials(msg.senderName)}</div>`;
    } else {
      avHtml = '<div class="msg-av invisible"></div>';
    }
  }

  // Sender name
  let senderHtml = '';
  if (!msg.out && isGroup && !isConsec && msg.senderName) {
    const c = aColor(msg.senderName);
    senderHtml = `<div class="bubble-sender" style="color:${c}">${esc(msg.senderName)}</div>`;
  }

  // Reply
  let replyHtml = '';
  if (msg.replyToMsgId) {
    const orig = (S.messages[S.activeChat] || []).find(m => m.id === msg.replyToMsgId);
    if (orig) {
      const rColor = msg.out ? 'rgba(0,100,0,.7)' : 'var(--blue)';
      replyHtml = `<div class="bubble-reply" style="border-color:${rColor}" onclick="scrollToMsg(${orig.id})">
        <div class="bubble-reply-name" style="color:${rColor}">${orig.out ? (S.user?.firstName||'You') : esc(orig.senderName||'')}</div>
        <div class="bubble-reply-text">${esc(orig.text?.slice(0,80) || '[media]')}</div>
      </div>`;
    }
  }

  const tick = msg.out ? `<span class="msg-tick${msg.read?' read':''}">✓✓</span>` : '';

  row.innerHTML = `${avHtml}
    <div class="bubble">
      <div class="bubble-inner">
        ${senderHtml}${replyHtml}
        <div class="bubble-text">${linkify(msg.text || '')}</div>
        <div class="bubble-meta">
          <span class="bubble-time">${fmtTime(msg.date)}</span>
          ${tick}
        </div>
      </div>
    </div>`;

  row.addEventListener('contextmenu', e => msgCtxMenu(e, msg));
  area.appendChild(row);
  if (scroll) area.scrollTop = area.scrollHeight;
}

function scrollToMsg(id) {
  const el = q(`.msg-row[data-id="${id}"]`);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ════════════════════════════════════════════════════════
   SEND MESSAGE
════════════════════════════════════════════════════════ */
async function sendMsg() {
  const inp  = $('msgInput');
  const text = inp.value.trim();
  if (!text || !S.activeChat) return;

  inp.value = ''; inp.style.height = 'auto';
  cancelReply();

  // Optimistic
  const tmp = {
    id: Date.now(), text, date: Math.floor(Date.now()/1000),
    out: true, read: false, replyToMsgId: S.replyTo?.id || null,
  };
  if (!S.messages[S.activeChat]) S.messages[S.activeChat] = [];
  S.messages[S.activeChat].push(tmp);

  const chat = S.activeChatObj;
  const isGroup = chat && (chat.type==='group'||chat.type==='channel');
  appendMsgEl(tmp, isGroup);

  // Update sidebar
  if (chat) { chat.message = text; chat.date = tmp.date; chat.lastOut = true; }
  renderDialogs();

  const res = await api('send', { chatId: S.activeChat, text, replyToId: S.replyTo?.id||null });
  if (res.error) toast('⚠️ ' + res.error);
}

/* ── Polling ───────────────────────────────────────────── */
function startPolling() {
  if (S.pollTimer) clearInterval(S.pollTimer);
  S.pollTimer = setInterval(async () => {
    if (!S.activeChat) return;
    try {
      const res = await api('messages', { chatId: S.activeChat, limit: 5 });
      if (res.error || !res.messages?.length) return;
      const lastId = S.lastMsgIds[S.activeChat] || 0;
      const newMsgs = res.messages.filter(m => m.id > lastId);
      if (!newMsgs.length) return;
      const chat = S.activeChatObj;
      const isGroup = chat && (chat.type==='group'||chat.type==='channel');
      newMsgs.forEach(m => {
        S.messages[S.activeChat].push(m);
        appendMsgEl(m, isGroup);
      });
      S.lastMsgIds[S.activeChat] = newMsgs[newMsgs.length-1].id;
    } catch(_) {}
  }, 3000);
}

/* ── Reply ─────────────────────────────────────────────── */
function setReply(msg) {
  S.replyTo = msg;
  const name = msg.out ? (S.user?.firstName||'You') : (msg.senderName||'User');
  const c = aColor(name);
  $('replyBar').style.background = c;
  $('replyName').style.color = c;
  $('replyName').textContent = name;
  $('replyText').textContent = msg.text?.slice(0,80) || '[media]';
  $('replyPreview').classList.remove('hidden');
  $('msgInput').focus();
}
function cancelReply() {
  S.replyTo = null;
  $('replyPreview').classList.add('hidden');
}

/* ════════════════════════════════════════════════════════
   CONTEXT MENUS
════════════════════════════════════════════════════════ */
function msgCtxMenu(e, msg) {
  e.preventDefault();
  const ctx = $('ctxMenu');
  ctx.innerHTML = `
    <button class="ctx-item" onclick="setReply(${JSON.stringify(msg).replace(/</g,'\\u003c')});hideCtx()"><span class="ci-ic">↩️</span>Reply</button>
    <button class="ctx-item" onclick="copyText('${encodeURIComponent(msg.text||'')}');hideCtx()"><span class="ci-ic">📋</span>Copy Text</button>
    <button class="ctx-item" onclick="toast('⭐ Starred');hideCtx()"><span class="ci-ic">⭐</span>Star Message</button>
    <button class="ctx-item" onclick="toast('↗️ Forwarded');hideCtx()"><span class="ci-ic">↗️</span>Forward</button>
    <button class="ctx-item" onclick="toast('🔗 Link copied');hideCtx()"><span class="ci-ic">🔗</span>Copy Link</button>
    ${msg.out ? `<button class="ctx-item" onclick="toast('✏️ Edit not available in demo');hideCtx()"><span class="ci-ic">✏️</span>Edit</button>` : ''}
    <div class="ctx-sep"></div>
    <button class="ctx-item" onclick="toast('📌 Pinned');hideCtx()"><span class="ci-ic">📌</span>Pin</button>
    <div class="ctx-sep"></div>
    <button class="ctx-item danger" onclick="delMsg(${msg.id});hideCtx()"><span class="ci-ic">🗑️</span>Delete</button>`;

  posCtx(ctx, e);
}

function chatCtxMenu(e, chatId) {
  e.preventDefault();
  const c = S.dialogs.find(x=>x.id===chatId);
  if (!c) return;
  const ctx = $('ctxMenu');
  ctx.innerHTML = `
    <button class="ctx-item" onclick="toast('✅ Marked as read');S.dialogs.find(x=>x.id==='${chatId}').unreadCount=0;renderDialogs();hideCtx()"><span class="ci-ic">✅</span>Mark as Read</button>
    <button class="ctx-item" onclick="togglePin('${chatId}');hideCtx()"><span class="ci-ic">📌</span>${c.pinned?'Unpin':'Pin'}</button>
    <button class="ctx-item" onclick="toggleMute('${chatId}');hideCtx()"><span class="ci-ic">${c.muted?'🔔':'🔕'}</span>${c.muted?'Unmute':'Mute'}</button>
    <div class="ctx-sep"></div>
    <button class="ctx-item" onclick="toast('📂 Archive not supported yet');hideCtx()"><span class="ci-ic">📂</span>Archive</button>
    <div class="ctx-sep"></div>
    <button class="ctx-item danger" onclick="toast('🗑️ Delete not supported');hideCtx()"><span class="ci-ic">🗑️</span>Delete Chat</button>`;

  posCtx(ctx, e);
}

function posCtx(ctx, e) {
  ctx.classList.remove('hidden');
  const x = Math.min(e.clientX, window.innerWidth  - 200);
  const y = Math.min(e.clientY, window.innerHeight - 220);
  ctx.style.left = x + 'px';
  ctx.style.top  = y + 'px';
  $('ctxOverlay').classList.add('show');
}
function hideCtx() {
  $('ctxMenu').classList.add('hidden');
  $('ctxOverlay').classList.remove('show');
}

function copyText(enc) {
  navigator.clipboard.writeText(decodeURIComponent(enc))
    .then(() => toast('📋 Copied'))
    .catch(() => toast('⚠️ Copy failed'));
}
function delMsg(id) {
  if (!S.activeChat) return;
  S.messages[S.activeChat] = S.messages[S.activeChat].filter(m => m.id !== id);
  q(`.msg-row[data-id="${id}"]`)?.remove();
  toast('🗑️ Message deleted');
}
function togglePin(id) {
  const c = S.dialogs.find(x=>x.id===id);
  if (c) { c.pinned = !c.pinned; renderDialogs(); toast(c.pinned?'📌 Pinned':'📌 Unpinned'); }
}
function toggleMute(id) {
  const c = S.dialogs.find(x=>x.id===id);
  if (c) { c.muted = !c.muted; renderDialogs(); toast(c.muted?'🔕 Muted':'🔔 Unmuted'); }
}

/* ════════════════════════════════════════════════════════
   EMOJI PANEL
════════════════════════════════════════════════════════ */
const EMOJI_CATS = {
  '😀': ['😀','😂','🥰','😍','😎','🤔','😴','😭','😡','🤯','🥳','😈','👻','😇','🤩','😏','😊','🙃','😉','🤗','😮','😲','🥹','😑','😶','🫡'],
  '👍': ['👍','👎','👏','🙌','🤝','🫶','✌️','🤞','👌','🤌','🫰','💪','🦾','🙏','✋','🖐','👋','🤙','🫵','☝️','👆','👇','👈','👉','💅','🤳'],
  '❤️': ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','❤️‍🔥','💔','💕','💞','💗','💓','💘','💝','💟','♥️','🫀','❣️','💏','💑'],
  '🌸': ['🌸','🌺','🌻','🌹','🌷','🌼','💐','🍀','🌿','🌱','🌳','🌲','🎋','🍁','🍂','🍃','🌾','☘️','🌵','🎍','🪴','🌴','🌊','🌙','⭐','☀️','🌈'],
  '🍕': ['🍕','🍔','🍟','🌮','🌯','🍜','🍣','🍱','🍰','🎂','🍩','🍪','🍫','🍬','🍭','🧁','☕','🧃','🥤','🍺','🥂','🍷','🧋','🍦','🥗','🍿'],
  '✈️': ['✈️','🚀','🚂','🚢','🏎️','🚗','🚕','🛸','🚁','🏠','🏰','🗼','🌍','🌟','⚡','🔥','💫','✨','🎉','🎊','🎁','🎈','🏆','💎','🔮','🎯'],
  '📱': ['📱','💻','🎮','🎧','📷','📺','⌚','🔑','🔒','💡','🔋','📚','✏️','🖊️','📌','🔗','💎','🏆','🎯','🧩','🎲','🃏','🎸','🎹','🎺','🎻'],
  '🔥': ['🔥','⚡','💫','✨','🌈','❄️','💥','🎉','🎊','🎁','🎈','💯','✅','❌','⚠️','💬','📢','🔔','📣','🏳','🚫','♻️','💲','💰','💳','🔐'],
};

function buildEmojiPanel() {
  const panel = $('emojiPanel');
  const cats  = Object.keys(EMOJI_CATS);
  let activeCat = cats[0];

  panel.innerHTML = `
    <div class="emoji-search-row">
      <input class="emoji-search-input" placeholder="Search emoji…" id="emojiSearch"/>
    </div>
    <div class="emoji-cats" id="emojiCats">
      ${cats.map(c => `<button class="emoji-cat-btn${c===activeCat?' on':''}" data-cat="${c}">${c}</button>`).join('')}
    </div>
    <div class="emoji-grid" id="emojiGrid"></div>`;

  function renderEmojis(cat, search='') {
    const grid = $('emojiGrid');
    let list = search
      ? Object.values(EMOJI_CATS).flat().filter(e => e.includes(search))
      : EMOJI_CATS[cat] || [];
    grid.innerHTML = list.map(em =>
      `<button class="emoji-btn" onclick="insertEmoji('${em}')">${em}</button>`
    ).join('');
  }

  renderEmojis(activeCat);

  panel.querySelectorAll('.emoji-cat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      panel.querySelectorAll('.emoji-cat-btn').forEach(b=>b.classList.remove('on'));
      btn.classList.add('on');
      activeCat = btn.dataset.cat;
      renderEmojis(activeCat);
    });
  });

  $('emojiSearch').addEventListener('input', e => {
    renderEmojis(activeCat, e.target.value);
  });
}

function insertEmoji(em) {
  const inp = $('msgInput');
  const pos = inp.selectionStart;
  inp.value = inp.value.slice(0,pos) + em + inp.value.slice(pos);
  inp.focus();
  inp.selectionStart = inp.selectionEnd = pos + em.length;
  hideEmojiPanel();
}
function showEmojiPanel() {
  buildEmojiPanel();
  const p = $('emojiPanel');
  const bar = q('.input-bar');
  const rect = bar.getBoundingClientRect();
  p.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
  p.style.left   = '8px';
  p.classList.remove('hidden');
}
function hideEmojiPanel() { $('emojiPanel')?.classList.add('hidden'); }

/* ════════════════════════════════════════════════════════
   ATTACH MENU
════════════════════════════════════════════════════════ */
function showAttachMenu() {
  const menu = $('attachMenu');
  const bar  = q('.input-bar');
  const rect = bar.getBoundingClientRect();
  menu.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
  menu.style.left   = '50px';
  menu.innerHTML = `
    <button class="attach-item" onclick="toast('📷 Camera (demo)');hideAttach()">
      <div class="attach-icon" style="background:#E3F2FD">📷</div> Camera
    </button>
    <button class="attach-item" onclick="toast('🖼 Photo/Video (demo)');hideAttach()">
      <div class="attach-icon" style="background:#F3E5F5">🖼</div> Photo or Video
    </button>
    <button class="attach-item" onclick="toast('📄 File (demo)');hideAttach()">
      <div class="attach-icon" style="background:#E8F5E9">📄</div> File
    </button>
    <button class="attach-item" onclick="toast('📍 Location (demo)');hideAttach()">
      <div class="attach-icon" style="background:#FFF3E0">📍</div> Location
    </button>
    <button class="attach-item" onclick="toast('👤 Contact (demo)');hideAttach()">
      <div class="attach-icon" style="background:#FCE4EC">👤</div> Contact
    </button>
    <button class="attach-item" onclick="toast('📊 Poll (demo)');hideAttach()">
      <div class="attach-icon" style="background:#E0F2F1">📊</div> Poll
    </button>`;
  menu.classList.remove('hidden');
}
function hideAttach() { $('attachMenu')?.classList.add('hidden'); }

/* ════════════════════════════════════════════════════════
   DRAWER
════════════════════════════════════════════════════════ */
function openDrawer() {
  const d = $('drawer');
  d.style.transform = 'translateX(0)';
  d.classList.add('show');
  $('drawerOverlay').classList.add('show');
}
function closeDrawer() {
  $('drawer').style.transform = 'translateX(-100%)';
  $('drawer').classList.remove('show');
  $('drawerOverlay').classList.remove('show');
}

/* ════════════════════════════════════════════════════════
   RIGHT PANEL PAGES
════════════════════════════════════════════════════════ */
function openRp(page) {
  $('rp').classList.add('open');
  const navKey = page === 'contacts' ? 'contacts' : page === 'profile' ? 'profile' :
    ['settings','appearance','notifications','premium','sessions','backup'].includes(page) ? 'settings' : null;
  if (navKey) qA('.sb-nav-btn').forEach(b => b.classList.toggle('on', b.dataset.nav === navKey));
  $('rpEdit').style.display = 'none';
  const pages = {
    info:         () => renderChatInfo(),
    settings:     () => renderSettings(),
    appearance:   () => renderAppearance(),
    notifications:() => renderNotifications(),
    premium:      () => renderPremium(),
    sessions:     () => renderSessions(),
    contacts:     () => renderContacts(),
    backup:       () => renderBackup(),
    profile:      () => renderProfile(),
  };
  if (pages[page]) pages[page]();
  else renderSettings();
}

function renderChatInfo() {
  const chat = S.activeChatObj;
  if (!chat) { renderSettings(); return; }
  $('rpTitle').textContent = 'Info';
  const col = aColor(chat.name);
  $('rpBody').innerHTML = `
    <div class="prof-cover">
      <div class="prof-cover-overlay"></div>
      <div class="prof-cover-info">
        <div class="prof-av" style="background:${col}">${initials(chat.name)}</div>
        <div class="prof-names">
          <div class="pn">${esc(chat.name)}</div>
          <div class="pu">${chat.type}</div>
        </div>
      </div>
    </div>
    <div class="info-section">
      <div class="info-row" onclick="toast('🔗 Link copied')">
        <span class="info-icon">🔗</span>
        <div class="info-info"><div class="info-val">t.me/${esc(chat.name).replace(/\s/g,'_').toLowerCase()}</div><div class="info-lbl">Link</div></div>
        <span class="info-action">📋</span>
      </div>
      <div class="info-row">
        <span class="info-icon">ℹ️</span>
        <div class="info-info"><div class="info-val">${chat.type==='channel'?'Broadcast Channel':chat.type==='group'?'Group':chat.type==='bot'?'Bot':'Private Chat'}</div><div class="info-lbl">Type</div></div>
      </div>
    </div>
    <div class="info-section">
      <div class="tog-row">
        <span class="tog-icon">🔔</span>
        <div class="tog-info"><div class="tog-title">Notifications</div></div>
        <label class="tog"><input type="checkbox" ${!chat.muted?'checked':''} onchange="toggleMute('${chat.id}')"><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
    </div>
    <div class="info-section">
      <button class="menu-item" onclick="toast('🚫 Block not supported in demo')">
        <span class="mi-icon">🚫</span><div class="mi-body"><div class="mi-title" style="color:var(--red)">Block User</div></div>
      </button>
    </div>`;
}

function renderSettings() {
  const u = S.user || {};
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Unknown';
  const col  = aColor(name);
  $('rpTitle').textContent = 'Settings';

  $('rpBody').innerHTML = `
    <div class="prof-cover" onclick="openRp('profile')" style="cursor:pointer">
      <div class="prof-cover-overlay"></div>
      <div class="prof-cover-info">
        <div class="prof-av" style="background:${col}">${initials(name)}</div>
        <div class="prof-names">
          <div class="pn">${esc(name)}</div>
          <div class="pu">${u.username ? '@'+u.username : ''}</div>
          <div class="pp">${u.phone ? '+'+u.phone : ''}</div>
        </div>
      </div>
    </div>

    <div class="info-section">
      <div class="info-row">
        <span class="info-icon">🆔</span>
        <div class="info-info"><div class="info-val">${u.id||'—'}</div><div class="info-lbl">User ID</div></div>
        <span class="info-action" onclick="navigator.clipboard.writeText('${u.id||''}').then(()=>toast('📋 ID copied'))">📋</span>
      </div>
      <div class="info-row">
        <span class="info-icon">🔑</span>
        <div class="info-info"><div class="info-val">${esc(S.sessionLabel || detectLocal(S.session) || 'Session')}</div><div class="info-lbl">Login Method</div></div>
      </div>
    </div>

    <div class="info-section">
      <button class="menu-item" onclick="openRp('notifications')">
        <span class="mi-icon">🔔</span><div class="mi-body"><div class="mi-title">Notifications & Sounds</div></div><span class="mi-arrow">›</span>
      </button>
      <button class="menu-item" onclick="openRp('appearance')">
        <span class="mi-icon">🎨</span><div class="mi-body"><div class="mi-title">Appearance</div><div class="mi-sub">Themes, wallpaper, font size</div></div><span class="mi-arrow">›</span>
      </button>
      <button class="menu-item" onclick="openRp('sessions')">
        <span class="mi-icon">📱</span><div class="mi-body"><div class="mi-title">Active Sessions</div></div><span class="mi-arrow">›</span>
      </button>
      <button class="menu-item" onclick="openRp('contacts')">
        <span class="mi-icon">👥</span><div class="mi-body"><div class="mi-title">Contacts</div></div><span class="mi-arrow">›</span>
      </button>
    </div>

    <div class="info-section">
      <button class="menu-item" onclick="openRp('premium')">
        <span class="mi-icon">⭐</span><div class="mi-body"><div class="mi-title">Zgram Premium</div><div class="mi-sub">${S.premium?'Active — all features unlocked':'Unlock exclusive features'}</div></div><span class="mi-arrow">›</span>
      </button>
      <button class="menu-item" onclick="openRp('backup')">
        <span class="mi-icon">💾</span><div class="mi-body"><div class="mi-title">Backup & Export</div><div class="mi-sub">Chats, contacts, media</div></div><span class="mi-arrow">›</span>
      </button>
    </div>

    <div class="info-section">
      <button class="menu-item" onclick="copySession()">
        <span class="mi-icon">📋</span><div class="mi-body"><div class="mi-title">Copy Session String</div><div class="mi-sub">Save for later use</div></div>
      </button>
      <button class="menu-item danger" onclick="doLogout()">
        <span class="mi-icon">🚪</span><div class="mi-body"><div class="mi-title">Log Out</div></div>
      </button>
    </div>

    <div style="padding:16px;text-align:center;color:var(--text3);font-size:12px">
      Zgram v3.0 · <a href="https://t.me/zanshin_channel" target="_blank" style="color:var(--blue);text-decoration:none">t.me/zanshin_channel</a>
    </div>`;
}

function renderProfile() {
  const u = S.user || {};
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Unknown';
  $('rpTitle').textContent = 'Profile';
  $('rpBody').innerHTML = `
    <div class="profile-hero">
      <div class="profile-hero-avatar" style="background:${aColor(name)}">${initials(name)}</div>
      <div class="profile-hero-name">${esc(name)}</div>
      ${u.username ? `<div class="profile-hero-username">@${esc(u.username)}</div>` : ''}
      ${u.phone ? `<div class="profile-hero-phone">+${esc(u.phone)}</div>` : ''}
    </div>
    <div class="profile-actions">
      <button class="profile-action" onclick="openRp('settings')"><span>⚙️</span>Settings</button>
      <button class="profile-action" onclick="openRp('backup')"><span>💾</span>Export</button>
      <button class="profile-action" onclick="openRp('premium')"><span>⭐</span>Premium</button>
    </div>
    <div class="section-hdr">Account</div>
    <div class="info-section">
      <div class="info-row"><span class="info-icon">🆔</span><div class="info-info"><div class="info-val">${u.id||'—'}</div><div class="info-lbl">Telegram ID</div></div></div>
      <div class="info-row"><span class="info-icon">📱</span><div class="info-info"><div class="info-val">${u.phone?'+'+esc(u.phone):'—'}</div><div class="info-lbl">Phone number</div></div></div>
      <div class="info-row"><span class="info-icon">👤</span><div class="info-info"><div class="info-val">${u.username?'@'+esc(u.username):'—'}</div><div class="info-lbl">Username</div></div></div>
      <div class="info-row"><span class="info-icon">🔐</span><div class="info-info"><div class="info-val">${esc(S.sessionLabel || detectLocal(S.session) || 'Session')}</div><div class="info-lbl">Current sign-in method</div></div></div>
    </div>
    <div class="section-hdr">Zgram</div>
    <div class="info-section">
      <button class="menu-item" onclick="openRp('premium')"><span class="mi-icon">⭐</span><div class="mi-body"><div class="mi-title">Zgram Premium</div><div class="mi-sub">${S.premium?'Enabled on this device':'Explore extra features'}</div></div><span class="mi-arrow">›</span></button>
      <button class="menu-item" onclick="openRp('sessions')"><span class="mi-icon">📱</span><div class="mi-body"><div class="mi-title">Devices</div><div class="mi-sub">Active account sessions</div></div><span class="mi-arrow">›</span></button>
    </div>
    <div class="profile-credit"><a href="https://t.me/zanshin_channel" target="_blank" rel="noopener">t.me/zanshin_channel</a></div>`;
}

function renderAppearance() {
  $('rpTitle').textContent = 'Appearance';

  const themeColors = [
    '#2AABEE','#1a8dc8','#4CAF50','#E53935','#9C27B0',
    '#FF9800','#00BCD4','#607D8B','#795548','#E91E63',
    '#3F51B5','#009688',
  ];
  const wallpapers = [
    { id:'default', label:'Default', color:'#E6EBF0' },
    { id:'#1a1a2e', label:'Dark Blue', color:'#1a1a2e' },
    { id:'#0d2137', label:'Navy', color:'#0d2137' },
    { id:'#1a3a2e', label:'Forest', color:'#1a3a2e' },
    { id:'#2d1b33', label:'Purple', color:'#2d1b33' },
    { id:'#1a0a0a', label:'Dark Red', color:'#1a0a0a' },
  ];
  const fontSizes = [
    { id:'small',  label:'Small',    px:'13px' },
    { id:'medium', label:'Medium',   px:'14px' },
    { id:'large',  label:'Large',    px:'16px' },
    { id:'xlarge', label:'X-Large',  px:'18px' },
  ];

  $('rpBody').innerHTML = `
    <!-- Dark Mode -->
    <div class="info-section">
      <div class="tog-row">
        <span class="tog-icon">🌙</span>
        <div class="tog-info"><div class="tog-title">Dark Mode</div><div class="tog-sub">Switch to dark theme</div></div>
        <label class="tog"><input type="checkbox" id="darkTog" ${S.dark?'checked':''}><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
    </div>

    <!-- Theme Color -->
    <div class="section-hdr">Theme Color</div>
    <div class="color-grid">
      ${themeColors.map(c=>`<div class="color-swatch${S.themeColor===c?' selected':''}" style="background:${c}" onclick="setThemeColor('${c}')"></div>`).join('')}
    </div>

    <div class="section-hdr">Chat Colors</div>
    <div class="appearance-color-row">
      <label for="bubbleColorInput">Outgoing message</label>
      <input id="bubbleColorInput" type="color" value="${S.bubbleColor}" aria-label="Outgoing message color"/>
    </div>
    <div class="appearance-color-row">
      <label for="replyColorInput">Reply and accent</label>
      <input id="replyColorInput" type="color" value="${S.replyColor}" aria-label="Reply accent color"/>
    </div>

    <!-- Font Size -->
    <div class="section-hdr">Font Size</div>
    <div style="padding:0 16px 12px;display:flex;gap:8px;flex-wrap:wrap">
      ${fontSizes.map(f=>`<button onclick="setFontSize('${f.id}')" style="padding:7px 14px;border-radius:20px;border:2px solid ${S.fontSize===f.id?'var(--blue)':'var(--border)'};background:${S.fontSize===f.id?'var(--blue-light)':'transparent'};color:${S.fontSize===f.id?'var(--blue)':'var(--text)'};font-size:${f.px};cursor:pointer;font-family:inherit;transition:all .2s">${f.label}</button>`).join('')}
    </div>

    <!-- Wallpaper -->
    <div class="section-hdr">Chat Wallpaper</div>
    <div class="wallpaper-grid" style="grid-template-columns:repeat(3,1fr);gap:8px;padding:0 16px 16px">
      ${wallpapers.map(w=>`
        <div class="wallpaper-thumb${S.wallpaper===w.id?' selected':''}" style="background:${w.color};border-radius:10px;padding:12px 8px;cursor:pointer;border:3px solid ${S.wallpaper===w.id?'var(--blue)':'transparent'};text-align:center;font-size:12px;color:#fff;transition:all .2s" onclick="setWallpaper('${w.id}')">
          ${w.label}
          ${S.wallpaper===w.id?'<div class="wt-check" style="display:block;position:relative;margin:4px auto 0;width:20px;height:20px;background:var(--blue);border-radius:50%;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center">✓</div>':''}
        </div>`).join('')}
    </div>

    <!-- Upload wallpaper -->
    <div style="padding:0 16px 20px">
      <button onclick="$('wpUpload').click()" style="width:100%;padding:10px;border:2px dashed var(--border);border-radius:10px;background:transparent;color:var(--text2);font-size:13.5px;cursor:pointer;font-family:inherit;transition:all .2s">
        📂 Upload Custom Wallpaper
      </button>
      <input type="file" id="wpUpload" accept="image/*" style="display:none" onchange="uploadWallpaper(this)"/>
    </div>`;

  $('bubbleColorInput')?.addEventListener('input', e => setBubbleColor(e.target.value));
  $('replyColorInput')?.addEventListener('input', e => setReplyColor(e.target.value));

  $('darkTog').addEventListener('change', e => {
    S.dark = e.target.checked;
    if (S.dark) document.documentElement.setAttribute('data-dark','');
    else document.documentElement.removeAttribute('data-dark');
    savePrefs();
    toast(S.dark ? '🌙 Dark mode on' : '☀️ Light mode on');
  });
}

function setThemeColor(hex) {
  S.themeColor = hex; applyThemeColor(hex); savePrefs();
  renderAppearance(); toast('🎨 Theme color changed');
}
function setBubbleColor(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
  S.bubbleColor = hex;
  document.documentElement.style.setProperty('--bg-bubble-out', hex);
  savePrefs();
}
function setReplyColor(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
  S.replyColor = hex;
  document.documentElement.style.setProperty('--reply-accent', hex);
  savePrefs();
}
function setFontSize(size) {
  S.fontSize = size; applyFontSize(size); savePrefs();
  renderAppearance(); toast('🔤 Font size changed');
}
function setWallpaper(wp) {
  S.wallpaper = wp; applyWallpaper(wp); savePrefs();
  renderAppearance(); toast('🖼 Wallpaper changed');
}
function uploadWallpaper(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    setWallpaper(e.target.result);
    toast('🖼 Custom wallpaper set');
  };
  reader.readAsDataURL(file);
}

function renderNotifications() {
  $('rpTitle').textContent = 'Notifications & Sounds';
  $('rpBody').innerHTML = `
    <div class="info-section">
      <div class="tog-row">
        <span class="tog-icon">🔔</span>
        <div class="tog-info"><div class="tog-title">Notifications</div><div class="tog-sub">Show message notifications</div></div>
        <label class="tog"><input type="checkbox" ${S.notifications?'checked':''} onchange="S.notifications=this.checked;savePrefs();toast(this.checked?'🔔 On':'🔕 Off')"><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
      <div class="tog-row">
        <span class="tog-icon">🔊</span>
        <div class="tog-info"><div class="tog-title">Sound</div><div class="tog-sub">Play notification sound</div></div>
        <label class="tog"><input type="checkbox" ${S.soundEnabled?'checked':''} onchange="S.soundEnabled=this.checked;savePrefs()"><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
      <div class="tog-row">
        <span class="tog-icon">💬</span>
        <div class="tog-info"><div class="tog-title">Message Preview</div><div class="tog-sub">Show text in notifications</div></div>
        <label class="tog"><input type="checkbox" checked><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
    </div>
    <div class="info-section">
      <div class="section-hdr">Groups & Channels</div>
      <div class="tog-row">
        <span class="tog-icon">👥</span>
        <div class="tog-info"><div class="tog-title">Group Messages</div></div>
        <label class="tog"><input type="checkbox" checked><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
      <div class="tog-row">
        <span class="tog-icon">📢</span>
        <div class="tog-info"><div class="tog-title">Channel Posts</div></div>
        <label class="tog"><input type="checkbox" checked><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </div>
    </div>`;
}

function renderPremium() {
  $('rpTitle').textContent = 'Zgram Premium ⭐';
  const features = [
    { icon:'📁', name:'Increased File Size', desc:'Upload files up to 4 GB' },
    { icon:'🌟', name:'Animated Emoji', desc:'Send animated emoji in chats' },
    { icon:'💬', name:'No Ads', desc:'Completely ad-free experience' },
    { icon:'🔖', name:'Infinite Bookmarks', desc:'Save unlimited messages' },
    { icon:'🎙', name:'Voice-to-Text', desc:'Transcribe voice messages' },
    { icon:'📌', name:'4 Pinned Chats', desc:'Pin up to 4 chats' },
    { icon:'🎨', name:'Exclusive Themes', desc:'Premium chat themes' },
    { icon:'⚡', name:'Faster Downloads', desc:'Priority download speeds' },
    { icon:'🌐', name:'No Country Restrictions', desc:'Access from anywhere' },
    { icon:'✏️', name:'Longer Messages', desc:'Up to 16,000 characters' },
  ];

  $('rpBody').innerHTML = `
    <div class="premium-toggle">
      <span class="pt-label">⭐ Zgram Premium</span>
      <label class="tog"><input type="checkbox" id="premiumTog" ${S.premium?'checked':''}><div class="tog-track" style="background:${S.premium?'#FFA500':''}"></div><div class="tog-thumb"></div></label>
    </div>
    <div style="padding:12px 16px;color:var(--text2);font-size:13px;line-height:1.6">
      Zgram Premium gives you access to exclusive features built into the app — no payment needed.
    </div>
    ${features.map(f=>`
      <div class="premium-feature">
        <div class="premium-feature-icon">${f.icon}</div>
        <div class="premium-feature-info">
          <div class="pf-name">${f.name}</div>
          <div class="pf-desc">${f.desc}</div>
        </div>
        <span style="color:var(--green)">✓</span>
      </div>`).join('')}`;

  $('premiumTog').addEventListener('change', e => {
    S.premium = e.target.checked;
    if (S.premium) document.documentElement.setAttribute('data-premium','');
    else document.documentElement.removeAttribute('data-premium');
    savePrefs();
    toast(S.premium ? '⭐ Premium activated!' : 'Premium deactivated');
    $('premiumTog').previousElementSibling.style.background = S.premium ? '#FFA500' : '';
  });
}

async function renderSessions() {
  $('rpTitle').textContent = 'Active Sessions';
  $('rpBody').innerHTML = '<div class="msg-loading"><div class="spin2"></div> Loading sessions…</div>';

  const thisDevice = {
    name: 'This Device',
    device: navigator.userAgent.includes('Mobile') ? '📱 Mobile Browser' : '💻 Web Browser',
    ip: '—',
    location: '—',
    lastActive: 'Now',
    current: true,
  };

  $('rpBody').innerHTML = `
    <div style="padding:12px 16px 6px;font-size:13px;color:var(--text2)">
      These are all devices where your Telegram account is logged in.
    </div>
    <div class="session-card current">
      <div class="session-card-top">
        <div class="session-card-icon">⚡</div>
        <div class="session-card-info">
          <div class="session-card-name">${thisDevice.name}</div>
          <div class="session-card-device">${thisDevice.device}</div>
        </div>
        <span style="color:var(--green);font-size:12px;font-weight:600">Current</span>
      </div>
      <div class="session-card-meta">
        <span>🕐 ${thisDevice.lastActive}</span>
        <span>📍 Zgram Web</span>
      </div>
    </div>
    <div style="padding:12px 16px;color:var(--text2);font-size:13px">
      Other sessions from your Telegram account are managed in the official Telegram app under Settings → Devices.
    </div>
    <div style="padding:0 16px 16px">
      <button onclick="toast('⚠️ This will disconnect all other sessions')" style="width:100%;padding:11px;background:var(--red);color:#fff;border:none;border-radius:10px;font-size:14px;font-weight:600;cursor:pointer">
        🚫 Terminate All Other Sessions
      </button>
    </div>`;
}

async function renderContacts() {
  $('rpTitle').textContent = 'Contacts';
  $('rpBody').innerHTML = '<div class="msg-loading"><div class="spin2"></div> Loading contacts…</div>';

  const res = await api('contacts');
  let contacts = res.contacts || [];

  if (!contacts.length) {
    // Build from dialogs
    contacts = S.dialogs
      .filter(d => d.type === 'user')
      .map(d => ({ name: d.name, id: d.id }));
  }

  if (!contacts.length) {
    $('rpBody').innerHTML = '<div style="padding:28px;text-align:center;color:var(--text3)">No contacts found</div>';
    return;
  }

  // Sort alphabetically
  contacts.sort((a,b) => (a.name||'').localeCompare(b.name||''));

  let html = `<div style="padding:8px 14px"><input placeholder="🔍 Search contacts…" oninput="filterContacts(this.value)" style="width:100%;padding:8px 12px;border:1.5px solid var(--border);border-radius:20px;font-size:14px;outline:none;background:var(--bg-input);color:var(--text);font-family:inherit"/></div>
    <div id="contactsList">`;

  let lastLetter = '';
  for (const c of contacts) {
    const first = (c.name||'?')[0].toUpperCase();
    if (first !== lastLetter) {
      lastLetter = first;
      html += `<div class="sb-section-hdr">${first}</div>`;
    }
    html += `<div class="contact-item" onclick="openChat('${c.id}');$('rp').classList.remove('open')">
      <div class="contact-av" style="background:${aColor(c.name)}">${initials(c.name)}</div>
      <div class="contact-info">
        <div class="contact-name">${esc(c.name)}</div>
        <div class="contact-phone">${c.phone?'+'+c.phone:c.username?'@'+c.username:'Telegram'}</div>
      </div>
    </div>`;
  }
  html += '</div>';
  $('rpBody').innerHTML = html;
}

function filterContacts(q) {
  const list = $('contactsList');
  if (!list) return;
  list.querySelectorAll('.contact-item').forEach(el => {
    el.style.display = el.textContent.toLowerCase().includes(q.toLowerCase()) ? '' : 'none';
  });
}

function renderBackup() {
  $('rpTitle').textContent = 'Backup & Export';

  const chatOptions = S.dialogs.map(d =>
    `<label style="display:flex;align-items:center;gap:10px;padding:8px 14px;cursor:pointer;border-radius:8px;transition:background .15s" onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background=''">
      <input type="checkbox" value="${d.id}" class="backup-chat-chk" style="width:16px;height:16px;cursor:pointer"/>
      <span style="font-size:14px">${d.type==='channel'?'📢':d.type==='group'?'👥':d.type==='bot'?'🤖':'💬'} ${esc(d.name)}</span>
    </label>`
  ).join('');

  $('rpBody').innerHTML = `
    <div style="padding:14px 16px;color:var(--text2);font-size:13.5px;line-height:1.6">
      Export your chats, contacts, and media as a beautiful HTML file you can open in any browser.
    </div>

    <!-- What to backup -->
    <div class="section-hdr">What to Export</div>
    <div class="info-section">
      <label class="tog-row" style="cursor:pointer">
        <span class="tog-icon">💬</span>
        <div class="tog-info"><div class="tog-title">Messages</div><div class="tog-sub">All chat messages</div></div>
        <label class="tog"><input type="checkbox" id="bkMsgs" checked><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </label>
      <label class="tog-row" style="cursor:pointer">
        <span class="tog-icon">👥</span>
        <div class="tog-info"><div class="tog-title">Contacts</div><div class="tog-sub">Your contact list</div></div>
        <label class="tog"><input type="checkbox" id="bkContacts" checked><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </label>
      <label class="tog-row" style="cursor:pointer">
        <span class="tog-icon">📋</span>
        <div class="tog-info"><div class="tog-title">Chat List</div><div class="tog-sub">All dialog names & dates</div></div>
        <label class="tog"><input type="checkbox" id="bkList" checked><div class="tog-track"></div><div class="tog-thumb"></div></label>
      </label>
    </div>

    <!-- Message limit -->
    <div class="section-hdr">Message Limit Per Chat</div>
    <div style="padding:0 16px 12px;display:flex;gap:8px;flex-wrap:wrap" id="msgLimitBtns">
      ${[50,100,500,1000,'All'].map(n=>`<button onclick="setMsgLimit(${n==='All'?-1:n},this)" style="padding:6px 14px;border-radius:16px;border:2px solid var(--border);background:transparent;cursor:pointer;font-family:inherit;font-size:13.5px;color:var(--text);transition:all .2s">${n}</button>`).join('')}
    </div>

    <!-- Select chats -->
    <div class="section-hdr">Select Chats</div>
    <div style="padding:0 2px 4px">
      <div style="padding:4px 14px;display:flex;gap:10px">
        <button onclick="qA('.backup-chat-chk').forEach(c=>c.checked=true)" style="flex:1;padding:7px;border-radius:8px;border:1px solid var(--border);background:transparent;cursor:pointer;font-size:13px;font-family:inherit">Select All</button>
        <button onclick="qA('.backup-chat-chk').forEach(c=>c.checked=false)" style="flex:1;padding:7px;border-radius:8px;border:1px solid var(--border);background:transparent;cursor:pointer;font-size:13px;font-family:inherit">None</button>
      </div>
      <div style="max-height:200px;overflow-y:auto">${chatOptions}</div>
    </div>

    <!-- Export button -->
    <div style="padding:16px">
      <button id="exportBtn" onclick="startBackup()" style="width:100%;padding:13px;background:linear-gradient(135deg,var(--blue),var(--blue-dark));color:#fff;border:none;border-radius:11px;font-size:15px;font-weight:600;cursor:pointer;font-family:inherit;transition:all .2s">
        📥 Export as HTML
      </button>
    </div>

    <div id="backupProgress" style="display:none;padding:0 16px 16px">
      <div style="background:var(--bg3);border-radius:8px;padding:12px;font-size:13px;color:var(--text2);text-align:center" id="backupStatus">Starting export…</div>
    </div>`;

  // Set default limit
  window._msgLimit = 100;
  setTimeout(() => {
    const btns = $('msgLimitBtns')?.querySelectorAll('button');
    if (btns?.[1]) {
      btns[1].style.borderColor = 'var(--blue)';
      btns[1].style.color = 'var(--blue)';
      btns[1].style.background = 'var(--blue-light)';
    }
  }, 50);
}

function setMsgLimit(n, btn) {
  window._msgLimit = n;
  btn.closest('#msgLimitBtns').querySelectorAll('button').forEach(b => {
    b.style.borderColor = 'var(--border)';
    b.style.color = 'var(--text)';
    b.style.background = 'transparent';
  });
  btn.style.borderColor = 'var(--blue)';
  btn.style.color = 'var(--blue)';
  btn.style.background = 'var(--blue-light)';
}

async function startBackup() {
  const prog   = $('backupProgress');
  const status = $('backupStatus');
  const exportBtn = $('exportBtn');
  if (!prog || !status) return;

  exportBtn.disabled = true;
  exportBtn.textContent = '⏳ Exporting…';
  prog.style.display = 'block';

  const bkMsgs     = $('bkMsgs')?.checked;
  const bkContacts = $('bkContacts')?.checked;
  const bkList     = $('bkList')?.checked;
  const msgLimit   = window._msgLimit || 100;

  const selectedIds = [...qA('.backup-chat-chk')].filter(c=>c.checked).map(c=>c.value);
  if (!selectedIds.length && bkMsgs) {
    toast('⚠️ Select at least one chat'); exportBtn.disabled=false; exportBtn.textContent='📥 Export as HTML'; return;
  }

  const u = S.user || {};
  const userName = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Unknown';

  let chatData = [];
  let contactsData = [];

  // Fetch selected chats' messages
  if (bkMsgs) {
    for (let i=0; i<selectedIds.length; i++) {
      const cid  = selectedIds[i];
      const chat = S.dialogs.find(d=>d.id===cid);
      if (!chat) continue;
      status.textContent = `📥 Fetching ${chat.name} (${i+1}/${selectedIds.length})…`;
      const res = await api('messages', { chatId: cid, limit: msgLimit===-1?500:msgLimit });
      chatData.push({ chat, messages: res.messages || [] });
    }
  }

  // Fetch contacts
  if (bkContacts) {
    status.textContent = '📥 Fetching contacts…';
    const res = await api('contacts');
    contactsData = res.contacts || S.dialogs.filter(d=>d.type==='user').map(d=>({name:d.name,id:d.id}));
  }

  status.textContent = '📝 Building HTML…';

  const html = buildBackupHTML({
    user: { name: userName, ...u },
    chats: bkList ? S.dialogs : [],
    chatMessages: chatData,
    contacts: contactsData,
    exportDate: new Date().toLocaleString(),
    msgLimit,
  });

  // Download
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = `zgram-backup-${new Date().toISOString().slice(0,10)}.html`;
  a.click();
  URL.revokeObjectURL(url);

  status.textContent = '✅ Export complete! Check your downloads.';
  status.style.color = 'var(--green)';
  exportBtn.disabled = false;
  exportBtn.textContent = '📥 Export as HTML';
  toast('✅ Backup exported successfully!');
}

function buildBackupHTML({ user, chats, chatMessages, contacts, exportDate, msgLimit }) {
  const esc2 = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

  const chatListHTML = chats.length ? `
    <section class="section">
      <h2>💬 Chat List (${chats.length})</h2>
      <table>
        <tr><th>#</th><th>Name</th><th>Type</th><th>Unread</th><th>Last Message</th><th>Last Active</th></tr>
        ${chats.map((c,i)=>`<tr>
          <td>${i+1}</td>
          <td><strong>${esc2(c.name)}</strong></td>
          <td>${c.type==='channel'?'📢 Channel':c.type==='group'?'👥 Group':c.type==='bot'?'🤖 Bot':'💬 Private'}</td>
          <td>${c.unreadCount||0}</td>
          <td>${esc2(c.message||'').slice(0,60)}</td>
          <td>${c.date?new Date(c.date*1000).toLocaleString():''}</td>
        </tr>`).join('')}
      </table>
    </section>` : '';

  const contactsHTML = contacts.length ? `
    <section class="section">
      <h2>👥 Contacts (${contacts.length})</h2>
      <div class="contact-grid">
        ${contacts.map(c=>`
          <div class="contact-card">
            <div class="avatar" style="background:${['#E53935','#1E88E5','#43A047','#8E24AA','#F4511E'][Math.abs(c.name?.charCodeAt(0)||0)%5]}">${(c.name||'?')[0].toUpperCase()}</div>
            <div><strong>${esc2(c.name)}</strong><br><small>${c.phone?'+'+c.phone:c.username?'@'+c.username:''}</small></div>
          </div>`).join('')}
      </div>
    </section>` : '';

  const msgsHTML = chatMessages.map(({ chat, messages }) => {
    const msgs = messages.map(m => {
      const isOut = m.out;
      const sender = isOut ? user.name : (m.senderName || chat.name);
      const time = new Date(m.date*1000).toLocaleTimeString('en',{hour:'2-digit',minute:'2-digit'});
      const date = new Date(m.date*1000).toLocaleDateString('en',{month:'short',day:'numeric'});
      return `<div class="message ${isOut?'out':'in'}">
        <div class="msg-bubble">
          ${!isOut?`<div class="msg-sender">${esc2(sender)}</div>`:''}
          <div class="msg-text">${esc2(m.text||'').replace(/\n/g,'<br>')}</div>
          <div class="msg-time">${date} ${time}</div>
        </div>
      </div>`;
    }).join('');

    return `<section class="section chat-section">
      <h2>${chat.type==='channel'?'📢':chat.type==='group'?'👥':chat.type==='bot'?'🤖':'💬'} ${esc2(chat.name)}</h2>
      <div class="chat-box">${msgs || '<p class="no-msgs">No messages</p>'}</div>
    </section>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Zgram Backup — ${esc2(user.name)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:#E6EBF0;color:#111;font-size:14px}
.hero{background:linear-gradient(135deg,#2AABEE,#1a8dc8);color:#fff;padding:32px;text-align:center}
.hero h1{font-size:28px;font-weight:700;margin-bottom:6px}
.hero .sub{opacity:.8;font-size:14px}
.stats{display:flex;gap:16px;justify-content:center;margin-top:16px;flex-wrap:wrap}
.stat{background:rgba(255,255,255,.15);border-radius:12px;padding:10px 20px;text-align:center}
.stat .n{font-size:22px;font-weight:700}.stat .l{font-size:12px;opacity:.8}
.container{max-width:900px;margin:0 auto;padding:24px 16px}
.section{background:#fff;border-radius:16px;padding:20px;margin-bottom:20px;box-shadow:0 2px 8px rgba(0,0,0,.08)}
.section h2{font-size:17px;font-weight:700;margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid #eee}
table{width:100%;border-collapse:collapse;font-size:13px}
th{background:#f8f8f8;padding:8px 10px;text-align:left;font-weight:600;border-bottom:2px solid #eee}
td{padding:8px 10px;border-bottom:1px solid #f0f0f0;vertical-align:top}
tr:last-child td{border-bottom:none}
tr:hover td{background:#f8f8f8}
.contact-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.contact-card{display:flex;align-items:center;gap:10px;padding:10px;background:#f8f8f8;border-radius:10px}
.avatar{width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;color:#fff;flex-shrink:0}
.chat-box{display:flex;flex-direction:column;gap:6px;max-height:600px;overflow-y:auto;padding:12px;background:#E6EBF0;border-radius:12px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Ccircle cx='15' cy='15' r='1' fill='%23ccc' opacity='.5'/%3E%3Ccircle cx='45' cy='45' r='1' fill='%23ccc' opacity='.5'/%3E%3C/svg%3E")}
.message{display:flex}
.message.out{justify-content:flex-end}
.message.in{justify-content:flex-start}
.msg-bubble{max-width:70%;padding:8px 12px 6px;border-radius:16px;box-shadow:0 1px 2px rgba(0,0,0,.1)}
.message.out .msg-bubble{background:#EFFDDE;border-radius:16px 4px 16px 16px}
.message.in  .msg-bubble{background:#fff;border-radius:4px 16px 16px 16px}
.msg-sender{font-size:12px;font-weight:600;color:#2AABEE;margin-bottom:3px}
.msg-text{font-size:14px;line-height:1.5;word-break:break-word}
.msg-time{font-size:11px;color:rgba(0,0,0,.4);text-align:right;margin-top:4px}
.no-msgs{text-align:center;color:#999;padding:20px}
footer{text-align:center;padding:20px;color:#999;font-size:12px}
@media(max-width:600px){.stats{gap:8px}.stat{padding:8px 14px}.section{padding:14px}.chat-box{max-height:400px}}
</style>
</head>
<body>
<div class="hero">
  <div style="font-size:48px;margin-bottom:8px">⚡</div>
  <h1>Zgram Backup</h1>
  <div class="sub">Account: ${esc2(user.name)} ${user.username?'(@'+esc2(user.username)+')':''}</div>
  <div class="sub" style="margin-top:4px">Exported: ${exportDate}</div>
  <div class="stats">
    <div class="stat"><div class="n">${chats.length||chatMessages.length}</div><div class="l">Chats</div></div>
    <div class="stat"><div class="n">${chatMessages.reduce((a,c)=>a+c.messages.length,0)}</div><div class="l">Messages</div></div>
    <div class="stat"><div class="n">${contacts.length}</div><div class="l">Contacts</div></div>
  </div>
</div>
<div class="container">
  ${chatListHTML}
  ${contactsHTML}
  ${msgsHTML}
</div>
<footer>
  Generated by <strong>Zgram</strong> · <a href="https://t.me/zanshin_channel">t.me/zanshin_channel</a>
</footer>
</body>
</html>`;
}

/* ════════════════════════════════════════════════════════
   MODAL helpers
════════════════════════════════════════════════════════ */
function openModal(title, body, footer='') {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML    = body;
  $('modalFooter').innerHTML  = footer || '<button class="modal-btn secondary" onclick="closeModal()">Close</button>';
  $('modal').classList.add('show');
  $('modalOverlay').classList.add('show');
}
function closeModal() {
  $('modal').classList.remove('show');
  $('modalOverlay').classList.remove('show');
}

/* ════════════════════════════════════════════════════════
   EVENT BINDINGS
════════════════════════════════════════════════════════ */
function openTopMenu(e) {
  const ctx = $('ctxMenu');
  ctx.innerHTML = `
    <button class="ctx-item" onclick="openRp('contacts');hideCtx()"><span class="ci-ic">👥</span>Contacts</button>
    <button class="ctx-item" onclick="openRp('sessions');hideCtx()"><span class="ci-ic">📱</span>Devices</button>
    <button class="ctx-item" onclick="openRp('backup');hideCtx()"><span class="ci-ic">💾</span>Export data</button>
    <button class="ctx-item" onclick="openRp('premium');hideCtx()"><span class="ci-ic">⭐</span>Zgram Premium</button>
    <button class="ctx-item" onclick="openRp('profile');hideCtx()"><span class="ci-ic">👤</span>My Profile</button>
    <div class="ctx-sep"></div>
    <button class="ctx-item danger" onclick="doLogout();hideCtx()"><span class="ci-ic">↪</span>Log Out</button>`;
  posCtx(ctx, e);
}

function bindEvents() {
  /* Send */
  $('sendBtn').addEventListener('click', sendMsg);
  $('msgInput').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); }
  });
  $('msgInput').addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 140) + 'px';
  });

  /* Back (mobile) */
  $('backBtn').addEventListener('click', () => {
    $('ca').classList.remove('slide-in');
    $('sb').classList.remove('slide-out');
    $('chatView').classList.remove('open');
    $('emptyState').style.display = '';
    S.activeChat = null;
    S.activeChatObj = null;
    renderDialogs();
  });

  /* Four-tab navigation matching the redesigned Android layout */
  qA('.sb-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      qA('.sb-nav-btn').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
      const nav = btn.dataset.nav;
      if (nav === 'chats') {
        $('rp').classList.remove('open');
        $('ca').classList.remove('slide-in');
        $('sb').classList.remove('slide-out');
        $('chatView').classList.remove('open');
        $('emptyState').style.display = '';
        S.activeChat = null;
        S.activeChatObj = null;
        renderDialogs();
      } else if (nav === 'settings') openRp('settings');
      else if (nav === 'contacts') openRp('contacts');
      else if (nav === 'profile') openRp('profile');
    });
  });

  /* Three-dot overflow menu */
  $('menuBtn').addEventListener('click', openTopMenu);
  $('drawerOverlay').addEventListener('click', closeDrawer);

  /* Right panel */
  $('rpClose').addEventListener('click', () => { $('rp').classList.remove('open'); qA('.sb-nav-btn').forEach(b => b.classList.toggle('on', b.dataset.nav === 'chats')); });
  $('chatInfoBtn').addEventListener('click', () => openRp('info'));

  /* Header action btns */
  $('callBtn').addEventListener('click', () => toast('📞 Voice calls are not supported in web client'));
  $('videoBtn').addEventListener('click', () => toast('📹 Video calls are not supported in web client'));
  $('chatMoreBtn').addEventListener('click', e => {
    const ctx = $('ctxMenu');
    ctx.innerHTML = `
      <button class="ctx-item" onclick="toast('📌 Pin chat');hideCtx()"><span class="ci-ic">📌</span>Pin Chat</button>
      <button class="ctx-item" onclick="toast('🔕 Muted');hideCtx()"><span class="ci-ic">🔕</span>Mute</button>
      <button class="ctx-item" onclick="openRp('info');hideCtx()"><span class="ci-ic">ℹ️</span>Info</button>
      <button class="ctx-item" onclick="openRp('backup');hideCtx()"><span class="ci-ic">💾</span>Backup This Chat</button>
      <div class="ctx-sep"></div>
      <button class="ctx-item danger" onclick="toast('🗑️ Not supported');hideCtx()"><span class="ci-ic">🗑️</span>Delete Chat</button>`;
    posCtx(ctx, e);
  });

  /* Search */
  $('searchInput').addEventListener('input', e => {
    S.search = e.target.value;
    $('searchClear').classList.toggle('hidden', !S.search);
    renderDialogs();
  });
  $('searchClear').addEventListener('click', () => {
    $('searchInput').value = '';
    S.search = '';
    $('searchClear').classList.add('hidden');
    renderDialogs();
  });

  /* Filter pills */
  $('filtersBar').addEventListener('click', e => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    qA('.pill').forEach(p => p.classList.remove('on'));
    btn.classList.add('on');
    S.filter = btn.dataset.f;
    renderDialogs();
  });

  /* Emoji */
  $('emojiBtn').addEventListener('click', e => {
    e.stopPropagation();
    const panel = $('emojiPanel');
    if (panel.classList.contains('hidden')) showEmojiPanel();
    else hideEmojiPanel();
  });

  /* Attach */
  $('attachBtn').addEventListener('click', e => {
    e.stopPropagation();
    const menu = $('attachMenu');
    if (menu.classList.contains('hidden')) showAttachMenu();
    else hideAttach();
  });

  /* Reply close */
  $('replyClose').addEventListener('click', cancelReply);

  /* Context menu overlay */
  $('ctxOverlay').addEventListener('click', hideCtx);

  /* Modal overlay */
  $('modalOverlay').addEventListener('click', closeModal);

  /* Close panels on outside click */
  document.addEventListener('click', e => {
    if (!$('emojiPanel')?.contains(e.target) && e.target.id !== 'emojiBtn') hideEmojiPanel();
    if (!$('attachMenu')?.contains(e.target) && e.target.id !== 'attachBtn') hideAttach();
  });

  /* ESC key */
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      hideCtx(); hideEmojiPanel(); hideAttach(); closeModal();
      $('rp').classList.remove('open');
    }
  });

  /* Search in chat */
  $('searchChatBtn').addEventListener('click', () => toast('🔍 In-chat search coming soon'));
}

/* ════════════════════════════════════════════════════════
   MISC ACTIONS
════════════════════════════════════════════════════════ */
function copySession() {
  if (S.session) navigator.clipboard.writeText(S.session)
    .then(()=>toast('📋 Session string copied'))
    .catch(()=>toast('⚠️ Copy failed'));
}

async function doLogout() {
  if (!confirm('Log out of Zgram?')) return;
  await api('logout', {});
  if (S.pollTimer) clearInterval(S.pollTimer);
  localStorage.removeItem('tg_session');
  localStorage.removeItem('tg_user');
  S.session = null; S.user = null; S.dialogs = []; S.messages = {};
  buildLogin();
}

/* ════════════════════════════════════════════════════════
   LOGIN SCREEN
════════════════════════════════════════════════════════ */
function buildLogin() {
  document.body.innerHTML = `
<div id="loginWrap">
  <div class="login-card">
    <div class="login-top">
      <span class="login-logo">⚡</span>
      <div class="login-title">Zgram</div>
      <div class="login-sub">Real Telegram Client · t.me/zanshin_channel</div>
    </div>
    <div class="login-body">
      <div class="src-tabs">
        <button class="src-tab active" data-src="paste" onclick="switchSrc(this)">✏️ Paste</button>
        <button class="src-tab" data-src="file" onclick="switchSrc(this)">📂 File</button>
      </div>

      <div id="src-paste" class="src-panel active">
        <label class="lbl">Session String</label>
        <textarea id="sessIn" class="inp" rows="4"
          placeholder="Pyrogram:  BQA...&#10;Telethon:  1ApW...&#10;GramJS:    1Bk5...&#10;&#10;All formats are auto-detected"
          oninput="onSessInput(this.value)"></textarea>
        <div id="typeHint" class="type-hint"></div>
      </div>

      <div id="src-file" class="src-panel">
        <div class="file-info-box">
          Supports: <strong>.session</strong> (SQLite — Telethon/Pyrogram) and <strong>.txt / .env</strong>
        </div>
        <div class="file-drop" id="fileDrop" onclick="document.getElementById('fi').click()">
          <div class="di">📂</div>
          <div>Drop your session file here or click to browse</div>
          <div style="font-size:11px;margin-top:4px;opacity:.4">.session · .txt · .env</div>
        </div>
        <input type="file" id="fi" accept=".session,.txt,.env" style="display:none"/>
        <div class="file-loaded hidden" id="fl">
          <span>✅</span>
          <span class="fn" id="fn"></span>
          <button onclick="clearFile()" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:16px;padding:0">✕</button>
        </div>
        <div id="fileHint" class="type-hint"></div>
      </div>

      <button class="btn btn-blue" id="loginBtn" onclick="doLogin()">🔐 Sign In to Telegram</button>

      <div class="info-box">
        ℹ️ Your session string gives access to your Telegram account. It stays on your device and is never shared with anyone.
      </div>
      <div class="warn-box">⚠️ Never share your session string. It provides full account access.</div>

      <div id="ldr" class="ldr hidden">
        <div class="spin"></div>
        <span id="ldrTxt">Connecting…</span>
      </div>
      <div id="errBox" class="err-box hidden"></div>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>`;

  /* File drag & drop */
  const drop = $('fileDrop'), fi = $('fi');
  if (drop && fi) {
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); handleFile(e.dataTransfer.files[0]); });
    fi.addEventListener('change', e => handleFile(e.target.files[0]));
  }
}

function onSessInput(val) {
  const h = $('typeHint'); if (!h) return;
  if (!val.trim()) { h.textContent = ''; return; }
  const t = detectLocal(val);
  h.style.color = t==='Unknown' ? 'rgba(245,158,11,.8)' : 'rgba(42,171,238,.9)';
  h.textContent  = t==='Unknown' ? '⚠️ Unknown format' : `✅ Detected: ${t}`;
}

function switchSrc(btn) {
  qA('.src-tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  qA('.src-panel').forEach(p => p.classList.remove('active'));
  $('src-' + btn.dataset.src)?.classList.add('active');
}

function handleFile(file) {
  if (!file) return;
  const isSQLite = file.name.endsWith('.session');
  const reader   = new FileReader();
  reader.onload  = async e => {
    const h = $('fileHint');
    if (isSQLite) {
      if (h) { h.style.color='rgba(255,255,255,.5)'; h.textContent='⏳ Reading SQLite file…'; }
      const base64 = btoa(String.fromCharCode(...new Uint8Array(e.target.result)));
      try {
        const res = await fetch(API_BASE + '/api/read-session-file', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ fileBase64: base64 }),
        }).then(r=>r.json());
        if (res.error) { if(h){h.style.color='rgba(239,68,68,.8)';h.textContent='❌ '+res.error;} return; }
        $('fileDrop').dataset.sess = res.sessionString;
        $('fn').textContent = file.name + ' (' + res.type + ')';
        $('fl').classList.remove('hidden');
        $('fileDrop').style.display = 'none';
        if (h) { h.style.color='rgba(42,171,238,.9)'; h.textContent='✅ SQLite read — Format: '+res.type; }
      } catch(err) {
        if (h) { h.style.color='rgba(239,68,68,.8)'; h.textContent='❌ Server error'; }
      }
    } else {
      const content = (typeof e.target.result==='string' ? e.target.result : new TextDecoder().decode(e.target.result)).trim();
      const m = content.match(/(?:SESSION|STRING|SESSION_STRING)[^\n=]*=\s*["']?([A-Za-z0-9+\/=_\-]{20,})["']?/i);
      const sess = m ? m[1] : content.replace(/\s+/g,'');
      $('fileDrop').dataset.sess = sess;
      $('fn').textContent = file.name;
      $('fl').classList.remove('hidden');
      $('fileDrop').style.display = 'none';
      onSessInput(sess);
      if (h) h.textContent = $('typeHint')?.textContent || '';
    }
  };
  if (isSQLite) reader.readAsArrayBuffer(file);
  else reader.readAsText(file);
}

function clearFile() {
  $('fileDrop').dataset.sess = '';
  $('fl').classList.add('hidden');
  $('fileDrop').style.display = '';
  $('fi').value = '';
  const h = $('fileHint'); if (h) h.textContent = '';
}

async function doLogin() {
  const tab  = qA('.src-tab').length && q('.src-tab.active')?.dataset.src;
  let sess = tab==='paste' ? ($('sessIn')?.value||'').trim() : ($('fileDrop')?.dataset.sess||'').trim();

  if (!sess)         { showErr('Please enter your session string.'); return; }
  if (sess.length<20){ showErr('Session string is too short. Please verify it is correct.'); return; }

  clearErr();
  const localType = detectLocal(sess);
  showLdr(`Connecting (${localType})…`);
  $('loginBtn').disabled = true;

  try {
    const res = await fetch(API_BASE + '/api/login', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ sessionString: sess }),
    }).then(r=>r.json());

    if (res.error) {
      hideLdr(); $('loginBtn').disabled = false;
      showErr('❌ ' + res.error + (res.hint ? '\n\n💡 ' + res.hint : ''));
      return;
    }

    S.session = sess;
    S.user    = res.user;
    S.sessionLabel = res.sessionType || localType || 'Session';
    localStorage.setItem('tg_session', sess);
    localStorage.setItem('tg_user',    JSON.stringify(S.user));
    localStorage.setItem('zg_session_label', S.sessionLabel);
    hideLdr();
    initApp();

  } catch(err) {
    hideLdr(); $('loginBtn').disabled = false;
    showErr('❌ Network error: ' + err.message);
  }
}

function showLdr(t) { $('ldrTxt').textContent=t; $('ldr').classList.remove('hidden'); }
function hideLdr()  { $('ldr').classList.add('hidden'); }
function showErr(m) { const e=$('errBox'); e.style.whiteSpace='pre-line'; e.textContent=m; e.classList.remove('hidden'); }
function clearErr() { $('errBox').classList.add('hidden'); }

/* ════════════════════════════════════════════════════════
   ENTRY POINT
════════════════════════════════════════════════════════ */
(async function main() {
  const savedSess = localStorage.getItem('tg_session');
  const savedUser = localStorage.getItem('tg_user');

  if (savedSess && savedUser) {
    S.session = savedSess;
    try { S.user = JSON.parse(savedUser); } catch(_) {}

    document.body.innerHTML = `
      <div class="loading-screen">
        <div class="ls-logo">⚡</div>
        <div class="ls-title">Zgram</div>
        <div class="spin2"></div>
        <div class="ls-sub">Loading your account…</div>
      </div>
      <div class="toast" id="toast"></div>`;

    try {
      const v = await fetch(API_BASE + '/api/me', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ sessionString: savedSess }),
      }).then(r=>r.json());

      if (v.error) {
        localStorage.removeItem('tg_session');
        localStorage.removeItem('tg_user');
        buildLogin();
      } else {
        S.user = v.user;
        initApp();
      }
    } catch(_) {
      localStorage.removeItem('tg_session');
      localStorage.removeItem('tg_user');
      buildLogin();
    }
  } else {
    buildLogin();
  }
})();

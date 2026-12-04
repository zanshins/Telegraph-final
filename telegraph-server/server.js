const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');
const os      = require('os');
const { TelegramClient } = require('telegram');
const { StringSession }  = require('telegram/sessions');

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const API_ID   = parseInt(process.env.API_ID   || '2040');
const API_HASH = process.env.API_HASH           || 'b18441a1ff607e10a989891a5462e627';

const sessions = new Map();

/* ══════════════════════════════════════════
   SQLite SESSION FILE READER
   فایل .session از Telethon یا Pyrogram
   یه SQLite database هست با جدول sessions
══════════════════════════════════════════ */
function readSQLiteSession(fileBuffer) {
  // بررسی magic bytes — SQLite همیشه با "SQLite format 3" شروع میکنه
  const magic = fileBuffer.slice(0, 16).toString('ascii');
  if (!magic.startsWith('SQLite format 3')) {
    throw new Error('Not a SQLite file');
  }

  try {
    // better-sqlite3 رو لود کن
    const Database = require('better-sqlite3');

    // فایل رو روی دیسک موقت بنویس
    const tmpPath = path.join(os.tmpdir(), `tg_session_${Date.now()}.session`);
    fs.writeFileSync(tmpPath, fileBuffer);

    try {
      const db = new Database(tmpPath, { readonly: true });

      // تشخیص نوع — Telethon یا Pyrogram
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);

      let sessionString = null;

      if (tables.includes('sessions')) {
        // Telethon: جدول sessions شامل dc_id, server_address, port, auth_key
        try {
          const row = db.prepare('SELECT dc_id, server_address, port, auth_key FROM sessions LIMIT 1').get();
          if (row) {
            sessionString = buildTelethonString(row.dc_id, row.server_address, row.port, Buffer.from(row.auth_key));
          }
        } catch (_) {}

        // Pyrogram: جدول sessions شامل dc_id, api_id, test_mode, auth_key, user_id, is_bot
        if (!sessionString) {
          try {
            const row = db.prepare('SELECT dc_id, api_id, test_mode, auth_key, user_id, is_bot FROM sessions LIMIT 1').get();
            if (row && row.user_id) {
              sessionString = buildPyrogramString(row.dc_id, row.api_id, row.test_mode, Buffer.from(row.auth_key), row.user_id, row.is_bot);
            }
          } catch (_) {}
        }
      }

      db.close();
      fs.unlinkSync(tmpPath);

      if (!sessionString) throw new Error('Could not extract session from SQLite');
      return { sessionString, source: 'sqlite' };

    } catch (e) {
      try { fs.unlinkSync(tmpPath); } catch (_) {}
      throw e;
    }

  } catch (e) {
    if (e.message.includes("Cannot find module 'better-sqlite3')")) {
      throw new Error('SQLite support not installed. Run: npm install better-sqlite3');
    }
    throw e;
  }
}

// Telethon string builder: "1" + base64url(dc[1] + ip_bytes[4] + port[2 BE] + authkey[256])
function buildTelethonString(dcId, serverAddr, port, authKey) {
  const ipBuf = Buffer.alloc(4);
  const parts  = serverAddr.split('.');
  for (let i = 0; i < 4; i++) ipBuf[i] = parseInt(parts[i]);

  const portBuf = Buffer.alloc(2);
  portBuf.writeUInt16BE(port);

  const payload = Buffer.concat([Buffer.from([dcId]), ipBuf, portBuf, authKey.slice(0, 256)]);
  return '1' + payload.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// Pyrogram string builder: base64url(dc[1] + api_id[4 BE] + test[1] + authkey[256] + user_id[8 BE] + is_bot[1])
function buildPyrogramString(dcId, apiId, testMode, authKey, userId, isBot) {
  const buf = Buffer.alloc(271);
  buf[0] = dcId;
  buf.writeUInt32BE(apiId || API_ID, 1);
  buf[5] = testMode ? 1 : 0;
  authKey.copy(buf, 6, 0, 256);
  buf.writeBigUInt64BE(BigInt(userId || 0), 262);
  buf[270] = isBot ? 1 : 0;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/* ══════════════════════════════════════════
   SESSION TYPE DETECTOR
══════════════════════════════════════════ */
function detectSessionType(s) {
  s = s.trim();
  if (s.startsWith('1BvE')) return 'mtcute';
  if (s.startsWith('1')) {
    const payload = s.slice(1);
    if (payload.includes('+') || payload.includes('/')) return 'gramjs';
    return 'telethon';
  }
  try {
    const b64  = s.replace(/-/g, '+').replace(/_/g, '/');
    const len  = Buffer.from(b64, 'base64').length;
    if (len === 271) return 'pyrogram';
  } catch (_) {}
  return 'unknown';
}

/* ══════════════════════════════════════════
   SESSION CONVERTER → GramJS format
══════════════════════════════════════════ */
function convertToGramJS(raw) {
  const s    = raw.trim();
  const type = detectSessionType(s);

  if (type === 'gramjs') return { session: s, type };

  if (type === 'telethon') {
    try {
      const payload = s.slice(1);
      const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
      const buf = Buffer.from(b64, 'base64');

      const dc = buf[0];
      let ipBytes, port, authKey;

      if (buf.length === 1 + 4 + 2 + 256) {          // IPv4
        ipBytes = buf.slice(1, 5); port = buf.readUInt16BE(5); authKey = buf.slice(7);
      } else if (buf.length === 1 + 16 + 2 + 256) {   // IPv6
        ipBytes = buf.slice(1, 17); port = buf.readUInt16BE(17); authKey = buf.slice(19);
      } else if (buf.length >= 267) {                   // legacy (با api_id)
        ipBytes = buf.slice(1, 5); port = buf.readUInt16BE(5); authKey = buf.slice(11);
      } else {
        throw new Error(`Unexpected Telethon length: ${buf.length}`);
      }

      const ipStr   = Array.from(ipBytes).join('.');
      const addrBuf = Buffer.from(ipStr, 'ascii');
      const addrLen = Buffer.alloc(2); addrLen.writeUInt16BE(addrBuf.length);
      const portBuf = Buffer.alloc(2); portBuf.writeUInt16BE(port);

      const gramBuf = Buffer.concat([Buffer.from([dc]), addrLen, addrBuf, portBuf, authKey.slice(0, 256)]);
      return { session: '1' + gramBuf.toString('base64'), type: 'telethon→gramjs' };
    } catch (e) {
      console.log('Telethon convert warn:', e.message);
      return { session: s, type: 'telethon-raw' };
    }
  }

  if (type === 'pyrogram') {
    try {
      const b64     = s.replace(/-/g, '+').replace(/_/g, '/');
      const buf     = Buffer.from(b64, 'base64');
      const dc      = buf[0];
      const authKey = buf.slice(6, 262);
      const DC_IPS  = { 1:'149.154.175.53', 2:'149.154.167.51', 3:'149.154.175.100', 4:'149.154.167.91', 5:'91.108.56.130' };
      const ip      = DC_IPS[dc] || DC_IPS[2];
      const addrBuf = Buffer.from(ip, 'ascii');
      const addrLen = Buffer.alloc(2); addrLen.writeUInt16BE(addrBuf.length);
      const portBuf = Buffer.alloc(2); portBuf.writeUInt16BE(443);
      const gramBuf = Buffer.concat([Buffer.from([dc]), addrLen, addrBuf, portBuf, authKey]);
      return { session: '1' + gramBuf.toString('base64'), type: 'pyrogram→gramjs' };
    } catch (e) {
      console.log('Pyrogram convert warn:', e.message);
      return { session: s, type: 'pyrogram-raw' };
    }
  }

  return { session: s, type };
}

/* ══════════════════════════════════════════
   CLIENT MANAGER
══════════════════════════════════════════ */
async function getClient(rawSession) {
  const key = rawSession.trim();
  if (sessions.has(key)) {
    const c = sessions.get(key);
    if (c.connected) return c;
    try { await c.connect(); return c; } catch (_) {}
  }
  const { session: converted, type } = convertToGramJS(key);
  console.log(`Session type: ${type}`);
  const client = new TelegramClient(new StringSession(converted), API_ID, API_HASH, {
    connectionRetries: 5, retryDelay: 1000, autoReconnect: true, useWSS: false,
  });
  await client.connect();
  sessions.set(key, client);
  return client;
}

/* ══════════════════════════════════════════
   API — FILE UPLOAD (SQLite .session)
══════════════════════════════════════════ */
// آپلود فایل .session به عنوان base64
app.post('/api/read-session-file', async (req, res) => {
  const { fileBase64 } = req.body;
  if (!fileBase64) return res.status(400).json({ error: 'No file data' });

  try {
    const buf = Buffer.from(fileBase64, 'base64');

    // چک کن آیا SQLite هست
    const magic = buf.slice(0, 16).toString('ascii');
    if (magic.startsWith('SQLite format 3')) {
      // SQLite .session file
      const { sessionString } = readSQLiteSession(buf);
      const type = detectSessionType(sessionString);
      return res.json({ sessionString, type, source: 'sqlite-file' });
    }

    // اگه text بود (یعنی session string داخل فایل txt)
    const text = buf.toString('utf8').trim();
    // از env format هم استخراج کن
    const m = text.match(/(?:SESSION|STRING|SESSION_STRING)[^\n=]*=\s*["']?([A-Za-z0-9+\/=_\-]{20,})["']?/i);
    const sessionString = m ? m[1] : text.replace(/\s+/g, '');
    const type = detectSessionType(sessionString);
    return res.json({ sessionString, type, source: 'text-file' });

  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════
   API — LOGIN
══════════════════════════════════════════ */
app.post('/api/login', async (req, res) => {
  const { sessionString } = req.body;
  if (!sessionString?.trim()) return res.status(400).json({ error: 'Session string is required' });

  const raw  = sessionString.trim();
  const type = detectSessionType(raw);
  console.log(`Login — type: ${type}, length: ${raw.length}`);

  try {
    const client = await getClient(raw);
    const me     = await client.getMe();
    res.json({
      success: true, sessionType: type,
      user: { id: me.id?.toString()||'', firstName: me.firstName||'', lastName: me.lastName||'', username: me.username||'', phone: me.phone||'' },
    });
  } catch (err) {
    console.error('Login error:', err.message);
    sessions.delete(raw);
    res.status(401).json({
      error: `${err.message}`,
      sessionType: type,
      hint: type === 'unknown'
        ? 'فرمت session شناخته نشد. باید از Pyrogram، Telethon یا GramJS باشه.'
        : `فرمت ${type} تشخیص داده شد ولی اتصال ناموفق بود. شاید session منقضی شده.`,
    });
  }
});

app.post('/api/me', async (req, res) => {
  try {
    const client = await getClient(req.body.sessionString);
    const me = await client.getMe();
    res.json({ user: { id: me.id?.toString(), firstName: me.firstName, lastName: me.lastName, username: me.username, phone: me.phone } });
  } catch (err) { res.status(401).json({ error: err.message }); }
});

app.post('/api/dialogs', async (req, res) => {
  try {
    const client  = await getClient(req.body.sessionString);
    const dialogs = await client.getDialogs({ limit: req.body.limit || 50 });
    res.json({ dialogs: dialogs.map(d => ({
      id: d.id?.toString(), name: d.title || d.name || 'Unknown',
      type: d.isChannel ? 'channel' : d.isGroup ? 'group' : d.entity?.bot ? 'bot' : 'user',
      unreadCount: d.unreadCount || 0, message: d.message?.message?.slice(0,100) || '',
      date: d.message?.date || 0, pinned: d.pinned || false,
    })) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/messages', async (req, res) => {
  try {
    const client = await getClient(req.body.sessionString);
    const msgs   = await client.getMessages(req.body.chatId, { limit: req.body.limit||50, offsetId: req.body.offsetId||0 });
    res.json({ messages: msgs.map(m => ({
      id: m.id, text: m.message||'', date: m.date, out: m.out||false,
      senderName: m.sender?.firstName || m.sender?.title || m.sender?.username || '',
      replyToMsgId: m.replyTo?.replyToMsgId || null,
    })).reverse() });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/send', async (req, res) => {
  const { sessionString, chatId, text, replyToId } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'Empty message' });
  try {
    const client = await getClient(sessionString);
    const msg    = await client.sendMessage(chatId, { message: text.trim(), replyTo: replyToId||undefined });
    res.json({ success: true, message: { id: msg.id, text: msg.message, date: msg.date, out: true } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/logout', async (req, res) => {
  try {
    const key = req.body.sessionString?.trim();
    if (key && sessions.has(key)) { await sessions.get(key).disconnect(); sessions.delete(key); }
  } catch (_) {}
  res.json({ success: true });
});

app.get('/health', (_, res) => res.json({ status: 'ok', sessions: sessions.size }));
app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`Telegraph on port ${PORT}`));

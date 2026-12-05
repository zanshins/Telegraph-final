'use strict';
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const { TelegramClient, Api } = require('telegram');
const { StringSession }  = require('telegram/sessions');
const { parseSQLiteSessionFile, toTelethonString, toPyrogramString, DC_IPS } = require('./sqlite_parser');

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const API_ID   = parseInt(process.env.API_ID   || '2040');
const API_HASH = process.env.API_HASH           || 'b18441a1ff607e10a989891a5462e627';
const clients  = new Map(); // sessionKey → TelegramClient

/* ══════════════════════════════════════
   SESSION TYPE DETECTOR
══════════════════════════════════════ */
function detectType(s) {
  s = (s || '').trim();
  if (!s) return 'empty';
  if (s.startsWith('1BvE'))  return 'mtcute';
  if (s.startsWith('1')) {
    const payload = s.slice(1);
    return (payload.includes('+') || payload.includes('/')) ? 'gramjs' : 'telethon';
  }
  try {
    const decoded = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (decoded.length === 271) return 'pyrogram';
  } catch (_) {}
  return 'unknown';
}

/* ══════════════════════════════════════
   SESSION CONVERTER → GramJS format
   GramJS: "1" + base64std(dc[1]+addrlen[2]+addr+port[2]+authkey[256])
══════════════════════════════════════ */
function convertToGramJS(raw) {
  const s    = raw.trim();
  const type = detectType(s);

  if (type === 'gramjs') return { session: s, type };

  if (type === 'telethon') {
    try {
      const payload = s.slice(1).replace(/-/g, '+').replace(/_/g, '/');
      const buf     = Buffer.from(payload, 'base64');
      const dc      = buf[0];
      let ipBytes, port, authKey;

      // Telethon stores: dc[1] + ip[4 or 16] + port[2 BE] + authkey[256]
      // (old versions also had api_id[4] between port and authkey → len 267+)
      if (buf.length === 263) {
        // exact: 1+4+2+256
        ipBytes = buf.slice(1, 5); port = buf.readUInt16BE(5); authKey = buf.slice(7, 263);
      } else if (buf.length === 275) {
        // IPv6: 1+16+2+256
        ipBytes = buf.slice(1, 17); port = buf.readUInt16BE(17); authKey = buf.slice(19, 275);
      } else if (buf.length >= 267) {
        // legacy with api_id: 1+4+2+4+256
        ipBytes = buf.slice(1, 5); port = buf.readUInt16BE(5); authKey = buf.slice(11, 267);
      } else {
        throw new Error(`Unexpected Telethon payload length: ${buf.length}`);
      }

      const ipStr   = Array.from(ipBytes).join('.');
      const addrBuf = Buffer.from(ipStr, 'ascii');
      const aLen    = Buffer.alloc(2); aLen.writeUInt16BE(addrBuf.length);
      const pBuf    = Buffer.alloc(2); pBuf.writeUInt16BE(port);
      const out     = Buffer.concat([Buffer.from([dc]), aLen, addrBuf, pBuf, authKey.slice(0, 256)]);
      return { session: '1' + out.toString('base64'), type: 'telethon→gramjs' };
    } catch (e) {
      console.warn('Telethon→GramJS conversion warning:', e.message);
      return { session: s, type: 'telethon-raw' };
    }
  }

  if (type === 'pyrogram') {
    try {
      const buf     = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
      const dc      = buf[0];
      const authKey = buf.slice(6, 262);
      const ip      = DC_IPS[dc] || DC_IPS[2];
      const addrBuf = Buffer.from(ip, 'ascii');
      const aLen    = Buffer.alloc(2); aLen.writeUInt16BE(addrBuf.length);
      const pBuf    = Buffer.alloc(2); pBuf.writeUInt16BE(443);
      const out     = Buffer.concat([Buffer.from([dc]), aLen, addrBuf, pBuf, authKey]);
      return { session: '1' + out.toString('base64'), type: 'pyrogram→gramjs' };
    } catch (e) {
      console.warn('Pyrogram→GramJS conversion warning:', e.message);
      return { session: s, type: 'pyrogram-raw' };
    }
  }

  return { session: s, type };
}

/* ══════════════════════════════════════
   CLIENT MANAGER
══════════════════════════════════════ */
async function getClient(rawSession) {
  const key = rawSession.trim();
  if (clients.has(key)) {
    const c = clients.get(key);
    if (c.connected) return c;
    try { await c.connect(); return c; } catch (_) {}
  }
  const { session, type } = convertToGramJS(key);
  console.log(`[Zgram] Connecting — session type: ${type}`);
  const client = new TelegramClient(
    new StringSession(session), API_ID, API_HASH,
    { connectionRetries: 5, retryDelay: 1000, autoReconnect: true, useWSS: false }
  );
  await client.connect();
  clients.set(key, client);
  return client;
}

/* ══════════════════════════════════════
   READ SESSION FILE  (SQLite or plain text)
══════════════════════════════════════ */
app.post('/api/read-session-file', (req, res) => {
  const { fileBase64 } = req.body;
  if (!fileBase64) return res.status(400).json({ error: 'No file data provided' });

  try {
    const buf   = Buffer.from(fileBase64, 'base64');
    const magic = buf.slice(0, 16).toString('binary');

    if (magic === 'SQLite format 3\0') {
      // ── SQLite .session file ──────────────────────────────────────
      const parsed = parseSQLiteSessionFile(buf);
      let sessionString;

      if (parsed.type === 'telethon') {
        sessionString = toTelethonString(parsed);
        console.log(`[Zgram] Read Telethon SQLite — DC${parsed.dcId} ${parsed.serverAddr}:${parsed.port}`);
      } else {
        sessionString = toPyrogramString(parsed);
        console.log(`[Zgram] Read Pyrogram SQLite — DC${parsed.dcId} uid:${parsed.userId}`);
      }

      return res.json({ sessionString, type: parsed.type, source: 'sqlite' });
    }

    // ── Plain text file (.txt / .env) ─────────────────────────────
    const text = buf.toString('utf8').trim();
    // Try to extract from env-style "SESSION=..." line
    const m    = text.match(/(?:SESSION|STRING|SESSION_STRING)[^\n=]*=\s*["']?([A-Za-z0-9+\/=_\-]{20,})["']?/i);
    const sess = m ? m[1] : text.replace(/\s+/g, '');
    return res.json({ sessionString: sess, type: detectType(sess), source: 'text' });

  } catch (e) {
    console.error('[Zgram] read-session-file error:', e.message);
    res.status(400).json({ error: e.message });
  }
});

/* ══════════════════════════════════════
   LOGIN
══════════════════════════════════════ */
app.post('/api/login', async (req, res) => {
  const { sessionString } = req.body;
  if (!sessionString?.trim()) return res.status(400).json({ error: 'Session string is required' });

  const raw  = sessionString.trim();
  const type = detectType(raw);
  console.log(`[Zgram] Login attempt — type:${type} length:${raw.length}`);

  try {
    const client = await getClient(raw);
    const me     = await client.getMe();
    res.json({
      success: true, sessionType: type,
      user: {
        id:        me.id?.toString()  || '',
        firstName: me.firstName       || '',
        lastName:  me.lastName        || '',
        username:  me.username        || '',
        phone:     me.phone           || '',
      },
    });
  } catch (err) {
    console.error('[Zgram] Login error:', err.message);
    clients.delete(raw);
    res.status(401).json({
      error: err.message,
      sessionType: type,
      hint: type === 'unknown'
        ? 'فرمت session شناخته نشد. باید از Pyrogram، Telethon یا GramJS باشه.'
        : `فرمت ${type} تشخیص داده شد ولی اتصال ناموفق بود — شاید session منقضی شده.`,
    });
  }
});

/* ══════════════════════════════════════
   ME / DIALOGS / MESSAGES / SEND / LOGOUT
══════════════════════════════════════ */
app.post('/api/me', async (req, res) => {
  try {
    const c  = await getClient(req.body.sessionString);
    const me = await c.getMe();
    res.json({ user: { id: me.id?.toString(), firstName: me.firstName, lastName: me.lastName, username: me.username, phone: me.phone } });
  } catch (e) { res.status(401).json({ error: e.message }); }
});

app.post('/api/dialogs', async (req, res) => {
  try {
    const c = await getClient(req.body.sessionString);
    const d = await c.getDialogs({ limit: req.body.limit || 50 });
    res.json({
      dialogs: d.map(x => ({
        id:          x.id?.toString(),
        name:        x.title || x.name || 'Unknown',
        type:        x.isChannel ? 'channel' : x.isGroup ? 'group' : x.entity?.bot ? 'bot' : 'user',
        unreadCount: x.unreadCount || 0,
        message:     x.message?.message?.slice(0, 100) || '',
        date:        x.message?.date || 0,
        pinned:      x.pinned || false,
      })),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/messages', async (req, res) => {
  try {
    const c = await getClient(req.body.sessionString);
    const m = await c.getMessages(req.body.chatId, { limit: req.body.limit || 50, offsetId: req.body.offsetId || 0 });
    res.json({
      messages: m.map(x => ({
        id:           x.id,
        text:         x.message || '',
        date:         x.date,
        out:          x.out || false,
        senderName:   x.sender?.firstName || x.sender?.title || x.sender?.username || '',
        replyToMsgId: x.replyTo?.replyToMsgId || null,
      })).reverse(),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/send', async (req, res) => {
  const { sessionString, chatId, text, replyToId } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'Empty message' });
  try {
    const c = await getClient(sessionString);
    const m = await c.sendMessage(chatId, { message: text.trim(), replyTo: replyToId || undefined });
    res.json({ success: true, message: { id: m.id, text: m.message, date: m.date, out: true } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ══════════════════════════════════════
   CONTACTS
══════════════════════════════════════ */
app.post('/api/contacts', async (req, res) => {
  try {
    const c = await getClient(req.body.sessionString);
    const r = await c.invoke(new Api.contacts.GetContacts({ hash: BigInt(0) }));
    const users = r.users || [];
    res.json({
      contacts: users
        .filter(u => u.className === 'User')
        .map(u => ({
          id:        u.id?.toString(),
          firstName: u.firstName || '',
          lastName:  u.lastName  || '',
          username:  u.username || '',
          phone:     u.phone     || '',
          premium:   !!u.premium,
          mutual:    !!u.mutualContact,
          bot:       !!u.bot,
        })),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ══════════════════════════════════════
   ACTIVE SESSIONS (DEVICES)
══════════════════════════════════════ */
app.post('/api/sessions', async (req, res) => {
  try {
    const c = await getClient(req.body.sessionString);
    const r = await c.invoke(new Api.account.GetAuthorizations({}));
    res.json({
      sessions: (r.authorizations || []).map(a => ({
        hash:         a.hash?.toString(),
        current:      !!a.current,
        officialApp:  !!a.officialApp,
        appName:      a.appName      || '',
        appVersion:   a.appVersion   || '',
        deviceModel:  a.deviceModel  || '',
        platform:     a.platform     || '',
        systemVersion:a.systemVersion|| '',
        ip:           a.ip           || '',
        country:      a.country      || '',
        region:       a.region       || '',
        dateCreated:  a.dateCreated  || 0,
        dateActive:   a.dateActive   || 0,
      })),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/sessions/terminate', async (req, res) => {
  try {
    const { sessionString, hash } = req.body;
    if (!hash) return res.status(400).json({ error: 'hash الزامی است' });
    const c = await getClient(sessionString);
    await c.invoke(new Api.account.ResetAuthorization({ hash: BigInt(hash) }));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/logout', async (req, res) => {
  const key = req.body.sessionString?.trim();
  try {
    if (key && clients.has(key)) { await clients.get(key).disconnect(); clients.delete(key); }
  } catch (_) {}
  res.json({ success: true });
});

app.get('/health', (_, res) => res.json({ status: 'ok', clients: clients.size }));
app.get('*',       (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`[Zgram] Running on port ${PORT}`));

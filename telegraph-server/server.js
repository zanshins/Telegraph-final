const express = require('express');
const cors = require('cors');
const path = require('path');
const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const API_ID = parseInt(process.env.API_ID || '2040');
const API_HASH = process.env.API_HASH || 'b18441a1ff607e10a989891a5462e627';

const sessions = new Map(); // sessionString → TelegramClient

async function getClient(sessionString) {
  if (sessions.has(sessionString)) {
    const client = sessions.get(sessionString);
    if (client.connected) return client;
    await client.connect();
    return client;
  }
  const client = new TelegramClient(
    new StringSession(sessionString),
    API_ID, API_HASH,
    { connectionRetries: 5, retryDelay: 1000, autoReconnect: true, useWSS: false }
  );
  await client.connect();
  sessions.set(sessionString, client);
  return client;
}

// ── LOGIN ──────────────────────────────
app.post('/api/login', async (req, res) => {
  const { sessionString } = req.body;
  if (!sessionString?.trim()) return res.status(400).json({ error: 'Session string is required' });
  try {
    const client = await getClient(sessionString.trim());
    const me = await client.getMe();
    res.json({
      success: true,
      user: {
        id: me.id?.toString() || '',
        firstName: me.firstName || '',
        lastName: me.lastName || '',
        username: me.username || '',
        phone: me.phone || '',
      }
    });
  } catch (err) {
    sessions.delete(sessionString);
    res.status(401).json({ error: err.message });
  }
});

// ── ME ─────────────────────────────────
app.post('/api/me', async (req, res) => {
  const { sessionString } = req.body;
  try {
    const client = await getClient(sessionString);
    const me = await client.getMe();
    res.json({ user: { id: me.id?.toString(), firstName: me.firstName, lastName: me.lastName, username: me.username, phone: me.phone } });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

// ── DIALOGS ────────────────────────────
app.post('/api/dialogs', async (req, res) => {
  const { sessionString, limit = 50 } = req.body;
  try {
    const client = await getClient(sessionString);
    const dialogs = await client.getDialogs({ limit });
    const result = dialogs.map(d => ({
      id: d.id?.toString(),
      name: d.title || d.name || 'Unknown',
      type: d.isChannel ? 'channel' : d.isGroup ? 'group' : d.entity?.bot ? 'bot' : 'user',
      unreadCount: d.unreadCount || 0,
      message: d.message?.message?.slice(0, 100) || '',
      date: d.message?.date || 0,
      pinned: d.pinned || false,
    }));
    res.json({ dialogs: result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── MESSAGES ───────────────────────────
app.post('/api/messages', async (req, res) => {
  const { sessionString, chatId, limit = 50, offsetId = 0 } = req.body;
  try {
    const client = await getClient(sessionString);
    const msgs = await client.getMessages(chatId, { limit, offsetId });
    const result = msgs.map(m => ({
      id: m.id,
      text: m.message || '',
      date: m.date,
      out: m.out || false,
      senderName: m.sender?.firstName || m.sender?.title || m.sender?.username || '',
      replyToMsgId: m.replyTo?.replyToMsgId || null,
    }));
    res.json({ messages: result.reverse() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── SEND ───────────────────────────────
app.post('/api/send', async (req, res) => {
  const { sessionString, chatId, text, replyToId } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'Empty message' });
  try {
    const client = await getClient(sessionString);
    const msg = await client.sendMessage(chatId, {
      message: text.trim(),
      replyTo: replyToId || undefined,
    });
    res.json({ success: true, message: { id: msg.id, text: msg.message, date: msg.date, out: true } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── LOGOUT ─────────────────────────────
app.post('/api/logout', async (req, res) => {
  const { sessionString } = req.body;
  try {
    if (sessions.has(sessionString)) {
      await sessions.get(sessionString).disconnect();
      sessions.delete(sessionString);
    }
  } catch (_) {}
  res.json({ success: true });
});

// ── HEALTH ─────────────────────────────
app.get('/health', (_, res) => res.json({ status: 'ok', sessions: sessions.size }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`Telegraph running on port ${PORT}`));

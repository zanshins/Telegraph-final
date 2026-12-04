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
   PURE JS SQLite PARSER (بدون هیچ dependency)
   فقط جدول sessions رو میخونه
══════════════════════════════════════════ */
function parseSQLiteSession(buf) {
  // Magic check
  if (buf.toString('ascii', 0, 16) !== 'SQLite format 3\0') {
    throw new Error('Not a valid SQLite file');
  }

  const pageSize = buf.readUInt16BE(16);
  if (pageSize < 512) throw new Error('Invalid SQLite page size');

  // page 1 = root page (offset 0)
  // B-tree header starts at offset 100 on page 1
  function readPage(pageNum) {
    const offset = (pageNum - 1) * pageSize;
    if (offset + pageSize > buf.length) throw new Error('Page out of range');
    return buf.slice(offset, offset + pageSize);
  }

  // Read varint
  function readVarint(data, pos) {
    let result = 0, shift = 0, byte;
    do {
      byte = data[pos++];
      result |= (byte & 0x7f) << shift;
      shift += 7;
    } while (byte & 0x80 && shift < 64);
    return { value: result, pos };
  }

  // Parse a leaf table page and extract all rows
  function parseLeafPage(page) {
    const rows = [];
    const headerOffset = page === buf.slice(0, pageSize) ? 100 : 0;
    const pageType = page[headerOffset];
    if (pageType !== 0x0d) return rows; // only leaf table pages

    const cellCount = page.readUInt16BE(headerOffset + 3);
    const cellContentOffset = page.readUInt16BE(headerOffset + 5) || 65536;

    for (let i = 0; i < cellCount; i++) {
      try {
        const cellPtrOffset = headerOffset + 8 + (i * 2);
        if (cellPtrOffset + 2 > page.length) break;
        const cellPtr = page.readUInt16BE(cellPtrOffset);
        if (cellPtr === 0 || cellPtr >= page.length) continue;

        let pos = cellPtr;
        const payloadSize = readVarint(page, pos);
        pos = payloadSize.pos;
        const rowid = readVarint(page, pos);
        pos = rowid.pos;

        // Parse record header
        const headerLenV = readVarint(page, pos);
        const headerLen = headerLenV.value;
        const headerEnd = pos + headerLen;
        pos = headerLenV.pos;

        const colTypes = [];
        while (pos < headerEnd) {
          const t = readVarint(page, pos);
          colTypes.push(t.value);
          pos = t.pos;
        }

        // Parse column values
        const cols = [];
        for (const type of colTypes) {
          if (pos >= page.length) break;
          if (type === 0) { cols.push(null); }
          else if (type === 1) { cols.push(page.readInt8(pos)); pos += 1; }
          else if (type === 2) { cols.push(page.readInt16BE(pos)); pos += 2; }
          else if (type === 3) { cols.push(page.readIntBE(pos, 3)); pos += 3; }
          else if (type === 4) { cols.push(page.readInt32BE(pos)); pos += 4; }
          else if (type === 5) { cols.push(page.readIntBE(pos, 6)); pos += 6; }
          else if (type === 6) { cols.push(Number(buf.readBigInt64BE(pos))); pos += 8; }
          else if (type === 7) { cols.push(page.readDoubleBE(pos)); pos += 8; }
          else if (type === 8) { cols.push(0); }
          else if (type === 9) { cols.push(1); }
          else if (type >= 12 && type % 2 === 0) {
            const len = (type - 12) / 2;
            cols.push(page.slice(pos, pos + len)); pos += len;
          } else if (type >= 13 && type % 2 === 1) {
            const len = (type - 13) / 2;
            cols.push(page.slice(pos, pos + len).toString('utf8')); pos += len;
          } else { cols.push(null); }
        }
        rows.push(cols);
      } catch (_) {}
    }
    return rows;
  }

  // Find sessions table root page via sqlite_master (page 1)
  const page1 = readPage(1);
  const masterRows = parseLeafPage(page1);

  let sessionsRootPage = null;
  for (const row of masterRows) {
    // sqlite_master: type, name, tbl_name, rootpage, sql
    if (row[1] === 'sessions' || row[2] === 'sessions') {
      sessionsRootPage = row[3];
      break;
    }
  }

  if (!sessionsRootPage) {
    // Try page 2 directly (common for simple DBs)
    sessionsRootPage = 2;
  }

  const sessPage = readPage(sessionsRootPage);
  const sessRows = parseLeafPage(sessPage);

  if (!sessRows.length) throw new Error('No rows found in sessions table');

  // Try to identify Telethon vs Pyrogram by column count/types
  const row = sessRows[0];

  // Telethon sessions: dc_id(int), server_address(text), port(int), auth_key(blob), takeout_id
  // Pyrogram sessions: dc_id(int), api_id(int), test_mode(int), auth_key(blob), user_id(int), is_bot(int)

  for (const r of sessRows) {
    for (let i = 0; i < r.length; i++) {
      if (Buffer.isBuffer(r[i]) && r[i].length === 256) {
        const authKey = r[i];
        // find dc_id (first integer)
        const dcId = typeof r[0] === 'number' ? r[0] : 2;

        // Check if it looks like Pyrogram (has api_id as second int)
        if (typeof r[1] === 'number' && r[1] > 1000 && typeof r[4] === 'number' && r[4] > 0) {
          // Pyrogram format
          return buildPyrogramString(dcId, r[1], r[2] ? 1 : 0, authKey, r[4], r[5] ? 1 : 0);
        }

        // Telethon format — find server_address
        let serverAddr = '149.154.167.51';
        for (const col of r) {
          if (typeof col === 'string' && col.match(/^\d+\.\d+\.\d+\.\d+$/)) {
            serverAddr = col; break;
          }
        }
        let port = 443;
        for (const col of r) {
          if (typeof col === 'number' && col > 400 && col < 65536 && col !== dcId) {
            port = col; break;
          }
        }
        return buildTelethonString(dcId, serverAddr, port, authKey);
      }
    }
  }

  throw new Error('Could not find auth_key in sessions table');
}

function buildTelethonString(dcId, serverAddr, port, authKey) {
  const ipBuf   = Buffer.alloc(4);
  serverAddr.split('.').forEach((p, i) => { ipBuf[i] = parseInt(p); });
  const portBuf = Buffer.alloc(2); portBuf.writeUInt16BE(port);
  const payload = Buffer.concat([Buffer.from([dcId]), ipBuf, portBuf, authKey.slice(0, 256)]);
  return '1' + payload.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function buildPyrogramString(dcId, apiId, testMode, authKey, userId, isBot) {
  const buf = Buffer.alloc(271);
  buf[0] = dcId;
  buf.writeUInt32BE(apiId || API_ID, 1);
  buf[5] = testMode ? 1 : 0;
  authKey.copy(buf, 6, 0, 256);
  try { buf.writeBigUInt64BE(BigInt(userId || 0), 262); } catch (_) {}
  buf[270] = isBot ? 1 : 0;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/* ══════════════════════════════════════════
   SESSION TYPE DETECTOR
══════════════════════════════════════════ */
function detectType(s) {
  s = s.trim();
  if (s.startsWith('1BvE')) return 'mtcute';
  if (s.startsWith('1')) {
    const p = s.slice(1);
    return (p.includes('+') || p.includes('/')) ? 'gramjs' : 'telethon';
  }
  try {
    const len = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').length;
    if (len === 271) return 'pyrogram';
  } catch (_) {}
  return 'unknown';
}

/* ══════════════════════════════════════════
   SESSION CONVERTER → GramJS
══════════════════════════════════════════ */
function toGramJS(raw) {
  const s = raw.trim(), type = detectType(s);
  if (type === 'gramjs') return { session: s, type };

  if (type === 'telethon') {
    try {
      const buf = Buffer.from(s.slice(1).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
      const dc  = buf[0];
      let ipBytes, port, authKey;
      if (buf.length === 263) { ipBytes=buf.slice(1,5); port=buf.readUInt16BE(5); authKey=buf.slice(7); }
      else if (buf.length === 275) { ipBytes=buf.slice(1,17); port=buf.readUInt16BE(17); authKey=buf.slice(19); }
      else if (buf.length >= 267) { ipBytes=buf.slice(1,5); port=buf.readUInt16BE(5); authKey=buf.slice(11); }
      else throw new Error(`Bad length ${buf.length}`);
      const ip      = Array.from(ipBytes).join('.');
      const addrBuf = Buffer.from(ip);
      const aLen    = Buffer.alloc(2); aLen.writeUInt16BE(addrBuf.length);
      const pBuf    = Buffer.alloc(2); pBuf.writeUInt16BE(port);
      const out     = Buffer.concat([Buffer.from([dc]), aLen, addrBuf, pBuf, authKey.slice(0,256)]);
      return { session: '1' + out.toString('base64'), type: 'telethon→gramjs' };
    } catch (e) {
      console.log('Telethon convert warn:', e.message);
      return { session: s, type: 'telethon-raw' };
    }
  }

  if (type === 'pyrogram') {
    try {
      const buf   = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
      const dc    = buf[0];
      const authKey = buf.slice(6, 262);
      const IPS   = {1:'149.154.175.53',2:'149.154.167.51',3:'149.154.175.100',4:'149.154.167.91',5:'91.108.56.130'};
      const ip    = IPS[dc] || IPS[2];
      const aBuf  = Buffer.from(ip);
      const aLen  = Buffer.alloc(2); aLen.writeUInt16BE(aBuf.length);
      const pBuf  = Buffer.alloc(2); pBuf.writeUInt16BE(443);
      const out   = Buffer.concat([Buffer.from([dc]), aLen, aBuf, pBuf, authKey]);
      return { session: '1' + out.toString('base64'), type: 'pyrogram→gramjs' };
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
async function getClient(raw) {
  const key = raw.trim();
  if (sessions.has(key)) {
    const c = sessions.get(key);
    if (c.connected) return c;
    try { await c.connect(); return c; } catch (_) {}
  }
  const { session, type } = toGramJS(key);
  console.log(`Session type: ${type}`);
  const client = new TelegramClient(new StringSession(session), API_ID, API_HASH, {
    connectionRetries: 5, retryDelay: 1000, autoReconnect: true, useWSS: false,
  });
  await client.connect();
  sessions.set(key, client);
  return client;
}

/* ══════════════════════════════════════════
   API — READ SESSION FILE (SQLite or text)
══════════════════════════════════════════ */
app.post('/api/read-session-file', (req, res) => {
  const { fileBase64 } = req.body;
  if (!fileBase64) return res.status(400).json({ error: 'No file data' });

  try {
    const buf   = Buffer.from(fileBase64, 'base64');
    const magic = buf.toString('ascii', 0, 16);

    if (magic === 'SQLite format 3\0') {
      // SQLite .session file — parse with our pure-JS parser
      const sessStr = parseSQLiteSession(buf);
      const type    = detectType(sessStr);
      return res.json({ sessionString: sessStr, type, source: 'sqlite' });
    }

    // Plain text file (.txt / .env)
    const text = buf.toString('utf8').trim();
    const m    = text.match(/(?:SESSION|STRING|SESSION_STRING)[^\n=]*=\s*["']?([A-Za-z0-9+\/=_\-]{20,})["']?/i);
    const sess = m ? m[1] : text.replace(/\s+/g, '');
    return res.json({ sessionString: sess, type: detectType(sess), source: 'text' });

  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════
   API — LOGIN / ME / DIALOGS / MESSAGES / SEND / LOGOUT
══════════════════════════════════════════ */
app.post('/api/login', async (req, res) => {
  const { sessionString } = req.body;
  if (!sessionString?.trim()) return res.status(400).json({ error: 'Session string required' });
  const raw = sessionString.trim(), type = detectType(raw);
  console.log(`Login — type:${type} len:${raw.length}`);
  try {
    const client = await getClient(raw);
    const me     = await client.getMe();
    res.json({ success:true, sessionType:type, user:{ id:me.id?.toString()||'', firstName:me.firstName||'', lastName:me.lastName||'', username:me.username||'', phone:me.phone||'' } });
  } catch (err) {
    console.error('Login error:', err.message);
    sessions.delete(raw);
    res.status(401).json({ error: err.message, sessionType:type,
      hint: type==='unknown'
        ? 'فرمت session شناخته نشد.'
        : `فرمت ${type} بود ولی اتصال ناموفق بود — شاید session منقضی شده.` });
  }
});

app.post('/api/me', async (req,res)=>{
  try{ const c=await getClient(req.body.sessionString); const m=await c.getMe();
    res.json({user:{id:m.id?.toString(),firstName:m.firstName,lastName:m.lastName,username:m.username,phone:m.phone}});
  }catch(e){res.status(401).json({error:e.message});}
});

app.post('/api/dialogs', async (req,res)=>{
  try{ const c=await getClient(req.body.sessionString);
    const d=await c.getDialogs({limit:req.body.limit||50});
    res.json({dialogs:d.map(x=>({id:x.id?.toString(),name:x.title||x.name||'Unknown',
      type:x.isChannel?'channel':x.isGroup?'group':x.entity?.bot?'bot':'user',
      unreadCount:x.unreadCount||0,message:x.message?.message?.slice(0,100)||'',
      date:x.message?.date||0,pinned:x.pinned||false}))});
  }catch(e){res.status(500).json({error:e.message});}
});

app.post('/api/messages', async (req,res)=>{
  try{ const c=await getClient(req.body.sessionString);
    const m=await c.getMessages(req.body.chatId,{limit:req.body.limit||50,offsetId:req.body.offsetId||0});
    res.json({messages:m.map(x=>({id:x.id,text:x.message||'',date:x.date,out:x.out||false,
      senderName:x.sender?.firstName||x.sender?.title||x.sender?.username||'',
      replyToMsgId:x.replyTo?.replyToMsgId||null})).reverse()});
  }catch(e){res.status(500).json({error:e.message});}
});

app.post('/api/send', async (req,res)=>{
  const {sessionString,chatId,text,replyToId}=req.body;
  if(!text?.trim()) return res.status(400).json({error:'Empty message'});
  try{ const c=await getClient(sessionString);
    const m=await c.sendMessage(chatId,{message:text.trim(),replyTo:replyToId||undefined});
    res.json({success:true,message:{id:m.id,text:m.message,date:m.date,out:true}});
  }catch(e){res.status(500).json({error:e.message});}
});

app.post('/api/logout', async (req,res)=>{
  try{ const k=req.body.sessionString?.trim();
    if(k&&sessions.has(k)){await sessions.get(k).disconnect();sessions.delete(k);}
  }catch(_){}
  res.json({success:true});
});

app.get('/health',(_,res)=>res.json({status:'ok',sessions:sessions.size}));
app.get('*',(_, res)=>res.sendFile(path.join(__dirname,'public','index.html')));

const PORT=process.env.PORT||3000;
app.listen(PORT,'0.0.0.0',()=>console.log(`Telegraph on port ${PORT}`));

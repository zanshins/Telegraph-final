/* ══════════════════════════════════════════════════════
   Pure-JS SQLite3 Session File Parser
   Reads Telethon & Pyrogram .session files (SQLite3)
   
   Telethon schema v8:
     sessions(dc_id INTEGER PK, server_address TEXT, port INTEGER,
              auth_key BLOB, takeout_id INTEGER, tmp_auth_key BLOB)
   
   Pyrogram schema:
     sessions(dc_id INTEGER, api_id INTEGER, test_mode INTEGER,
              auth_key BLOB, user_id INTEGER, is_bot INTEGER)
══════════════════════════════════════════════════════ */

'use strict';

// SQLite3 serial type → byte size (-1 means variable)
function serialSize(t) {
  if (t === 0) return 0;   // NULL
  if (t === 1) return 1;   // int8
  if (t === 2) return 2;   // int16
  if (t === 3) return 3;   // int24
  if (t === 4) return 4;   // int32
  if (t === 5) return 6;   // int48
  if (t === 6) return 8;   // int64
  if (t === 7) return 8;   // float64
  if (t === 8) return 0;   // literal 0
  if (t === 9) return 0;   // literal 1
  if (t >= 12 && t % 2 === 0) return (t - 12) / 2;  // BLOB
  if (t >= 13 && t % 2 === 1) return (t - 13) / 2;  // TEXT
  return 0;
}

// Read SQLite varint (up to 9 bytes)
function readVarint(buf, pos) {
  let val = 0, i = 0;
  while (i < 9) {
    const b = buf[pos + i];
    if (i < 8) {
      val = val * 128 + (b & 0x7f);
      if (!(b & 0x80)) { i++; break; }
    } else {
      val = val * 256 + b;
      i++;
      break;
    }
    i++;
  }
  return { val, len: i };
}

// Parse one cell's record (payload already sliced)
function parseRecord(payload) {
  let pos = 0;
  const hdr = readVarint(payload, pos);
  const headerBytes = hdr.val;
  pos += hdr.len;

  // Read serial types from header
  const types = [];
  while (pos < headerBytes) {
    const t = readVarint(payload, pos);
    types.push(t.val);
    pos += t.len;
  }

  // Read values
  const cols = [];
  for (const t of types) {
    if (t === 0) { cols.push(null); continue; }
    if (t === 8) { cols.push(0); continue; }
    if (t === 9) { cols.push(1); continue; }

    const sz = serialSize(t);
    if (pos + sz > payload.length) { cols.push(null); continue; }

    if (t === 1) { cols.push(payload.readInt8(pos)); }
    else if (t === 2) { cols.push(payload.readInt16BE(pos)); }
    else if (t === 3) { cols.push(payload.readIntBE(pos, 3)); }
    else if (t === 4) { cols.push(payload.readInt32BE(pos)); }
    else if (t === 5) { cols.push(payload.readIntBE(pos, 6)); }
    else if (t === 6) {
      // int64 — read as two 32-bit halves to avoid BigInt issues
      const hi = payload.readUInt32BE(pos);
      const lo = payload.readUInt32BE(pos + 4);
      cols.push(hi * 0x100000000 + lo);
    }
    else if (t === 7) { cols.push(payload.readDoubleBE(pos)); }
    else if (t >= 12 && t % 2 === 0) {
      cols.push(Buffer.from(payload.slice(pos, pos + sz)));
    }
    else if (t >= 13 && t % 2 === 1) {
      cols.push(payload.slice(pos, pos + sz).toString('utf8'));
    }
    else { cols.push(null); }

    pos += sz;
  }
  return cols;
}

// Walk a B-tree page and collect all leaf-cell payloads
function collectRows(db, pageNum, pageSize) {
  const rows = [];
  const off  = (pageNum - 1) * pageSize;
  if (off + pageSize > db.length) return rows;

  // Header offset: page 1 has the 100-byte file header before the page header
  const hdrOff = pageNum === 1 ? 100 : 0;
  const pageType = db[off + hdrOff];

  if (pageType === 0x0d) {
    // Leaf table b-tree page
    const cellCount = db.readUInt16BE(off + hdrOff + 3);
    const ptrArrayOff = off + hdrOff + 8;

    for (let i = 0; i < cellCount; i++) {
      try {
        const cellPtr = db.readUInt16BE(ptrArrayOff + i * 2);
        if (!cellPtr) continue;
        const cellOff = off + cellPtr;
        if (cellOff >= db.length) continue;

        // payload size varint
        const ps = readVarint(db, cellOff);
        let pos = cellOff + ps.len;

        // row id varint
        const ri = readVarint(db, pos);
        pos += ri.len;

        // inline payload (for leaf pages, full payload is usually inline)
        const payloadLen = Math.min(ps.val, db.length - pos);
        const payload = db.slice(pos, pos + payloadLen);

        const cols = parseRecord(payload);
        if (cols.length) rows.push(cols);
      } catch (_) {}
    }
  } else if (pageType === 0x05) {
    // Interior table b-tree page — recurse into children
    const cellCount = db.readUInt16BE(off + hdrOff + 3);
    const rightmost  = db.readUInt32BE(off + hdrOff + 8);
    const ptrArrayOff = off + hdrOff + 12;

    for (let i = 0; i < cellCount; i++) {
      try {
        const cellPtr  = db.readUInt16BE(ptrArrayOff + i * 2);
        if (!cellPtr) continue;
        const childPage = db.readUInt32BE(off + cellPtr);
        rows.push(...collectRows(db, childPage, pageSize));
      } catch (_) {}
    }
    rows.push(...collectRows(db, rightmost, pageSize));
  }

  return rows;
}

// Find root page of a named table via sqlite_master
function findTableRoot(db, pageSize, tableName) {
  const masterRows = collectRows(db, 1, pageSize);
  for (const row of masterRows) {
    // sqlite_master: type | name | tbl_name | rootpage | sql
    if ((row[1] === tableName || row[2] === tableName) && typeof row[3] === 'number') {
      return row[3];
    }
  }
  return null;
}

// Main export
function parseSQLiteSessionFile(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);

  // Validate magic
  const magic = buf.slice(0, 16).toString('binary');
  if (magic !== 'SQLite format 3\0') {
    throw new Error('Not a SQLite3 file (wrong magic bytes)');
  }

  const pageSize = buf.readUInt16BE(16) || 65536;

  // Find sessions table root page
  const rootPage = findTableRoot(db = buf, pageSize, 'sessions');
  if (!rootPage) throw new Error('No "sessions" table found in this SQLite file');

  const rows = collectRows(buf, rootPage, pageSize);
  if (!rows.length) throw new Error('sessions table is empty');

  // Find the row that has auth_key (a 256-byte BLOB)
  for (const row of rows) {
    for (let ci = 0; ci < row.length; ci++) {
      const col = row[ci];
      if (Buffer.isBuffer(col) && col.length === 256) {
        const authKey = col;

        // Telethon layout: [dc_id, server_address, port, auth_key, ...]
        //   col 0 = dc_id (int)
        //   col 1 = server_address (text like "149.154.167.51")
        //   col 2 = port (int, usually 443)
        //   col 3 = auth_key (blob, 256 bytes)  ← ci === 3 for Telethon
        //
        // Pyrogram layout: [dc_id, api_id, test_mode, auth_key, user_id, is_bot]
        //   col 0 = dc_id (int 1-5)
        //   col 1 = api_id (int > 1000)
        //   col 2 = test_mode (int 0 or 1)
        //   col 3 = auth_key (blob, 256 bytes)  ← ci === 3 for Pyrogram too
        //   col 4 = user_id (large int)
        //   col 5 = is_bot (int 0 or 1)

        const dcId = (typeof row[0] === 'number' && row[0] >= 1 && row[0] <= 5) ? row[0] : 2;

        // Distinguish Telethon vs Pyrogram by col[1]
        if (typeof row[1] === 'string' && row[1].match(/^\d+\.\d+\.\d+\.\d+$/)) {
          // Telethon: col[1] is IP string
          const serverAddr = row[1];
          const port = (typeof row[2] === 'number' && row[2] > 0) ? row[2] : 443;
          return { type: 'telethon', dcId, serverAddr, port, authKey };
        } else {
          // Pyrogram: col[1] is api_id integer
          const apiId  = typeof row[1] === 'number' ? row[1] : 0;
          const userId = typeof row[4] === 'number' ? row[4] : 0;
          const isBot  = row[5] ? 1 : 0;
          return { type: 'pyrogram', dcId, apiId, userId, isBot, authKey };
        }
      }
    }
  }

  throw new Error(
    `auth_key (256-byte BLOB) not found in sessions table. ` +
    `Rows found: ${rows.length}, columns per row: ${rows[0]?.length}. ` +
    `This may be an unsupported session format.`
  );
}

// DC → default IP mapping
const DC_IPS = {
  1: '149.154.175.53',
  2: '149.154.167.51',
  3: '149.154.175.100',
  4: '149.154.167.91',
  5: '91.108.56.130',
};

// Convert parsed session → Telethon string ("1" + base64url)
function toTelethonString({ dcId, serverAddr, port, authKey }) {
  const ip   = serverAddr || DC_IPS[dcId] || DC_IPS[2];
  const ipBuf = Buffer.alloc(4);
  ip.split('.').forEach((p, i) => { ipBuf[i] = parseInt(p, 10); });
  const portBuf = Buffer.alloc(2);
  portBuf.writeUInt16BE(port || 443);
  const payload = Buffer.concat([Buffer.from([dcId]), ipBuf, portBuf, authKey]);
  return '1' + payload.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// Convert parsed session → Pyrogram string (base64url, 271 bytes)
function toPyrogramString({ dcId, apiId, authKey, userId, isBot }) {
  const out = Buffer.alloc(271);
  out[0] = dcId;
  out.writeUInt32BE(apiId || 2040, 1);
  out[5] = 0; // test_mode
  authKey.copy(out, 6, 0, 256);
  // user_id as 8-byte big-endian (use two 32-bit writes to avoid BigInt)
  const uid = userId || 0;
  out.writeUInt32BE(Math.floor(uid / 0x100000000), 262);
  out.writeUInt32BE(uid >>> 0, 266);
  out[270] = isBot ? 1 : 0;
  return out.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

module.exports = { parseSQLiteSessionFile, toTelethonString, toPyrogramString, DC_IPS };

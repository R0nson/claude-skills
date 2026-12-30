// Serves the game and relays multiplayer records between browsers. No dependencies: node server.mjs [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createHash, randomBytes } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), PORT = +(process.argv[2] || process.env.PORT || 8080), MAX = 4, rooms = new Map();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.bin': 'application/octet-stream' };

const server = http.createServer((q, r) => {
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; } if (p.endsWith('/')) p += 'index.html'; const f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(ROOT + path.sep) || !MIME[path.extname(f)] || /[\\/]\./.test(p)) { r.writeHead(404).end('Not found'); return; }
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404).end('Not found'); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)], 'cache-control': 'no-cache' }).end(b); });
});
const frame = s => { const b = Buffer.from(s), n = b.length, h = n < 126 ? Buffer.from([129, n]) : Buffer.from([129, 126, n >> 8, n & 255]); return Buffer.concat([h, b]); };
server.on('upgrade', (q, s) => {
  const m = /^\/relay\/([a-z0-9]{1,12})$/.exec(q.url || ''), key = q.headers['sec-websocket-key']; if (!m || !key) { s.destroy(); return; }
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
  if (!rooms.has(m[1])) rooms.set(m[1], new Map()); const R = rooms.get(m[1]), send = o => { if (!s.destroyed) s.write(frame(JSON.stringify(o))); }; if (R.size >= MAX) { send({ full: 1 }); s.end(); return; }
  const me = randomBytes(6).toString('hex'), c = { send, p: {}, seen: Date.now() }; send({ me, peers: [...R].map(([k, v]) => [k, v.p]) }); R.set(me, c); s.setNoDelay(true); let buf = Buffer.alloc(0);
  const bye = () => { if (!R.delete(me)) return; for (const o of R.values()) o.send({ gone: me }); if (!R.size) rooms.delete(m[1]); }; const ping = setInterval(() => { if (Date.now() - c.seen > 30000) s.destroy(); else if (!s.destroyed) s.write(Buffer.from([137, 0])); }, 10000);
  s.on('data', d => {
    c.seen = Date.now(); buf = Buffer.concat([buf, d]); while (buf.length >= 2) {
      const op = buf[0] & 15; let n = buf[1] & 127, o = 2; if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) { s.destroy(); return; } if (!(buf[1] & 128) || n > 8192) { s.destroy(); return; } if (buf.length < o + 4 + n) return; const k = buf.subarray(o, o + 4), b = Buffer.from(buf.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) b[i] ^= k[i & 3]; buf = buf.subarray(o + 4 + n);
      if (op === 8) { s.end(); return; } if (op !== 1) continue; try { c.p = JSON.parse(b.toString()); } catch { continue; } for (const [k2, v] of R) if (k2 !== me) v.send({ id: me, p: c.p });
    }
  }); s.on('close', () => { clearInterval(ping); bye(); }); s.on('error', () => s.destroy());
});
server.listen(PORT, () => console.log(`Sunken Lane: http://localhost:${PORT}`));

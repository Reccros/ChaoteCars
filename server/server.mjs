// Chaoten Cars Mehrspieler-Server: liefert das gebaute Spiel aus (dist/) und verbindet
// bis zu 20 Spieler über WebSocket. Keine Fremdpakete nötig, nur Node 18 oder neuer.
//
//   npm run build            (einmal, erzeugt dist/)
//   node server/server.mjs   (Port über PORT=..., Standard 8787)
//
// Jeder Spieler schickt 15-mal pro Sekunde seinen Zustand, der Server verteilt alle
// Zustände an alle. Treffer meldet der Schütze, der Server leitet sie an das Ziel weiter.

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 8787);
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || 20);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.apk': 'application/vnd.android.package-archive' };

const server = http.createServer((req, res) => {
  if (req.url === '/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ players: clients.size, max: MAX_PLAYERS }));
    return;
  }
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) {
      if (!fs.existsSync(ROOT)) { res.writeHead(500); res.end('dist/ fehlt: erst "npm run build" ausführen'); return; }
      res.writeHead(404); res.end('nicht gefunden'); return;
    }
    const ext = path.extname(file);
    const head = { 'content-type': TYPES[ext] || 'application/octet-stream', 'content-length': data.length, 'cache-control': 'no-store' };
    // App-Datei als echter Download mit Namen, damit das Handy sie zum Installieren anbietet
    if (ext === '.apk') head['content-disposition'] = 'attachment; filename="ChaotenCars.apk"';
    res.writeHead(200, head);
    res.end(data);
  });
});

// ---------- schlanker WebSocket-Teil (RFC 6455, nur Textnachrichten) ----------
/** @type {Map<number, {sock: import('node:net').Socket, name: string, state: any, buf: Buffer, last: number}>} */
const clients = new Map();
let nextId = 1;

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || req.headers.upgrade?.toLowerCase() !== 'websocket') { sock.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.setNoDelay(true);
  if (clients.size >= MAX_PLAYERS) {
    send(sock, { t: 'full', max: MAX_PLAYERS });
    setTimeout(() => sock.end(), 200);
    return;
  }
  const id = nextId++;
  const c = { sock, name: 'Fahrer ' + id, state: null, buf: Buffer.alloc(0), last: Date.now(), chatT: 0, chatN: 0, greeted: false };
  clients.set(id, c);
  send(sock, { t: 'welcome', id, max: MAX_PLAYERS });
  log(`+ Spieler ${id} verbunden (${clients.size}/${MAX_PLAYERS})`);
  sock.on('data', (d) => {
    c.buf = Buffer.concat([c.buf, d]);
    let f;
    while ((f = readFrame(c.buf))) {
      c.buf = c.buf.subarray(f.len);
      if (f.op === 8) { sock.end(); return; }
      if (f.op === 9) { sock.write(frame(f.data, 10)); continue; }
      if (f.op !== 1) continue;
      c.last = Date.now();
      try { onMessage(id, c, JSON.parse(f.data.toString('utf8'))); } catch { /* kaputte Nachricht ignorieren */ }
    }
  });
  const bye = () => {
    if (!clients.has(id)) return;
    clients.delete(id);
    broadcast({ t: 'leave', id });
    if (c.greeted) broadcast({ t: 'chat', text: `${c.name} hat den Glutkessel verlassen.` });
    log(`- Spieler ${id} (${c.name}) weg (${clients.size}/${MAX_PLAYERS})`);
  };
  sock.on('close', bye);
  sock.on('error', bye);
});

function onMessage(id, c, m) {
  switch (m.t) {
    case 'hello':
      c.name = clean(m.name, 16) || c.name;
      if (!c.greeted) broadcast({ t: 'chat', text: `${c.name} ist dem Glutkessel beigetreten.` });
      c.greeted = true;
      break;
    case 'chat': { // Chatnachricht: höchstens 5 in 5 Sekunden
      const text = clean(m.text, 120);
      const now = Date.now();
      if (now - c.chatT > 5000) { c.chatT = now; c.chatN = 0; }
      if (!text || ++c.chatN > 5) break;
      broadcast({ t: 'chat', from: id, name: c.name, text });
      log(`[Chat] ${c.name}: ${text}`);
      break;
    }
    case 'log': { // Zerstörungs-Log: nur feste Texte, der Client schickt nur, was er zerstört hat
      const text = LOG_TEXT[m.what];
      if (text) broadcast({ t: 'log', from: id, name: c.name, text });
      break;
    }
    case 's': // Fahrzustand
      c.state = m.s;
      break;
    case 'hit': { // Schütze meldet Treffer
      const to = clients.get(m.to);
      if (to) send(to.sock, { t: 'hit', from: id, dmg: Math.min(200, Math.max(0, Number(m.dmg) || 0)) });
      break;
    }
    case 'kill': { // Ziel meldet seinen Tod, Schütze bekommt die Ehre
      const killer = clients.get(m.by);
      broadcast({ t: 'kill', victim: id, victimName: c.name, by: m.by, byName: killer ? killer.name : '?' });
      break;
    }
    case 'fx': // Schüsse und Explosionen nur zum Ansehen
      broadcast({ t: 'fx', from: id, fx: m.fx }, id);
      break;
  }
}

// 15-mal pro Sekunde alle Zustände an alle
setInterval(() => {
  const now = Date.now();
  for (const [id, c] of clients) if (now - c.last > 15000) { c.sock.destroy(); clients.delete(id); broadcast({ t: 'leave', id }); }
  if (!clients.size) return;
  const players = [];
  for (const [id, c] of clients) if (c.state) players.push({ id, name: c.name, s: c.state });
  broadcast({ t: 'snap', players });
}, 1000 / 15);

/** Was im Zerstörungs-Log stehen darf */
const LOG_TEXT = {
  turm: 'hat einen Wachturm zerstört.',
  goldturm: 'hat einen Goldturm zerstört.',
  feuerturm: 'hat einen Feuerturm auf dem Berg zerstört.',
  tank: 'hat ein Tanklager gesprengt.',
  schrott: 'wurde verschrottet.',
};

/** Steuerzeichen und spitze Klammern entfernen, kürzen */
function clean(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function broadcast(msg, except) {
  const data = frame(Buffer.from(JSON.stringify(msg)), 1);
  for (const [id, c] of clients) if (id !== except && !c.sock.destroyed) c.sock.write(data);
}
function send(sock, msg) { if (!sock.destroyed) sock.write(frame(Buffer.from(JSON.stringify(msg)), 1)); }

function frame(payload, op) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x80 | op; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
  return Buffer.concat([head, payload]);
}
function readFrame(buf) {
  if (buf.length < 2) return null;
  const op = buf[0] & 15, masked = buf[1] & 128;
  let len = buf[1] & 127, off = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); off = 4; }
  else if (len === 127) { if (buf.length < 10) return null; len = Number(buf.readBigUInt64BE(2)); off = 10; }
  if (len > 1 << 20) return { op: 8, data: Buffer.alloc(0), len: buf.length }; // zu groß: Verbindung schließen
  const maskOff = off; if (masked) off += 4;
  if (buf.length < off + len) return null;
  const data = Buffer.from(buf.subarray(off, off + len));
  if (masked) for (let i = 0; i < len; i++) data[i] ^= buf[maskOff + (i & 3)];
  return { op, data, len: off + len };
}

function log(s) { console.log(new Date().toISOString().slice(11, 19), s); }

server.listen(PORT, () => log(`Chaoten-Cars-Server läuft auf Port ${PORT} (max. ${MAX_PLAYERS} Spieler). Spiel: http://localhost:${PORT}`));

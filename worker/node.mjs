// 앞단·집·사람 객체를 Node 서버 한 대(한 프로세스)로 돌린다. 맥에서 개발·테스트할 때 쓰고, 나중에 서버 한 대로 옮길 때도 그대로 쓴다.
// 실행: node --env-file-if-exists=.env worker/node.mjs  (FIREBASE_PROJECT_ID 필요)
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve, extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createHome } from './src/home.js';
import { createPerson } from './src/person.js';
import { createFront } from './src/front.js';
import { firebaseVerifier } from './src/auth.js';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };
// web/public/_headers와 같은 보안 헤더(Cloudflare는 그 파일을 읽는다).
const pageHeaders = { 'Content-Security-Policy': "default-src 'self'; script-src 'self' https://apis.google.com; frame-src https://moacam-45a47.firebaseapp.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; object-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

export async function startServer(options = {}) {
  // 집·사람 객체마다 SQLite를 하나씩 둔다(Cloudflare에서 객체마다 저장소가 따로인 것과 같게).
  // ':memory:'면 모두 메모리에, 아니면 그 폴더 아래 homes/·people/에 파일로.
  const path = options.databasePath || process.env.DATABASE_PATH || './data';
  const memory = path === ':memory:';
  const databases = [];
  function database(kind, id) {
    let file = ':memory:';
    if (!memory) { const dir = resolve(path, kind); mkdirSync(dir, { recursive: true, mode: 0o700 }); file = join(dir, `${encodeURIComponent(id)}.sqlite`); }
    const db = new DatabaseSync(file);
    if (!memory) db.exec('PRAGMA journal_mode=WAL');
    databases.push(db);
    return { raw: db,
      all: (query, ...args) => db.prepare(query).all(...args),
      run: (query, ...args) => { db.prepare(query).run(...args); },
      transaction(fn) { db.exec('BEGIN IMMEDIATE'); try { const value = fn(); db.exec('COMMIT'); return value; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
  }
  const settings = { publicUrl: options.publicUrl || process.env.PUBLIC_URL || 'http://localhost:8080', ...options };
  const homes = new Map(), people = new Map();
  function home(id) {
    if (homes.has(id)) return homes.get(id).home;
    const open = new Set(), db = database('homes', id);
    const entry = { open, db, timer: null };
    entry.home = createHome({
      ...settings, db,
      sockets: {
        list: () => [...open].filter(ws => ws.readyState === WebSocket.OPEN),
        // Cloudflare처럼 꺼낼 때마다 복사본을 준다(setMeta 없이 고친 값은 사라진다).
        meta: ws => ws.meta && structuredClone(ws.meta), setMeta: (ws, meta) => { ws.meta = meta; },
        send: (ws, value) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(value)); },
        close: (ws, code, reason) => ws.close(code, reason),
        lastPing: ws => ws.lastPing || 0,
      },
      schedule: at => { clearTimeout(entry.timer); entry.timer = setTimeout(() => entry.home.tick(), Math.max(0, at - Date.now())); entry.timer.unref?.(); },
      notify: (userId, homeId, role) => person(userId).sync({ homeId, role }),
    });
    homes.set(id, entry);
    return entry.home;
  }
  function person(id) {
    if (!people.has(id)) people.set(id, createPerson({ db: database('people', id), home }));
    return people.get(id);
  }
  const front = createFront({
    ...settings, home, person,
    verifyToken: options.verifyToken || firebaseVerifier({ projectId: process.env.FIREBASE_PROJECT_ID }),
    relayConfigured: options.relayConfigured ?? !!process.env.TURN_KEY_ID,
  });

  const dist = resolve(options.webDist || 'web/dist');
  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const headers = new Headers(); for (const [key, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      if (!headers.has('x-real-ip')) headers.set('x-real-ip', req.socket.remoteAddress || '');
      const response = await front.fetch(new Request(`http://localhost${req.url}`, { method: req.method, headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }));
      const out = {}; response.headers.forEach((value, key) => { if (key !== 'set-cookie') out[key] = value; });
      const cookies = response.headers.getSetCookie(); if (cookies.length) out['set-cookie'] = cookies;
      res.writeHead(response.status, out); res.end(Buffer.from(await response.arrayBuffer())); return;
    }
    let file = normalize(join(dist, decodeURIComponent(url.pathname)));
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', ...(file.endsWith('.html') ? { ...pageHeaders, 'Cache-Control': 'no-cache' } : {}) });
    res.end(readFileSync(file));
  }
  const server = createServer((req, res) => handle(req, res).catch(error => { console.error(error); res.writeHead(500).end(); }));
  const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
  server.on('upgrade', async (req, socket, head) => {
    const headers = new Headers(); for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value);
    const request = new Request(`http://localhost${req.url}`, { headers }), homeId = front.signalHome(request);
    const target = homeId && home(homeId), meta = target && await target.admit(request);
    if (!meta) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => {
      const { open } = homes.get(homeId);
      ws.meta = meta; ws.alive = true; open.add(ws);
      // Cloudflare의 자동 응답과 같게: 앱이 보내는 'ping' 글자에는 'pong'으로 답하고 시각을 남긴다.
      ws.on('pong', () => { ws.alive = true; ws.lastPing = Date.now(); });
      ws.on('message', (data, binary) => { const text = binary ? data : data.toString(); if (text === 'ping') { ws.lastPing = Date.now(); ws.send('pong'); return; } target.message(ws, text); });
      ws.on('close', () => { open.delete(ws); target.closed(ws); });
      target.opened(ws);
    });
  });
  const sockets = () => [...homes.values()].flatMap(entry => [...entry.open]);
  const pinger = setInterval(() => { for (const ws of sockets()) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, options.pingMs ?? 25000);
  pinger.unref();
  // camera(id): 시험에서 카메라 행을 들여다볼 때 쓴다.
  const camera = id => { for (const entry of homes.values()) { const row = entry.db.all('SELECT * FROM cameras WHERE id=?', id)[0]; if (row) return row; } };
  return { front, home, person, camera, server, async close() {
    clearInterval(pinger);
    for (const entry of homes.values()) { clearTimeout(entry.timer); for (const ws of entry.open) { ws.removeAllListeners(); ws.on('error', () => {}); ws.terminate(); } entry.open.clear(); }
    wss.close(); await new Promise(r => server.listening ? server.close(r) : r()); for (const db of databases) db.close();
  } };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const service = await startServer();
  const port = Number(process.env.PORT || 8080), host = process.env.HOST || '127.0.0.1';
  service.server.listen(port, host, () => console.log(`MoaCam ready: ${process.env.PUBLIC_URL || `http://localhost:${port}`}`));
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => service.close().then(() => process.exit(0)));
}

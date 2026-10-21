// 모아캠 서버의 본체: API·권한·초대·카메라 등록·시그널링·시청 한도.
// 저장소(db)와 웹소켓(sockets)은 바깥에서 넣어 준다. Cloudflare Durable Object(worker.js)와
// Node(node.mjs) 어느 쪽에서도 같은 코드가 돈다. 로그인은 Firebase가 맡고 여기서는 토큰만 확인한다.
import { z } from 'zod';

const encoder = new TextEncoder(), decoder = new TextDecoder();
export const hash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))].map(b => b.toString(16).padStart(2, '0')).join('');
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const permissionsSchema = z.object({ video: z.boolean(), audio: z.boolean(), control: z.boolean() });
const grantsSchema = z.array(z.object({ cameraId: z.string().uuid(), ...permissionsSchema.shape })).max(20);
const statusSchema = z.object({
  capturing: z.boolean(), microphone: z.boolean(), battery: z.number().min(0).max(100).nullable(),
  charging: z.boolean().nullable(), display: z.enum(['visible', 'hidden', 'on', 'off', 'unknown']),
  wakeLock: z.boolean(), source: z.enum(['android', 'web']), error: z.string().max(120).nullable().optional(),
});
const fullPermissions = { video: true, audio: true, control: true };
const managers = ['owner', 'admin'];
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
const cookies = request => Object.fromEntries((request.headers.get('cookie') || '').split(';').map(x => x.trim().split('=')).filter(x => x.length === 2));

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL,name TEXT NOT NULL,home_id TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY,name TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS members(home_id TEXT NOT NULL,user_id TEXT NOT NULL,role TEXT NOT NULL,PRIMARY KEY(home_id,user_id))',
  'CREATE INDEX IF NOT EXISTS members_user ON members(user_id)',
  "CREATE TABLE IF NOT EXISTS cameras(id TEXT PRIMARY KEY,home_id TEXT NOT NULL,name TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL DEFAULT '{}',last_seen INTEGER NOT NULL DEFAULT 0)",
  'CREATE INDEX IF NOT EXISTS cameras_home ON cameras(home_id)',
  'CREATE TABLE IF NOT EXISTS grants(home_id TEXT NOT NULL,user_id TEXT NOT NULL,camera_id TEXT NOT NULL,video INTEGER NOT NULL,audio INTEGER NOT NULL,control INTEGER NOT NULL,PRIMARY KEY(user_id,camera_id))',
  'CREATE TABLE IF NOT EXISTS devices(token TEXT PRIMARY KEY,camera_id TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS pairings(id TEXT PRIMARY KEY,token TEXT UNIQUE NOT NULL,claim TEXT,camera_id TEXT NOT NULL,phase TEXT NOT NULL,expires INTEGER NOT NULL,agent TEXT)',
  'CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY,home_id TEXT NOT NULL,email TEXT NOT NULL,role TEXT NOT NULL,grants TEXT NOT NULL,expires INTEGER NOT NULL,created_by TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,home_id TEXT NOT NULL,actor TEXT NOT NULL,event TEXT NOT NULL,detail TEXT NOT NULL,time INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS audit_home ON audit(home_id)',
  // 웹소켓 입장권(30초 일회용)과 진행 중인 시청. 서버가 쉬었다 깨어나도 이어지도록 메모리가 아니라 DB에 둔다.
  'CREATE TABLE IF NOT EXISTS tickets(token TEXT PRIMARY KEY,identity TEXT NOT NULL,expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS watches(id TEXT PRIMARY KEY,sid TEXT NOT NULL,source_sid TEXT NOT NULL,camera_id TEXT NOT NULL,user_id TEXT NOT NULL,home_id TEXT NOT NULL,permissions TEXT NOT NULL,check_at INTEGER NOT NULL,asked INTEGER NOT NULL)',
];

export const defaultLimits = { cameras: 4, members: 6, viewersPerCamera: 3, viewersPerHome: 5, watchMs: 30 * 60000, answerMs: 60000 };

/**
 * db: { all(sql, ...args) → rows, run(sql, ...args), transaction(fn) }
 * sockets: { list() → 열린 소켓들, meta(ws), setMeta(ws, meta), send(ws, value), close(ws, code, reason), lastPing(ws) → ms }
 * schedule(at): at(ms)에 tick()을 부르도록 예약한다(하나만 유지).
 */
export function createHub(options) {
  const { db, sockets, schedule, verifyToken, now = Date.now, test = false } = options;
  const publicUrl = options.publicUrl || 'http://localhost:8080';
  const origin = new URL(publicUrl).origin, secure = publicUrl.startsWith('https:');
  const limits = { ...defaultLimits, ...Object.fromEntries(Object.entries(options.limits || {}).filter(([, v]) => v)) };
  const liveWindow = options.liveWindowMs ?? 75000, sweep = options.sweepMs ?? 60000, persistEvery = options.persistMs ?? 5 * 60000;
  const iceServers = options.iceServers || (async () => [{ urls: 'stun:stun.cloudflare.com:3478' }]);
  const requireVerified = options.requireVerifiedEmail ?? true;
  for (const statement of SCHEMA) db.run(statement);

  const all = (sql, ...args) => db.all(sql, ...args);
  const get = (sql, ...args) => db.all(sql, ...args)[0];
  const run = (sql, ...args) => db.run(sql, ...args);
  const transaction = fn => db.transaction(fn);
  const audit = (home, actor, event, detail = '') => run('INSERT INTO audit(home_id,actor,event,detail,time) VALUES(?,?,?,?,?)', home, actor, event, detail, now());

  // 요청 수 제한. 메모리에만 두므로 서버가 쉬었다 깨면 처음부터 센다.
  const counters = new Map();
  function throttle(request, bucket, max, windowMs) {
    if (test) return;
    const key = `${bucket}:${request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || 'local'}`;
    const entry = counters.get(key);
    if (!entry || now() - entry.start > windowMs) { if (counters.size > 10000) counters.clear(); counters.set(key, { start: now(), n: 1 }); return; }
    if (++entry.n > max) throw fail(429, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
  }

  const bearer = request => { const value = request.headers.get('authorization') || ''; return value.startsWith('Bearer ') ? value.slice(7) : null; };
  async function signedIn(request) {
    const token = bearer(request);
    if (!token) throw fail(401, '로그인이 필요해요.');
    const claims = await verifyToken(token);
    const email = String(claims.email || '').toLowerCase();
    if (!email) throw fail(403, '이메일로 가입한 계정만 쓸 수 있어요.');
    if (requireVerified && claims.email_verified !== true) throw fail(403, '메일함에서 이메일 인증을 마쳐 주세요.', 'verify-email');
    return { claims, email };
  }
  async function userFrom(request) {
    const { claims, email } = await signedIn(request);
    const user = get('SELECT * FROM users WHERE id=?', claims.sub);
    if (!user) throw fail(404, '이름을 정하고 시작해 주세요.', 'no-profile');
    if (user.email !== email) { run('UPDATE users SET email=? WHERE id=?', email, user.id); user.email = email; }
    return Object.assign(user, { claims });
  }
  async function deviceFrom(request) {
    const token = bearer(request) || cookies(request).moacam_device;
    const device = token && get('SELECT d.camera_id,c.home_id FROM devices d JOIN cameras c ON c.id=d.camera_id WHERE d.token=?', await hash(token));
    if (!device) throw fail(401, '카메라 연결이 해제됐어요. 새 연결 링크로 등록해 주세요.');
    return { ...device, token };
  }
  async function context(request) {
    const user = await userFrom(request);
    let member = get('SELECT role FROM members WHERE home_id=? AND user_id=?', user.home_id, user.id);
    if (!member) {
      const own = get("SELECT home_id,role FROM members WHERE user_id=? ORDER BY role='owner' DESC LIMIT 1", user.id);
      if (!own) throw fail(403, '이 집에 접근할 권한이 없어요.');
      run('UPDATE users SET home_id=? WHERE id=?', own.home_id, user.id); user.home_id = own.home_id; member = own;
    }
    return { user, homeId: user.home_id, role: member.role };
  }
  const managerial = ctx => { if (!managers.includes(ctx.role)) throw fail(403, '관리자만 변경할 수 있어요.'); return ctx; };
  function cameraFor(ctx, id) {
    const camera = get('SELECT * FROM cameras WHERE id=? AND home_id=?', id, ctx.homeId);
    if (!camera) throw fail(404, '카메라를 찾을 수 없어요.');
    return camera;
  }
  function scope(homeId, userId, cameraId) {
    const membership = get('SELECT role FROM members WHERE home_id=? AND user_id=?', homeId, userId);
    if (!membership) return null;
    if (managers.includes(membership.role)) return fullPermissions;
    const row = get('SELECT video,audio,control FROM grants WHERE home_id=? AND user_id=? AND camera_id=?', homeId, userId, cameraId);
    return row ? { video: !!row.video, audio: !!row.audio, control: !!row.control } : { video: false, audio: false, control: false };
  }
  function writeGrants(homeId, userId, grants) {
    run('DELETE FROM grants WHERE home_id=? AND user_id=?', homeId, userId);
    for (const g of grants) run('INSERT INTO grants(home_id,user_id,camera_id,video,audio,control) VALUES(?,?,?,?,?,?)', homeId, userId, g.cameraId, +g.video, +g.audio, +g.control);
  }
  const cookie = (name, value, path, maxAge) => `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;

  // ── 웹소켓 상태 ──
  // 소켓마다 meta에 {sid, kind, cameraId|userId, homeId, since, status, statusAt}를 붙인다.
  // 카메라 상태는 meta에만 두고 DB에는 가끔(상태가 바뀌거나 5분마다, 끊길 때) 쓴다. 무료 쓰기 한도를 아끼려고.
  const live = () => sockets.list().map(ws => ({ ws, m: sockets.meta(ws) })).filter(x => x.m);
  const bySid = sid => live().find(x => x.m.sid === sid);
  const sourceOf = cameraId => live().filter(x => x.m.kind === 'camera' && x.m.cameraId === cameraId).sort((a, b) => b.m.since - a.m.since)[0];
  const send = (ws, value) => { if (ws) sockets.send(ws, value); };
  const activity = x => Math.max(x.m.since || 0, x.m.statusAt || 0, sockets.lastPing(x.ws) || 0);
  const online = source => !!source && now() - activity(source) < liveWindow;
  const statusOf = (camera, source) => source?.m.status || JSON.parse(camera.status);

  function endWatch(id, reason = '시청을 종료했어요.') {
    const watch = get('SELECT * FROM watches WHERE id=?', id); if (!watch) return;
    run('DELETE FROM watches WHERE id=?', id);
    send(bySid(watch.source_sid)?.ws, { type: 'unwatch', viewerId: id });
    send(bySid(watch.sid)?.ws, { type: 'ended', reason });
  }
  const endWhere = (where, value, reason) => { for (const w of all(`SELECT id FROM watches WHERE ${where}=?`, value)) endWatch(w.id, reason); };
  const closeWatches = (cameraId, reason) => endWhere('camera_id', cameraId, reason);
  const disconnectUser = (userId, reason) => endWhere('user_id', userId, reason);
  function disconnectCamera(cameraId, reason) {
    closeWatches(cameraId, reason);
    for (const x of live()) if (x.m.kind === 'camera' && x.m.cameraId === cameraId) { send(x.ws, { type: 'revoked', reason }); sockets.close(x.ws, 4003, 'device revoked'); }
  }
  function reschedule() {
    const rows = all('SELECT check_at,asked FROM watches');
    if (!rows.length) return;
    const due = Math.min(now() + sweep, ...rows.map(r => r.asked ? r.check_at + limits.answerMs : r.check_at));
    schedule(Math.max(due, now() + 10));
  }
  async function issueTicket(identity) {
    const token = secret();
    run('DELETE FROM tickets WHERE expires<?', now());
    run('INSERT INTO tickets VALUES(?,?,?)', await hash(token), JSON.stringify(identity), now() + 30000);
    return token;
  }

  // ── HTTP API ──
  const routes = [];
  const on = (method, pattern, fn) => routes.push({ method, re: new RegExp(`^/api${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });
  async function body(request) {
    const text = await request.text();
    if (text.length > 65536) throw fail(413, '요청이 너무 커요.');
    try { return text ? JSON.parse(text) : {}; } catch { throw fail(400, '입력한 내용을 확인해 주세요.'); }
  }

  on('GET', '/health', () => ({ body: { ok: true, version: '0.3.0' } }));
  // Firebase로 가입하고 이메일 인증을 마친 뒤 처음 한 번 부른다. 이름으로 내 집을 만든다.
  on('POST', '/account', async ({ request }) => {
    throttle(request, 'auth', 30, 15 * 60000);
    const { claims, email } = await signedIn(request);
    const { name } = z.object({ name: z.string().trim().min(1).max(30) }).parse(await body(request));
    if (get('SELECT 1 FROM users WHERE id=?', claims.sub)) return { body: { ok: true } };
    const homeId = crypto.randomUUID();
    transaction(() => {
      run('INSERT INTO homes VALUES(?,?)', homeId, `${name}의 집`);
      run('INSERT INTO users VALUES(?,?,?,?)', claims.sub, email, name, homeId);
      run('INSERT INTO members VALUES(?,?,?)', homeId, claims.sub, 'owner');
    });
    return { status: 201, body: { ok: true } };
  });
  // 계정 삭제: 내 집과 그 카메라·기기 등록·기록, 다른 집의 내 구성원 정보를 지운다.
  // 5분 안에 다시 로그인한 토큰만 받는다. Firebase 계정 자체는 앱이 이어서 지운다.
  on('POST', '/account/delete', async ({ request }) => {
    throttle(request, 'auth', 30, 15 * 60000);
    const user = await userFrom(request);
    if (!(user.claims.auth_time > now() / 1000 - 300)) throw fail(401, '보안을 위해 비밀번호를 한 번 더 입력해 주세요.', 'reauth');
    const owned = all("SELECT home_id FROM members WHERE user_id=? AND role='owner'", user.id).map(row => row.home_id);
    const cameras = owned.flatMap(home => all('SELECT id FROM cameras WHERE home_id=?', home).map(row => row.id));
    const others = owned.flatMap(home => all('SELECT user_id FROM members WHERE home_id=? AND user_id<>?', home, user.id).map(row => row.user_id));
    disconnectUser(user.id, '계정이 삭제되어 시청을 종료했어요.');
    for (const id of cameras) disconnectCamera(id, '계정이 삭제되어 카메라 연결을 해제했어요.');
    for (const id of others) disconnectUser(id, '집이 삭제되어 시청을 종료했어요.');
    transaction(() => {
      for (const id of cameras) for (const table of ['devices', 'pairings', 'grants']) run(`DELETE FROM ${table} WHERE camera_id=?`, id);
      for (const home of owned) for (const table of ['cameras', 'members', 'grants', 'invites', 'audit']) run(`DELETE FROM ${table} WHERE home_id=?`, home);
      for (const home of owned) run('DELETE FROM homes WHERE id=?', home);
      // 다른 집에 남는 기록에서 이 사람이 한 일과 이 사람의 이름·이메일이 적힌 줄을 지운다.
      run("DELETE FROM audit WHERE actor=? OR detail=? OR (event LIKE 'member.%' AND detail=? AND home_id IN (SELECT home_id FROM members WHERE user_id=?))", user.id, user.email, user.name, user.id);
      run('DELETE FROM members WHERE user_id=?', user.id); run('DELETE FROM grants WHERE user_id=?', user.id);
      run('DELETE FROM invites WHERE created_by=? OR email=?', user.id, user.email);
      run('DELETE FROM users WHERE id=?', user.id);
    });
    return { body: { ok: true } };
  });
  on('GET', '/me', async ({ request }) => {
    const ctx = await context(request);
    return { body: { user: { id: ctx.user.id, email: ctx.user.email, name: ctx.user.name }, role: ctx.role,
      home: get('SELECT * FROM homes WHERE id=?', ctx.homeId),
      homes: all('SELECT h.id,h.name,m.role FROM homes h JOIN members m ON m.home_id=h.id WHERE m.user_id=?', ctx.user.id),
      relayConfigured: !!options.relayConfigured } };
  });
  on('POST', '/home/select', async ({ request }) => {
    const user = await userFrom(request); const { homeId } = z.object({ homeId: z.string().uuid() }).parse(await body(request));
    if (!get('SELECT 1 FROM members WHERE home_id=? AND user_id=?', homeId, user.id)) throw fail(403, '이 집에 접근할 권한이 없어요.');
    run('UPDATE users SET home_id=? WHERE id=?', homeId, user.id); return { body: { ok: true } };
  });
  on('GET', '/cameras', async ({ request }) => {
    const ctx = await context(request);
    const cameras = all('SELECT * FROM cameras WHERE home_id=? ORDER BY rowid', ctx.homeId).map(c => {
      const permissions = scope(ctx.homeId, ctx.user.id, c.id), source = sourceOf(c.id), isOnline = online(source);
      return { id: c.id, name: c.name, kind: c.kind, permissions, online: isOnline, lastSeen: isOnline ? activity(source) : c.last_seen,
        status: statusOf(c, source), viewers: get('SELECT count(*) AS n FROM watches WHERE camera_id=?', c.id).n,
        pending: managers.includes(ctx.role) ? get("SELECT id,agent,phase FROM pairings WHERE camera_id=? AND phase='claimed' AND expires>?", c.id, now()) || null : null };
    }).filter(c => managers.includes(ctx.role) || c.permissions.video || c.permissions.audio || c.permissions.control);
    return { body: cameras };
  });
  async function createPairing(cameraId) {
    const token = secret(), id = crypto.randomUUID(), expires = now() + 10 * 60000;
    run('DELETE FROM pairings WHERE camera_id=? OR expires<?', cameraId, now());
    run('INSERT INTO pairings(id,token,camera_id,phase,expires) VALUES(?,?,?,?,?)', id, await hash(token), cameraId, 'waiting', expires);
    return { pairingId: id, token, expires, url: `${publicUrl}/camera#pair=${token}` };
  }
  on('POST', '/cameras', async ({ request }) => {
    const ctx = managerial(await context(request));
    const { name, kind } = z.object({ name: z.string().trim().min(1).max(40), kind: z.enum(['web', 'android']) }).parse(await body(request));
    if (get('SELECT count(*) AS n FROM cameras WHERE home_id=?', ctx.homeId).n >= limits.cameras) throw fail(409, `카메라는 집 하나에 ${limits.cameras}대까지 등록할 수 있어요.`);
    const id = crypto.randomUUID(); run('INSERT INTO cameras(id,home_id,name,kind) VALUES(?,?,?,?)', id, ctx.homeId, name, kind);
    const pairing = await createPairing(id); audit(ctx.homeId, ctx.user.id, 'camera.created', name);
    return { status: 201, body: { cameraId: id, ...pairing } };
  });
  on('POST', '/cameras/:id/pairing', async ({ request, params }) => {
    const ctx = managerial(await context(request)); cameraFor(ctx, params.id);
    return { body: await createPairing(params.id) };
  });
  on('POST', '/pairings/:id/approve', async ({ request, params }) => {
    const ctx = managerial(await context(request));
    const pair = get("SELECT p.* FROM pairings p JOIN cameras c ON c.id=p.camera_id WHERE p.id=? AND c.home_id=? AND p.phase='claimed' AND p.expires>?", params.id, ctx.homeId, now());
    if (!pair) throw fail(404, '만료되었거나 이미 처리한 연결 요청이에요.');
    run("UPDATE pairings SET phase='approved' WHERE id=?", pair.id);
    audit(ctx.homeId, ctx.user.id, 'camera.approved', get('SELECT name FROM cameras WHERE id=?', pair.camera_id).name);
    return { body: { ok: true } };
  });
  on('POST', '/device/claim', async ({ request }) => {
    throttle(request, 'auth', 30, 15 * 60000);
    const { token } = z.object({ token: z.string().min(32).max(100) }).parse(await body(request));
    const pair = get("SELECT * FROM pairings WHERE token=? AND phase='waiting' AND expires>?", await hash(token), now());
    if (!pair) throw fail(410, '연결 링크가 만료되었거나 이미 사용됐어요. 앱에서 새 링크를 만들어 주세요.');
    const claim = secret();
    run("UPDATE pairings SET claim=?,phase='claimed',agent=? WHERE id=?", await hash(claim), (request.headers.get('user-agent') || 'Android 앱').slice(0, 160), pair.id);
    return { body: { claim, pairingId: pair.id, cameraId: pair.camera_id }, cookies: [cookie('moacam_claim', claim, '/api/device', 600)] };
  });
  async function claimed(request) {
    const claim = request.headers.get('x-pair-claim') || cookies(request).moacam_claim;
    const pair = claim && get('SELECT * FROM pairings WHERE claim=? AND expires>?', await hash(claim), now());
    if (!pair) throw fail(410, '연결 요청이 만료됐어요. 새 링크로 다시 연결해 주세요.');
    return pair;
  }
  on('GET', '/device/claim', async ({ request }) => ({ body: { phase: (await claimed(request)).phase } }));
  on('POST', '/device/activate', async ({ request }) => {
    const pair = await claimed(request); if (pair.phase !== 'approved') throw fail(409, '관리자의 연결 승인이 필요해요.');
    const credential = secret(), digest = await hash(credential);
    disconnectCamera(pair.camera_id, '카메라를 새 기기에 연결했어요.');
    transaction(() => { run('DELETE FROM devices WHERE camera_id=?', pair.camera_id); run('INSERT INTO devices VALUES(?,?)', digest, pair.camera_id); run("UPDATE pairings SET phase='completed',claim=NULL WHERE id=?", pair.id); });
    return { body: { credential, cameraId: pair.camera_id }, cookies: [cookie('moacam_device', credential, '/api/device', 365 * 86400), cookie('moacam_claim', '', '/api/device', 0)] };
  });
  on('GET', '/device/me', async ({ request }) => { const device = await deviceFrom(request); return { body: get('SELECT id,name,kind FROM cameras WHERE id=?', device.camera_id) }; });
  on('DELETE', '/cameras/:id', async ({ request, params }) => {
    const ctx = managerial(await context(request)); const camera = cameraFor(ctx, params.id);
    disconnectCamera(camera.id, '관리자가 카메라 연결을 해제했어요.');
    transaction(() => { for (const table of ['devices', 'pairings', 'grants']) run(`DELETE FROM ${table} WHERE camera_id=?`, camera.id); run('DELETE FROM cameras WHERE id=?', camera.id); });
    audit(ctx.homeId, ctx.user.id, 'camera.deleted', camera.name); return { body: { ok: true } };
  });
  on('PATCH', '/cameras/:id', async ({ request, params }) => {
    const ctx = managerial(await context(request)); cameraFor(ctx, params.id);
    const { name } = z.object({ name: z.string().trim().min(1).max(40) }).parse(await body(request));
    run('UPDATE cameras SET name=? WHERE id=?', name, params.id); return { body: { ok: true } };
  });
  on('POST', '/cameras/:id/stop', async ({ request, params }) => {
    const ctx = await context(request); const camera = cameraFor(ctx, params.id);
    if (!scope(ctx.homeId, ctx.user.id, camera.id)?.control) throw fail(403, '촬영을 중지할 권한이 없어요.');
    const source = sourceOf(camera.id); if (!source) throw fail(409, '카메라가 연결되어 있지 않아요.');
    send(source.ws, { type: 'stop-capture' }); closeWatches(camera.id, '촬영을 중지했어요.');
    const status = { ...statusOf(camera, source), capturing: false };
    sockets.setMeta(source.ws, { ...source.m, status }); run('UPDATE cameras SET status=? WHERE id=?', JSON.stringify(status), camera.id);
    audit(ctx.homeId, ctx.user.id, 'camera.stopped', camera.name); return { body: { ok: true } };
  });
  on('GET', '/members', async ({ request }) => {
    const ctx = managerial(await context(request));
    return { body: all('SELECT u.id,u.email,u.name,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.home_id=?', ctx.homeId).map(m => ({ ...m,
      grants: all('SELECT camera_id AS cameraId,video,audio,control FROM grants WHERE home_id=? AND user_id=?', ctx.homeId, m.id).map(g => ({ ...g, video: !!g.video, audio: !!g.audio, control: !!g.control })) })) };
  });
  on('POST', '/invites', async ({ request }) => {
    const ctx = managerial(await context(request));
    const input = z.object({ email: z.string().email().transform(v => v.toLowerCase()), role: z.enum(['admin', 'family']), grants: grantsSchema, hours: z.number().int().min(1).max(168).default(24) }).parse(await body(request));
    if (input.role === 'admin' && ctx.role !== 'owner') throw fail(403, '집 소유자만 관리자를 초대할 수 있어요.');
    for (const grant of input.grants) cameraFor(ctx, grant.cameraId);
    run('DELETE FROM invites WHERE expires<?', now());
    const people = get('SELECT count(*) AS n FROM members WHERE home_id=?', ctx.homeId).n + get('SELECT count(*) AS n FROM invites WHERE home_id=?', ctx.homeId).n;
    if (people >= limits.members) throw fail(409, `가족은 집 하나에 ${limits.members}명까지 함께할 수 있어요. 보낸 초대도 포함해요.`);
    const token = secret(), expires = now() + input.hours * 3600000;
    run('INSERT INTO invites VALUES(?,?,?,?,?,?,?)', await hash(token), ctx.homeId, input.email, input.role, JSON.stringify(input.grants), expires, ctx.user.id);
    audit(ctx.homeId, ctx.user.id, 'member.invited', input.email);
    return { status: 201, body: { token, expires, url: `${publicUrl}/#invite=${token}` } };
  });
  on('POST', '/invites/accept', async ({ request }) => {
    const user = await userFrom(request); const { token } = z.object({ token: z.string().min(32).max(100) }).parse(await body(request));
    const key = await hash(token);
    const invite = get('SELECT * FROM invites WHERE token=? AND expires>?', key, now());
    if (!invite) throw fail(410, '초대 링크가 만료되었거나 이미 사용됐어요.');
    if (invite.email !== user.email) throw fail(403, '초대받은 이메일로 로그인해 주세요.');
    const inviter = get('SELECT role FROM members WHERE home_id=? AND user_id=?', invite.home_id, invite.created_by);
    if (!inviter || !managers.includes(inviter.role) || (invite.role === 'admin' && inviter.role !== 'owner')) throw fail(410, '초대가 취소됐어요.');
    if (get('SELECT 1 FROM members WHERE home_id=? AND user_id=?', invite.home_id, user.id)) throw fail(409, '이미 이 집의 구성원이에요.');
    if (get('SELECT count(*) AS n FROM members WHERE home_id=?', invite.home_id).n >= limits.members) throw fail(409, `이 집은 가족이 ${limits.members}명으로 가득 찼어요.`);
    const grants = JSON.parse(invite.grants).filter(g => get('SELECT 1 FROM cameras WHERE id=? AND home_id=?', g.cameraId, invite.home_id));
    transaction(() => { run('INSERT INTO members VALUES(?,?,?)', invite.home_id, user.id, invite.role); writeGrants(invite.home_id, user.id, grants); run('UPDATE users SET home_id=? WHERE id=?', invite.home_id, user.id); run('DELETE FROM invites WHERE token=?', key); });
    audit(invite.home_id, user.id, 'member.joined', user.name); return { body: { ok: true } };
  });
  function memberIn(ctx, id) {
    const member = get('SELECT m.role,u.name FROM members m JOIN users u ON u.id=m.user_id WHERE m.home_id=? AND m.user_id=?', ctx.homeId, id);
    if (!member) throw fail(404, '구성원을 찾을 수 없어요.');
    return member;
  }
  on('PATCH', '/members/:id', async ({ request, params }) => {
    const ctx = managerial(await context(request)); const member = memberIn(ctx, params.id);
    if (member.role === 'owner' || (member.role === 'admin' && ctx.role !== 'owner')) throw fail(403, '이 구성원의 권한을 변경할 수 없어요.');
    const { role, grants } = z.object({ role: z.enum(['family', 'admin']), grants: grantsSchema }).parse(await body(request));
    if (role === 'admin' && ctx.role !== 'owner') throw fail(403, '집 소유자만 관리자를 지정할 수 있어요.');
    for (const grant of grants) cameraFor(ctx, grant.cameraId);
    transaction(() => { run('UPDATE members SET role=? WHERE home_id=? AND user_id=?', role, ctx.homeId, params.id); writeGrants(ctx.homeId, params.id, grants); });
    disconnectUser(params.id, '권한이 변경되어 시청을 종료했어요. 다시 연결해 주세요.'); audit(ctx.homeId, ctx.user.id, 'member.permissions', member.name);
    return { body: { ok: true } };
  });
  on('DELETE', '/members/:id', async ({ request, params }) => {
    const ctx = managerial(await context(request)); const member = memberIn(ctx, params.id);
    if (member.role === 'owner' || (member.role === 'admin' && ctx.role !== 'owner')) throw fail(403, '이 구성원은 삭제할 수 없어요.');
    transaction(() => { run('DELETE FROM members WHERE home_id=? AND user_id=?', ctx.homeId, params.id); run('DELETE FROM grants WHERE home_id=? AND user_id=?', ctx.homeId, params.id); });
    disconnectUser(params.id, '가족 접근 권한이 해제됐어요.'); audit(ctx.homeId, ctx.user.id, 'member.removed', member.name);
    return { body: { ok: true } };
  });
  on('GET', '/audit', async ({ request }) => {
    const ctx = managerial(await context(request));
    return { body: all('SELECT a.event,a.detail,a.time,u.name AS actor FROM audit a LEFT JOIN users u ON u.id=a.actor WHERE a.home_id=? ORDER BY a.id DESC LIMIT 50', ctx.homeId) };
  });
  on('POST', '/rtc/ticket', async ({ request }) => {
    const ctx = await context(request);
    return { body: { ticket: await issueTicket({ kind: 'viewer', userId: ctx.user.id, homeId: ctx.homeId }), iceServers: await iceServers(ctx.user.id) } };
  });
  on('POST', '/device/ticket', async ({ request }) => {
    const device = await deviceFrom(request);
    return { body: { ticket: await issueTicket({ kind: 'camera', cameraId: device.camera_id, deviceHash: await hash(device.token) }), iceServers: await iceServers(device.camera_id) } };
  });

  async function fetch(request) {
    const url = new URL(request.url);
    const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    try {
      const from = request.headers.get('origin');
      if (from && from !== origin) throw fail(403, '허용되지 않은 요청 주소예요.');
      if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('x-moacam') !== '1') throw fail(403, '요청을 확인할 수 없어요.');
      throttle(request, 'api', 240, 60000);
      for (const route of routes) {
        const match = route.method === request.method && route.re.exec(url.pathname);
        if (!match) continue;
        const result = await route.fn({ request, params: match.groups || {} });
        for (const value of result.cookies || []) headers.append('Set-Cookie', value);
        return new Response(JSON.stringify(result.body), { status: result.status || 200, headers });
      }
      throw fail(404, '찾을 수 없어요.');
    } catch (error) {
      const status = error instanceof z.ZodError ? 400 : error.status || 500;
      if (status === 500) console.error('API operation failed:', error?.name, error?.message);
      const message = status === 500 ? '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' : error instanceof z.ZodError ? '입력한 내용을 확인해 주세요.' : error.message;
      return new Response(JSON.stringify({ error: message, ...(error.code ? { code: error.code } : {}) }), { status, headers });
    }
  }

  // ── 웹소켓 ──
  // /signal?ticket=… 요청을 확인해 소켓에 붙일 meta를 돌려준다. 맞지 않으면 null.
  async function admit(request) {
    const url = new URL(request.url), from = request.headers.get('origin');
    if (url.pathname !== '/signal' || (from && from !== origin)) return null;
    const key = await hash(url.searchParams.get('ticket') || '');
    const row = get('SELECT * FROM tickets WHERE token=?', key);
    if (!row) return null;
    run('DELETE FROM tickets WHERE token=?', key);
    if (row.expires <= now()) return null;
    const identity = JSON.parse(row.identity);
    const valid = identity.kind === 'camera'
      ? get('SELECT 1 FROM devices WHERE token=? AND camera_id=?', identity.deviceHash, identity.cameraId)
      : get('SELECT 1 FROM members WHERE home_id=? AND user_id=?', identity.homeId, identity.userId);
    return valid ? { ...identity, sid: crypto.randomUUID(), since: now() } : null;
  }
  function opened(ws) {
    const m = sockets.meta(ws);
    if (m.kind === 'camera') {
      closeWatches(m.cameraId, '카메라가 다시 연결됐어요.');
      for (const x of live()) if (x.m.kind === 'camera' && x.m.cameraId === m.cameraId && x.m.sid !== m.sid) { send(x.ws, { type: 'revoked', reason: '카메라가 다시 연결됐어요.' }); sockets.close(x.ws, 4003, 'device revoked'); }
      send(ws, { type: 'ready', cameraId: m.cameraId });
    } else send(ws, { type: 'ready', viewerId: crypto.randomUUID() });
  }
  const budgets = new Map();
  function forward(message, target, viewerId, expected) {
    const input = z.object({ description: z.object({ type: z.literal(expected), sdp: z.string().max(50000) }).optional(),
      candidate: z.object({ candidate: z.string().max(2048), sdpMid: z.string().nullable().optional(), sdpMLineIndex: z.number().int().nullable().optional(), usernameFragment: z.string().optional() }).optional() }).parse(message);
    if (!input.description && !input.candidate) throw fail(400, '영상 연결 정보가 없어요.');
    send(target, { type: 'signal', viewerId, ...input });
  }
  function message(ws, raw) {
    const m = sockets.meta(ws); if (!m) return;
    try {
      const budget = budgets.get(m.sid);
      if (!budget || now() - budget.start > 2000) budgets.set(m.sid, { start: now(), n: 1 });
      else if (++budget.n > 100) throw fail(429, '연결 요청이 너무 많아요.');
      const text = typeof raw === 'string' ? raw : decoder.decode(raw);
      if (text === 'ping') return;
      const message = JSON.parse(text);
      if (m.kind === 'camera') {
        if (!get('SELECT 1 FROM devices WHERE token=? AND camera_id=?', m.deviceHash, m.cameraId) || sourceOf(m.cameraId)?.m.sid !== m.sid) throw fail(403, '카메라 연결이 해제됐어요.');
        if (message.type === 'status') {
          const status = statusSchema.parse(message.status), camera = get('SELECT kind FROM cameras WHERE id=?', m.cameraId);
          if (status.source !== camera.kind) throw fail(400, '카메라 유형이 일치하지 않아요.');
          const at = now(), next = { ...m, status, statusAt: at };
          if (!m.persistedAt || at - m.persistedAt >= persistEvery || m.status?.capturing !== status.capturing) {
            run('UPDATE cameras SET status=?,last_seen=? WHERE id=?', JSON.stringify(status), at, m.cameraId); next.persistedAt = at;
          }
          sockets.setMeta(ws, next);
          if (!status.capturing) closeWatches(m.cameraId, '카메라 촬영이 중지됐어요.');
        } else if (message.type === 'signal') {
          const watch = get('SELECT * FROM watches WHERE id=?', String(message.viewerId));
          if (!watch || watch.camera_id !== m.cameraId || watch.source_sid !== m.sid) throw fail(403, '허용되지 않은 영상 연결이에요.');
          forward(message, bySid(watch.sid)?.ws, watch.id, 'offer');
        }
        return;
      }
      if (message.type === 'watch') {
        for (const w of all('SELECT id FROM watches WHERE sid=?', m.sid)) endWatch(w.id);
        const camera = get('SELECT * FROM cameras WHERE id=? AND home_id=?', String(message.cameraId), m.homeId);
        const permissions = camera && scope(m.homeId, m.userId, camera.id);
        if (!permissions || (!permissions.video && !permissions.audio)) throw fail(403, '이 카메라를 볼 권한이 없어요.');
        const source = sourceOf(camera.id);
        if (!online(source) || !statusOf(camera, source).capturing) throw fail(409, '카메라가 촬영 중이 아니에요.');
        if (get('SELECT count(*) AS n FROM watches WHERE camera_id=?', camera.id).n >= limits.viewersPerCamera) throw fail(409, `지금 ${limits.viewersPerCamera}명이 이 카메라를 보고 있어요. 한 명이 나가면 볼 수 있어요.`);
        if (get('SELECT count(*) AS n FROM watches WHERE home_id=?', m.homeId).n >= limits.viewersPerHome) throw fail(409, `우리 집 카메라를 지금 ${limits.viewersPerHome}명이 보고 있어요. 한 명이 나가면 볼 수 있어요.`);
        const id = crypto.randomUUID();
        run('INSERT INTO watches VALUES(?,?,?,?,?,?,?,?,?)', id, m.sid, source.m.sid, camera.id, m.userId, m.homeId, JSON.stringify(permissions), now() + limits.watchMs, 0);
        send(ws, { type: 'watching', viewerId: id, permissions }); send(source.ws, { type: 'watch', viewerId: id, permissions });
        audit(camera.home_id, m.userId, 'camera.viewed', camera.name); reschedule();
      } else if (message.type === 'continue') {
        // "계속 볼까요?"에 답했다: 다음 확인까지 다시 센다.
        run('UPDATE watches SET check_at=?,asked=0 WHERE sid=?', now() + limits.watchMs, m.sid); reschedule();
      } else if (message.type === 'unwatch') {
        for (const w of all('SELECT id FROM watches WHERE sid=?', m.sid)) endWatch(w.id);
      } else if (message.type === 'signal') {
        const watch = get('SELECT * FROM watches WHERE id=?', String(message.viewerId));
        if (!watch || watch.sid !== m.sid) throw fail(403, '허용되지 않은 영상 연결이에요.');
        const permissions = scope(watch.home_id, m.userId, watch.camera_id);
        if (!permissions || (!permissions.audio && !permissions.video)) { endWatch(watch.id, '시청 권한이 해제됐어요.'); return; }
        forward(message, bySid(watch.source_sid)?.ws, watch.id, 'answer');
      }
    } catch (error) {
      send(ws, { type: 'error', message: error instanceof z.ZodError ? '기기 상태를 확인할 수 없어요.' : error.status ? error.message : '연결 요청을 처리하지 못했어요.' });
    }
  }
  function closed(ws) {
    const m = sockets.meta(ws); if (!m) return;
    budgets.delete(m.sid);
    endWhere('sid', m.sid);
    endWhere('source_sid', m.sid, '카메라 연결이 끊겼어요.');
    if (m.kind === 'camera' && m.status && !sourceOf(m.cameraId)) run('UPDATE cameras SET status=?,last_seen=? WHERE id=?', JSON.stringify(m.status), Math.max(m.statusAt, sockets.lastPing(ws) || 0), m.cameraId);
  }
  // 예약한 시각에 불린다: 오래 켠 시청에 계속 볼지 묻고, 권한이 사라졌거나 카메라가 끊긴 시청을 정리한다.
  function tick() {
    const at = now();
    run('DELETE FROM tickets WHERE expires<?', at); run('DELETE FROM pairings WHERE expires<?', at); run('DELETE FROM invites WHERE expires<?', at);
    for (const watch of all('SELECT * FROM watches')) {
      const viewer = bySid(watch.sid);
      if (!viewer) { endWatch(watch.id); continue; }
      const permissions = scope(watch.home_id, watch.user_id, watch.camera_id);
      if (!permissions || (!permissions.video && !permissions.audio) || !online(bySid(watch.source_sid))) { endWatch(watch.id, '접근 권한 또는 카메라 연결이 만료됐어요.'); continue; }
      if (at < watch.check_at) continue;
      if (!watch.asked) { run('UPDATE watches SET asked=1 WHERE id=?', watch.id); send(viewer.ws, { type: 'still-watching', viewerId: watch.id, seconds: Math.round(limits.answerMs / 1000) }); }
      else if (at >= watch.check_at + limits.answerMs) endWatch(watch.id, '오래 켜 두어 시청을 끝냈어요. 다시 보려면 시청 시작을 눌러 주세요.');
    }
    reschedule();
  }

  return { fetch, admit, opened, message, closed, tick, limits };
}

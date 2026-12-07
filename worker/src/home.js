// 집 하나의 서버: 카메라·가족·권한·초대·기록·시그널링·시청 한도.
// 집마다 따로 하나씩 돈다(Cloudflare에서는 집마다 Durable Object 하나). 다른 집의 데이터는 볼 수 없다.
// 로그인 확인은 앞단(front.js)이 마치고, 여기에는 확인된 사용자 {id,email,name}와 집 ID만 넘어온다.
// 저장소(db)와 웹소켓(sockets)은 바깥에서 넣어 준다. Cloudflare(worker.js)와 Node(node.mjs)에서 같은 코드가 돈다.
import { z } from 'zod';
import { hash, homeToken, fail, outcome, messages } from './common.js';

const decoder = new TextDecoder();
const permissionsSchema = z.object({ video: z.boolean(), audio: z.boolean(), control: z.boolean() });
const grantsSchema = z.array(z.object({ cameraId: z.string().uuid(), ...permissionsSchema.shape })).max(20);
const tokenSchema = z.string().min(32).max(120);
const statusSchema = z.object({
  capturing: z.boolean(), microphone: z.boolean(), battery: z.number().min(0).max(100).nullable(),
  charging: z.boolean().nullable(), display: z.enum(['visible', 'hidden', 'on', 'off', 'unknown']),
  wakeLock: z.boolean(), source: z.enum(['android', 'web']), error: z.string().max(120).nullable().optional(),
});
const fullPermissions = { video: true, audio: true, control: true };
const managers = ['owner', 'admin'];

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY,name TEXT NOT NULL)',
  // 이름·이메일은 사람 객체에 있는 값을 요청 때마다 맞춰 둔 사본이다(가족 목록에 보여 주려고).
  'CREATE TABLE IF NOT EXISTS members(home_id TEXT NOT NULL,user_id TEXT NOT NULL,role TEXT NOT NULL,name TEXT NOT NULL,email TEXT NOT NULL,PRIMARY KEY(home_id,user_id))',
  "CREATE TABLE IF NOT EXISTS cameras(id TEXT PRIMARY KEY,home_id TEXT NOT NULL,name TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL DEFAULT '{}',last_seen INTEGER NOT NULL DEFAULT 0)",
  'CREATE TABLE IF NOT EXISTS grants(home_id TEXT NOT NULL,user_id TEXT NOT NULL,camera_id TEXT NOT NULL,video INTEGER NOT NULL,audio INTEGER NOT NULL,control INTEGER NOT NULL,PRIMARY KEY(user_id,camera_id))',
  'CREATE TABLE IF NOT EXISTS devices(token TEXT PRIMARY KEY,camera_id TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS pairings(id TEXT PRIMARY KEY,token TEXT UNIQUE NOT NULL,claim TEXT,camera_id TEXT NOT NULL,phase TEXT NOT NULL,expires INTEGER NOT NULL,agent TEXT)',
  'CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY,home_id TEXT NOT NULL,email TEXT NOT NULL,role TEXT NOT NULL,grants TEXT NOT NULL,expires INTEGER NOT NULL,created_by TEXT NOT NULL)',
  // 기록에는 한 사람의 이름을 그때 값으로 함께 적는다(그 사람이 집을 떠나도 기록은 읽히도록).
  'CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,home_id TEXT NOT NULL,actor TEXT NOT NULL,actor_name TEXT,event TEXT NOT NULL,detail TEXT NOT NULL,time INTEGER NOT NULL)',
  // 웹소켓 입장권(30초 일회용)과 진행 중인 시청. 서버가 쉬었다 깨어나도 이어지도록 메모리가 아니라 DB에 둔다.
  'CREATE TABLE IF NOT EXISTS tickets(token TEXT PRIMARY KEY,identity TEXT NOT NULL,expires INTEGER NOT NULL)',
  // AI 안전 알림. 카메라 기기 안에서 AI가 감지한 일(낙상 의심·장시간 무동작·위험 소리·반려동물 이상행동)을 적는다.
  // 영상과 사진은 보관하지 않는다. 사진은 생성형 AI 상황 설명에만 잠깐 쓰고 버린다.
  'CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY,home_id TEXT NOT NULL,camera_id TEXT NOT NULL,camera_name TEXT NOT NULL,kind TEXT NOT NULL,level TEXT NOT NULL,confidence REAL NOT NULL,detail TEXT NOT NULL,summary TEXT,time INTEGER NOT NULL,ack_name TEXT,ack_at INTEGER)',
  'CREATE TABLE IF NOT EXISTS watches(id TEXT PRIMARY KEY,sid TEXT NOT NULL,source_sid TEXT NOT NULL,camera_id TEXT NOT NULL,user_id TEXT NOT NULL,home_id TEXT NOT NULL,permissions TEXT NOT NULL,check_at INTEGER NOT NULL,asked INTEGER NOT NULL)',
];
const HOME_TABLES = ['cameras', 'members', 'grants', 'invites', 'audit', 'watches', 'alerts'];

// ── AI 안전 감지 ──
// 감지는 카메라 기기 안에서 돈다(영상이 집 밖으로 나가지 않는다). 서버는 설정을 나눠 주고, 알림을 받아 적고, 가족에게 바로 알린다.
export const ALERT_KINDS = {
  fall: { level: 'critical', label: '낙상 의심' },
  'no-motion': { level: 'critical', label: '장시간 움직임 없음' },
  'distress-sound': { level: 'critical', label: '비명·도움 요청 소리' },
  'impact-sound': { level: 'warning', label: '충격·파손 소리' },
  night: { level: 'warning', label: '야간 이상 활동' },
  'pet-restless': { level: 'warning', label: '반려동물 불안 행동' },
  'pet-barking': { level: 'warning', label: '반려동물 지속 짖음·울음' },
  'pet-inactive': { level: 'warning', label: '반려동물 장시간 무반응' },
  test: { level: 'info', label: '감지 시험' },
};
export const defaultAi = { enabled: true, fall: true, inactivity: true, inactivityMin: 30, night: true, nightStart: 0, nightEnd: 5, pet: true, sound: true, describe: true };
const aiSchema = z.object({
  enabled: z.boolean(), fall: z.boolean(), inactivity: z.boolean(), inactivityMin: z.number().int().min(1).max(720),
  night: z.boolean(), nightStart: z.number().int().min(0).max(23), nightEnd: z.number().int().min(0).max(23),
  pet: z.boolean(), sound: z.boolean(), describe: z.boolean(),
});
const alertSchema = z.object({
  kind: z.enum(Object.keys(ALERT_KINDS)), confidence: z.number().min(0).max(1), detail: z.string().trim().max(160).default(''),
  // 생성형 AI 상황 설명용 사진 한 장(JPEG base64). 서버는 저장하지 않는다.
  snapshot: z.string().max(400000).regex(/^[A-Za-z0-9+/=]+$/).optional(),
});
const aiOf = camera => ({ ...defaultAi, ...JSON.parse(camera.ai || '{}') });

export const defaultLimits = { cameras: 4, members: 6, viewersPerCamera: 3, viewersPerHome: 5, watchMs: 30 * 60000, answerMs: 60000 };

/**
 * db: { all(sql, ...args) → rows, run(sql, ...args), transaction(fn) }
 * sockets: { list() → 열린 소켓들, meta(ws), setMeta(ws, meta), send(ws, value), close(ws, code, reason), lastPing(ws) → ms }
 * schedule(at): at(ms)에 tick()을 부르도록 예약한다(하나만 유지).
 * notify(userId, homeId, role|null): 그 사람 객체에 이 집에서의 역할이 바뀌었거나(null이면) 빠졌다고 알린다.
 */
export function createHome(options) {
  const { db, sockets, schedule, now = Date.now } = options;
  const notify = options.notify || (async () => {});
  const publicUrl = options.publicUrl || 'http://localhost:8080';
  const origin = new URL(publicUrl).origin, secure = publicUrl.startsWith('https:');
  const limits = { ...defaultLimits, ...Object.fromEntries(Object.entries(options.limits || {}).filter(([, v]) => v)) };
  const liveWindow = options.liveWindowMs ?? 75000, sweep = options.sweepMs ?? 60000, persistEvery = options.persistMs ?? 5 * 60000;
  const iceServers = options.iceServers || (async () => [{ urls: 'stun:stun.cloudflare.com:3478' }]);
  // describe(jpegBase64, kind) → 한국어 상황 설명 한 줄. 생성형 AI 키가 있을 때만 넣어 준다.
  const describe = options.describe || null;
  const alertCooldown = options.alertCooldownMs ?? 3 * 60000, alertsPerHour = options.alertsPerHour ?? 30;
  for (const statement of SCHEMA) db.run(statement);
  // 예전 집 객체에는 cameras.ai 칸이 없다. 있으면 그대로 둔다.
  try { db.run("ALTER TABLE cameras ADD COLUMN ai TEXT NOT NULL DEFAULT '{}'"); } catch { /* 이미 있음 */ }

  const all = (sql, ...args) => db.all(sql, ...args);
  const get = (sql, ...args) => db.all(sql, ...args)[0];
  const run = (sql, ...args) => db.run(sql, ...args);
  const transaction = fn => db.transaction(fn);
  // 기록은 90일만 둔다(개인정보처리방침에 적은 보관 기간). 새 기록을 적을 때 오래된 것을 지운다.
  const auditDays = 90;
  function audit(home, actor, event, detail = '') {
    run('DELETE FROM audit WHERE home_id=? AND time<?', home, now() - auditDays * 86400000);
    run('INSERT INTO audit(home_id,actor,actor_name,event,detail,time) VALUES(?,?,(SELECT name FROM members WHERE home_id=? AND user_id=?),?,?,?)', home, actor, home, actor, event, detail, now());
  }
  const tell = async (userId, homeId, role) => { try { await notify(userId, homeId, role); } catch (error) { console.error('notify failed:', error?.message); } };

  function context(call) {
    const { user, homeId } = call;
    if (!user?.id || !homeId) throw fail(401, '로그인이 필요해요.');
    const member = get('SELECT role,name,email FROM members WHERE home_id=? AND user_id=?', homeId, user.id);
    if (!member) throw fail(403, '이 집에 접근할 권한이 없어요.', 'not-member');
    if (member.name !== user.name || member.email !== user.email) run('UPDATE members SET name=?,email=? WHERE home_id=? AND user_id=?', user.name, user.email, homeId, user.id);
    return { user, homeId, role: member.role };
  }
  async function deviceFrom(call) {
    const device = call.device && get('SELECT d.camera_id,c.home_id FROM devices d JOIN cameras c ON c.id=d.camera_id WHERE d.token=?', await hash(call.device));
    if (!device) throw fail(401, messages.device);
    return { ...device, token: call.device };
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
  // 이 집에서 앱·웹을 열어 둔 사람 중 그 카메라를 볼 수 있는 사람에게 보낸다.
  function broadcast(homeId, cameraId, value) {
    for (const x of live()) {
      if (x.m.kind !== 'viewer' || x.m.homeId !== homeId) continue;
      const p = scope(homeId, x.m.userId, cameraId);
      if (p && (p.video || p.audio)) send(x.ws, value);
    }
  }
  async function raise(m, input) {
    const camera = get('SELECT id,name,ai FROM cameras WHERE id=?', m.cameraId); if (!camera) return;
    const ai = aiOf(camera); if (!ai.enabled && input.kind !== 'test') return;
    const at = now(), kind = ALERT_KINDS[input.kind];
    const recent = get('SELECT max(time) AS t FROM alerts WHERE camera_id=? AND kind=?', camera.id, input.kind).t || 0;
    if (input.kind !== 'test' && at - recent < alertCooldown) return;
    if (get('SELECT count(*) AS n FROM alerts WHERE camera_id=? AND time>?', camera.id, at - 3600000).n >= alertsPerHour) return;
    run('DELETE FROM alerts WHERE home_id=? AND time<?', m.homeId, at - auditDays * 86400000);
    run('INSERT INTO alerts(home_id,camera_id,camera_name,kind,level,confidence,detail,time) VALUES(?,?,?,?,?,?,?,?)', m.homeId, camera.id, camera.name, input.kind, kind.level, input.confidence, input.detail, at);
    const id = get('SELECT last_insert_rowid() AS id').id;
    const row = () => get('SELECT * FROM alerts WHERE id=?', id);
    const shape = a => ({ id: a.id, cameraId: a.camera_id, cameraName: a.camera_name, kind: a.kind, level: a.level, label: ALERT_KINDS[a.kind]?.label || a.kind,
      confidence: a.confidence, detail: a.detail, summary: a.summary, time: a.time, ackName: a.ack_name, ackAt: a.ack_at });
    broadcast(m.homeId, camera.id, { type: 'alert', alert: shape(row()) });
    if (describe && ai.describe && input.snapshot) {
      try {
        const summary = String(await describe(input.snapshot, input.kind, kind.label) || '').trim().slice(0, 200);
        if (summary && get('SELECT 1 FROM alerts WHERE id=?', id)) { run('UPDATE alerts SET summary=? WHERE id=?', summary, id); broadcast(m.homeId, camera.id, { type: 'alert', alert: shape(row()) }); }
      } catch (error) { console.error('describe failed:', error?.message); }
    }
  }
  function reschedule() {
    const rows = all('SELECT check_at,asked FROM watches');
    if (!rows.length) return;
    const due = Math.min(now() + sweep, ...rows.map(r => r.asked ? r.check_at + limits.answerMs : r.check_at));
    schedule(Math.max(due, now() + 10));
  }
  async function issueTicket(identity) {
    const token = homeToken(identity.homeId);
    run('DELETE FROM tickets WHERE expires<?', now());
    run('INSERT INTO tickets VALUES(?,?,?)', await hash(token), JSON.stringify(identity), now() + 30000);
    return token;
  }

  // ── API ──
  // 앞단이 "METHOD /경로 모양"을 key로, 경로 속 값은 params로, 입력은 body로 넘긴다.
  const routes = new Map();
  const on = (key, fn) => routes.set(key, fn);

  on('GET /me', ({ call }) => {
    const ctx = context(call);
    return { body: { role: ctx.role, home: get('SELECT * FROM homes WHERE id=?', ctx.homeId) } };
  });
  on('GET /cameras', ({ call }) => {
    const ctx = context(call);
    const cameras = all('SELECT * FROM cameras WHERE home_id=? ORDER BY rowid', ctx.homeId).map(c => {
      const permissions = scope(ctx.homeId, ctx.user.id, c.id), source = sourceOf(c.id), isOnline = online(source);
      return { id: c.id, name: c.name, kind: c.kind, permissions, online: isOnline, lastSeen: isOnline ? activity(source) : c.last_seen,
        status: statusOf(c, source), viewers: get('SELECT count(*) AS n FROM watches WHERE camera_id=?', c.id).n,
        ai: aiOf(c), alerts: get('SELECT count(*) AS n FROM alerts WHERE camera_id=? AND ack_at IS NULL AND time>?', c.id, now() - 86400000).n,
        pending: managers.includes(ctx.role) ? get("SELECT id,agent,phase FROM pairings WHERE camera_id=? AND phase='claimed' AND expires>?", c.id, now()) || null : null };
    }).filter(c => managers.includes(ctx.role) || c.permissions.video || c.permissions.audio || c.permissions.control);
    return { body: cameras };
  });
  async function createPairing(homeId, cameraId) {
    const token = homeToken(homeId), id = crypto.randomUUID(), expires = now() + 10 * 60000;
    run('DELETE FROM pairings WHERE camera_id=? OR expires<?', cameraId, now());
    run('INSERT INTO pairings(id,token,camera_id,phase,expires) VALUES(?,?,?,?,?)', id, await hash(token), cameraId, 'waiting', expires);
    return { pairingId: id, token, expires, url: `${publicUrl}/camera#pair=${token}` };
  }
  on('POST /cameras', async ({ call, body }) => {
    const ctx = managerial(context(call));
    const { name, kind } = z.object({ name: z.string().trim().min(1).max(40), kind: z.enum(['web', 'android']) }).parse(body);
    if (get('SELECT count(*) AS n FROM cameras WHERE home_id=?', ctx.homeId).n >= limits.cameras) throw fail(409, `카메라는 집 하나에 ${limits.cameras}대까지 등록할 수 있어요.`);
    const id = crypto.randomUUID(); run('INSERT INTO cameras(id,home_id,name,kind) VALUES(?,?,?,?)', id, ctx.homeId, name, kind);
    const pairing = await createPairing(ctx.homeId, id); audit(ctx.homeId, ctx.user.id, 'camera.created', name);
    return { status: 201, body: { cameraId: id, ...pairing } };
  });
  on('POST /cameras/:id/pairing', async ({ call, params }) => {
    const ctx = managerial(context(call)); cameraFor(ctx, params.id);
    return { body: await createPairing(ctx.homeId, params.id) };
  });
  on('POST /pairings/:id/approve', ({ call, params }) => {
    const ctx = managerial(context(call));
    const pair = get("SELECT p.* FROM pairings p JOIN cameras c ON c.id=p.camera_id WHERE p.id=? AND c.home_id=? AND p.phase='claimed' AND p.expires>?", params.id, ctx.homeId, now());
    if (!pair) throw fail(404, '만료되었거나 이미 처리한 연결 요청이에요.');
    run("UPDATE pairings SET phase='approved' WHERE id=?", pair.id);
    audit(ctx.homeId, ctx.user.id, 'camera.approved', get('SELECT name FROM cameras WHERE id=?', pair.camera_id).name);
    return { body: { ok: true } };
  });
  on('POST /device/claim', async ({ call, body }) => {
    const { token } = z.object({ token: tokenSchema }).parse(body);
    const pair = get("SELECT * FROM pairings WHERE token=? AND phase='waiting' AND expires>?", await hash(token), now());
    if (!pair) throw fail(410, messages.pairLink);
    const claim = homeToken(get('SELECT home_id FROM cameras WHERE id=?', pair.camera_id).home_id);
    run("UPDATE pairings SET claim=?,phase='claimed',agent=? WHERE id=?", await hash(claim), (call.agent || 'Android 앱').slice(0, 160), pair.id);
    return { body: { claim, pairingId: pair.id, cameraId: pair.camera_id }, cookies: [cookie('moacam_claim', claim, '/api/device', 600)] };
  });
  async function claimed(call) {
    const pair = call.claim && get('SELECT * FROM pairings WHERE claim=? AND expires>?', await hash(call.claim), now());
    if (!pair) throw fail(410, messages.claim);
    return pair;
  }
  on('GET /device/claim', async ({ call }) => ({ body: { phase: (await claimed(call)).phase } }));
  on('POST /device/activate', async ({ call }) => {
    const pair = await claimed(call); if (pair.phase !== 'approved') throw fail(409, '관리자의 연결 승인이 필요해요.');
    const credential = homeToken(get('SELECT home_id FROM cameras WHERE id=?', pair.camera_id).home_id), digest = await hash(credential);
    disconnectCamera(pair.camera_id, '카메라를 새 기기에 연결했어요.');
    transaction(() => { run('DELETE FROM devices WHERE camera_id=?', pair.camera_id); run('INSERT INTO devices VALUES(?,?)', digest, pair.camera_id); run("UPDATE pairings SET phase='completed',claim=NULL WHERE id=?", pair.id); });
    return { body: { credential, cameraId: pair.camera_id }, cookies: [cookie('moacam_device', credential, '/api/device', 365 * 86400), cookie('moacam_claim', '', '/api/device', 0)] };
  });
  on('GET /device/me', async ({ call }) => {
    const device = await deviceFrom(call); const camera = get('SELECT id,name,kind,ai FROM cameras WHERE id=?', device.camera_id);
    return { body: { id: camera.id, name: camera.name, kind: camera.kind, ai: aiOf(camera) } };
  });
  // 카메라별 AI 감지 설정. 관리자만 바꾸고, 켜져 있는 카메라 기기에 바로 보낸다.
  on('PATCH /cameras/:id/ai', ({ call, params, body }) => {
    const ctx = managerial(context(call)); const camera = cameraFor(ctx, params.id);
    const ai = aiSchema.parse({ ...aiOf(camera), ...body });
    run('UPDATE cameras SET ai=? WHERE id=?', JSON.stringify(ai), camera.id);
    send(sourceOf(camera.id)?.ws, { type: 'ai-config', ai });
    audit(ctx.homeId, ctx.user.id, 'camera.ai', `${camera.name} · ${ai.enabled ? 'AI 감지 켬' : 'AI 감지 끔'}`);
    return { body: { ai } };
  });
  // AI 안전 알림 목록. 그 카메라의 영상을 볼 수 있는 사람에게만 보여 준다.
  const canSee = (ctx, cameraId) => { const p = scope(ctx.homeId, ctx.user.id, cameraId); return !!p && (p.video || p.audio); };
  const alertRow = a => ({ id: a.id, cameraId: a.camera_id, cameraName: a.camera_name, kind: a.kind, level: a.level, label: ALERT_KINDS[a.kind]?.label || a.kind,
    confidence: a.confidence, detail: a.detail, summary: a.summary, time: a.time, ackName: a.ack_name, ackAt: a.ack_at });
  on('GET /alerts', ({ call }) => {
    const ctx = context(call);
    run('DELETE FROM alerts WHERE home_id=? AND time<?', ctx.homeId, now() - auditDays * 86400000);
    return { body: all('SELECT * FROM alerts WHERE home_id=? ORDER BY id DESC LIMIT 100', ctx.homeId).filter(a => canSee(ctx, a.camera_id)).slice(0, 50).map(alertRow) };
  });
  on('POST /alerts/:id/ack', ({ call, params }) => {
    const ctx = context(call);
    const alert = get('SELECT * FROM alerts WHERE id=? AND home_id=?', Number(params.id), ctx.homeId);
    if (!alert || !canSee(ctx, alert.camera_id)) throw fail(404, '알림을 찾을 수 없어요.');
    if (!alert.ack_at) {
      const name = get('SELECT name FROM members WHERE home_id=? AND user_id=?', ctx.homeId, ctx.user.id)?.name || '가족';
      run('UPDATE alerts SET ack_name=?,ack_at=? WHERE id=?', name, now(), alert.id);
      broadcast(ctx.homeId, alert.camera_id, { type: 'alert', alert: alertRow(get('SELECT * FROM alerts WHERE id=?', alert.id)) });
    }
    return { body: alertRow(get('SELECT * FROM alerts WHERE id=?', alert.id)) };
  });
  on('DELETE /cameras/:id', ({ call, params }) => {
    const ctx = managerial(context(call)); const camera = cameraFor(ctx, params.id);
    disconnectCamera(camera.id, '관리자가 카메라 연결을 해제했어요.');
    transaction(() => { for (const table of ['devices', 'pairings', 'grants', 'alerts']) run(`DELETE FROM ${table} WHERE camera_id=?`, camera.id); run('DELETE FROM cameras WHERE id=?', camera.id); });
    audit(ctx.homeId, ctx.user.id, 'camera.deleted', camera.name); return { body: { ok: true } };
  });
  on('PATCH /cameras/:id', ({ call, params, body }) => {
    const ctx = managerial(context(call)); cameraFor(ctx, params.id);
    const { name } = z.object({ name: z.string().trim().min(1).max(40) }).parse(body);
    run('UPDATE cameras SET name=? WHERE id=?', name, params.id); return { body: { ok: true } };
  });
  on('POST /cameras/:id/stop', ({ call, params }) => {
    const ctx = context(call); const camera = cameraFor(ctx, params.id);
    if (!scope(ctx.homeId, ctx.user.id, camera.id)?.control) throw fail(403, '촬영을 중지할 권한이 없어요.');
    const source = sourceOf(camera.id); if (!source) throw fail(409, '카메라가 연결되어 있지 않아요.');
    send(source.ws, { type: 'stop-capture' }); closeWatches(camera.id, '촬영을 중지했어요.');
    const status = { ...statusOf(camera, source), capturing: false };
    sockets.setMeta(source.ws, { ...source.m, status }); run('UPDATE cameras SET status=? WHERE id=?', JSON.stringify(status), camera.id);
    audit(ctx.homeId, ctx.user.id, 'camera.stopped', camera.name); return { body: { ok: true } };
  });
  on('GET /members', ({ call }) => {
    const ctx = managerial(context(call));
    return { body: all('SELECT user_id AS id,email,name,role FROM members WHERE home_id=? ORDER BY rowid', ctx.homeId).map(m => ({ ...m,
      grants: all('SELECT camera_id AS cameraId,video,audio,control FROM grants WHERE home_id=? AND user_id=?', ctx.homeId, m.id).map(g => ({ ...g, video: !!g.video, audio: !!g.audio, control: !!g.control })) })) };
  });
  on('POST /invites', async ({ call, body }) => {
    const ctx = managerial(context(call));
    const input = z.object({ email: z.string().email().transform(v => v.toLowerCase()), role: z.enum(['admin', 'family']), grants: grantsSchema, hours: z.number().int().min(1).max(168).default(24) }).parse(body);
    if (input.role === 'admin' && ctx.role !== 'owner') throw fail(403, '집 소유자만 관리자를 초대할 수 있어요.');
    for (const grant of input.grants) cameraFor(ctx, grant.cameraId);
    run('DELETE FROM invites WHERE expires<?', now());
    const people = get('SELECT count(*) AS n FROM members WHERE home_id=?', ctx.homeId).n + get('SELECT count(*) AS n FROM invites WHERE home_id=?', ctx.homeId).n;
    if (people >= limits.members) throw fail(409, `가족은 집 하나에 ${limits.members}명까지 함께할 수 있어요. 보낸 초대도 포함해요.`);
    const token = homeToken(ctx.homeId), expires = now() + input.hours * 3600000;
    run('INSERT INTO invites VALUES(?,?,?,?,?,?,?)', await hash(token), ctx.homeId, input.email, input.role, JSON.stringify(input.grants), expires, ctx.user.id);
    audit(ctx.homeId, ctx.user.id, 'member.invited', input.email);
    return { status: 201, body: { token, expires, url: `${publicUrl}/#invite=${token}` } };
  });
  function memberIn(ctx, id) {
    const member = get('SELECT role,name FROM members WHERE home_id=? AND user_id=?', ctx.homeId, id);
    if (!member) throw fail(404, '구성원을 찾을 수 없어요.');
    return member;
  }
  on('PATCH /members/:id', async ({ call, params, body }) => {
    const ctx = managerial(context(call)); const member = memberIn(ctx, params.id);
    if (member.role === 'owner' || (member.role === 'admin' && ctx.role !== 'owner')) throw fail(403, '이 구성원의 권한을 변경할 수 없어요.');
    const { role, grants } = z.object({ role: z.enum(['family', 'admin']), grants: grantsSchema }).parse(body);
    if (role === 'admin' && ctx.role !== 'owner') throw fail(403, '집 소유자만 관리자를 지정할 수 있어요.');
    for (const grant of grants) cameraFor(ctx, grant.cameraId);
    transaction(() => { run('UPDATE members SET role=? WHERE home_id=? AND user_id=?', role, ctx.homeId, params.id); writeGrants(ctx.homeId, params.id, grants); });
    disconnectUser(params.id, '권한이 변경되어 시청을 종료했어요. 다시 연결해 주세요.'); audit(ctx.homeId, ctx.user.id, 'member.permissions', member.name);
    if (role !== member.role) await tell(params.id, ctx.homeId, role);
    return { body: { ok: true } };
  });
  on('DELETE /members/:id', async ({ call, params }) => {
    const ctx = managerial(context(call)); const member = memberIn(ctx, params.id);
    if (member.role === 'owner' || (member.role === 'admin' && ctx.role !== 'owner')) throw fail(403, '이 구성원은 삭제할 수 없어요.');
    transaction(() => { run('DELETE FROM members WHERE home_id=? AND user_id=?', ctx.homeId, params.id); run('DELETE FROM grants WHERE home_id=? AND user_id=?', ctx.homeId, params.id); });
    disconnectUser(params.id, '가족 접근 권한이 해제됐어요.'); audit(ctx.homeId, ctx.user.id, 'member.removed', member.name);
    await tell(params.id, ctx.homeId, null);
    return { body: { ok: true } };
  });
  on('GET /audit', ({ call }) => {
    const ctx = managerial(context(call));
    return { body: all('SELECT event,detail,time,actor_name AS actor FROM audit WHERE home_id=? ORDER BY id DESC LIMIT 50', ctx.homeId) };
  });
  on('POST /rtc/ticket', async ({ call }) => {
    const ctx = context(call);
    return { body: { ticket: await issueTicket({ kind: 'viewer', userId: ctx.user.id, homeId: ctx.homeId }), iceServers: await iceServers(ctx.user.id) } };
  });
  on('POST /device/ticket', async ({ call }) => {
    const device = await deviceFrom(call);
    return { body: { ticket: await issueTicket({ kind: 'camera', cameraId: device.camera_id, homeId: device.home_id, deviceHash: await hash(device.token) }), iceServers: await iceServers(device.camera_id) } };
  });

  // call: { key, params, body, user, homeId, device, claim, agent }
  const api = call => outcome(() => {
    const route = routes.get(call.key);
    if (!route) throw fail(404, '찾을 수 없어요.');
    return route({ call, params: call.params || {}, body: call.body || {} });
  });

  // ── 사람 객체가 부르는 것 ──
  // 가입할 때 내 집을 만든다. 같은 집 ID로 두 번 불러도 하나만 생긴다.
  const create = ({ homeId, user }) => outcome(() => {
    if (!get('SELECT 1 FROM homes WHERE id=?', homeId)) transaction(() => {
      run('INSERT INTO homes VALUES(?,?)', homeId, `${user.name}의 집`);
      run('INSERT INTO members VALUES(?,?,?,?,?)', homeId, user.id, 'owner', user.name, user.email);
    });
    return { body: { home: get('SELECT id,name FROM homes WHERE id=?', homeId), role: 'owner' } };
  });
  const accept = ({ user, token }) => outcome(async () => {
    const key = await hash(tokenSchema.parse(token));
    const invite = get('SELECT * FROM invites WHERE token=? AND expires>?', key, now());
    if (!invite) throw fail(410, messages.invite);
    if (invite.email !== user.email) throw fail(403, '초대받은 이메일로 로그인해 주세요.');
    const inviter = get('SELECT role FROM members WHERE home_id=? AND user_id=?', invite.home_id, invite.created_by);
    if (!inviter || !managers.includes(inviter.role) || (invite.role === 'admin' && inviter.role !== 'owner')) throw fail(410, '초대가 취소됐어요.');
    if (get('SELECT 1 FROM members WHERE home_id=? AND user_id=?', invite.home_id, user.id)) throw fail(409, '이미 이 집의 구성원이에요.');
    if (get('SELECT count(*) AS n FROM members WHERE home_id=?', invite.home_id).n >= limits.members) throw fail(409, `이 집은 가족이 ${limits.members}명으로 가득 찼어요.`);
    const grants = JSON.parse(invite.grants).filter(g => get('SELECT 1 FROM cameras WHERE id=? AND home_id=?', g.cameraId, invite.home_id));
    transaction(() => { run('INSERT INTO members VALUES(?,?,?,?,?)', invite.home_id, user.id, invite.role, user.name, user.email); writeGrants(invite.home_id, user.id, grants); run('DELETE FROM invites WHERE token=?', key); });
    audit(invite.home_id, user.id, 'member.joined', user.name);
    return { body: { home: get('SELECT id,name FROM homes WHERE id=?', invite.home_id), role: invite.role } };
  });
  // 계정 삭제. 소유자면 집을 통째로 지우고 다른 가족에게 알린다. 아니면 이 사람과 그 흔적만 지운다.
  const leave = ({ homeId, user }) => outcome(async () => {
    const member = get('SELECT role FROM members WHERE home_id=? AND user_id=?', homeId, user.id);
    if (!member) return { body: { ok: true } };
    if (member.role === 'owner') {
      const cameras = all('SELECT id FROM cameras WHERE home_id=?', homeId).map(row => row.id);
      const others = all('SELECT user_id FROM members WHERE home_id=? AND user_id<>?', homeId, user.id).map(row => row.user_id);
      disconnectUser(user.id, '계정이 삭제되어 시청을 종료했어요.');
      for (const id of cameras) disconnectCamera(id, '계정이 삭제되어 카메라 연결을 해제했어요.');
      for (const id of others) disconnectUser(id, '집이 삭제되어 시청을 종료했어요.');
      transaction(() => {
        for (const id of cameras) for (const table of ['devices', 'pairings']) run(`DELETE FROM ${table} WHERE camera_id=?`, id);
        for (const table of HOME_TABLES) run(`DELETE FROM ${table} WHERE home_id=?`, homeId);
        run('DELETE FROM tickets'); run('DELETE FROM homes WHERE id=?', homeId);
      });
      for (const id of others) await tell(id, homeId, null);
    } else {
      disconnectUser(user.id, '계정이 삭제되어 시청을 종료했어요.');
      transaction(() => {
        // 이 집 기록에서 이 사람이 한 일과 이 사람의 이름·이메일이 적힌 줄을 지운다.
        run("DELETE FROM audit WHERE home_id=? AND (actor=? OR detail=? OR (event LIKE 'member.%' AND detail=?))", homeId, user.id, user.email, user.name);
        run('DELETE FROM members WHERE home_id=? AND user_id=?', homeId, user.id); run('DELETE FROM grants WHERE home_id=? AND user_id=?', homeId, user.id);
        run('DELETE FROM invites WHERE home_id=? AND (created_by=? OR email=?)', homeId, user.id, user.email);
      });
    }
    return { body: { ok: true } };
  });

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
      send(ws, { type: 'ready', cameraId: m.cameraId, ai: aiOf(get('SELECT ai FROM cameras WHERE id=?', m.cameraId) || {}) });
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
        } else if (message.type === 'alert') {
          return raise(m, alertSchema.parse(message.alert)).catch(error => console.error('alert failed:', error?.message));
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

  return { api, create, accept, leave, admit, opened, message, closed, tick, limits };
}

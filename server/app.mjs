import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { WebSocketServer, WebSocket } from 'ws';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

const derive = promisify(scrypt);
const secret = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const now = () => Date.now();
const permissionsSchema = z.object({ video: z.boolean(), audio: z.boolean(), control: z.boolean() });
const grantsSchema = z.array(z.object({ cameraId: z.string().uuid(), ...permissionsSchema.shape })).max(20);
const credentialsSchema = z.object({ email: z.string().email().max(254).transform(v => v.toLowerCase()), password: z.string().min(12).max(128) });
const statusSchema = z.object({
  capturing: z.boolean(), microphone: z.boolean(), battery: z.number().min(0).max(100).nullable(),
  charging: z.boolean().nullable(), display: z.enum(['visible', 'hidden', 'on', 'off', 'unknown']),
  wakeLock: z.boolean(), source: z.enum(['android', 'web']), error: z.string().max(120).nullable().optional(),
});
const fullPermissions = { video: true, audio: true, control: true };
const fail = (status, message) => Object.assign(new Error(message), { status });
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x.length === 2));

export function createApplication(options = {}) {
  const publicUrl = options.publicUrl || process.env.PUBLIC_URL || 'http://localhost:8080';
  const origin = new URL(publicUrl).origin;
  const production = options.production ?? process.env.NODE_ENV === 'production';
  if (production && !publicUrl.startsWith('https://')) throw new Error('Production requires an HTTPS PUBLIC_URL');
  const liveWindow = options.liveWindowMs ?? 35000, sweep = options.sweepMs ?? 15000;
  // 사용량 한도. 서버 한 대를 여러 집이 함께 쓰므로 한 집이 독차지하지 못하게 한다. 환경 변수로 바꿀 수 있다.
  const limit = (key, env, fallback) => options.limits?.[key] ?? (Number(process.env[env]) || fallback);
  const limits = {
    cameras: limit('cameras', 'MAX_CAMERAS_PER_HOME', 4), members: limit('members', 'MAX_MEMBERS_PER_HOME', 6),
    viewersPerCamera: limit('viewersPerCamera', 'MAX_VIEWERS_PER_CAMERA', 3), viewersPerHome: limit('viewersPerHome', 'MAX_VIEWERS_PER_HOME', 5),
    watchMs: limit('watchMs', 'WATCH_CHECK_MS', 30 * 60000), answerMs: limit('answerMs', 'WATCH_ANSWER_MS', 60000),
  };
  const path = options.databasePath || process.env.DATABASE_PATH || './data/moacam.sqlite';
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL,home_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY,name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS members(home_id TEXT NOT NULL,user_id TEXT NOT NULL,role TEXT NOT NULL,PRIMARY KEY(home_id,user_id));
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cameras(id TEXT PRIMARY KEY,home_id TEXT NOT NULL,name TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL DEFAULT '{}',last_seen INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS grants(home_id TEXT NOT NULL,user_id TEXT NOT NULL,camera_id TEXT NOT NULL,video INTEGER NOT NULL,audio INTEGER NOT NULL,control INTEGER NOT NULL,PRIMARY KEY(user_id,camera_id));
    CREATE TABLE IF NOT EXISTS devices(token TEXT PRIMARY KEY,camera_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pairings(id TEXT PRIMARY KEY,token TEXT UNIQUE NOT NULL,claim TEXT, camera_id TEXT NOT NULL,phase TEXT NOT NULL,expires INTEGER NOT NULL,agent TEXT);
    CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY,home_id TEXT NOT NULL,email TEXT NOT NULL,role TEXT NOT NULL,grants TEXT NOT NULL,expires INTEGER NOT NULL,created_by TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,home_id TEXT NOT NULL,actor TEXT NOT NULL,event TEXT NOT NULL,detail TEXT NOT NULL,time INTEGER NOT NULL);
  `);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function transaction(fn) { db.exec('BEGIN IMMEDIATE'); try { const value = fn(); db.exec('COMMIT'); return value; } catch (e) { db.exec('ROLLBACK'); throw e; } }
  const audit = (home, actor, event, detail = '') => run('INSERT INTO audit(home_id,actor,event,detail,time) VALUES(?,?,?,?,?)', home, actor, event, detail, now());
  const bearer = req => req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
  function userFrom(req) {
    const token = bearer(req) || cookies(req).moacam_session;
    if (!token) throw fail(401, '로그인이 필요해요.');
    const user = get('SELECT u.*,s.token AS session_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?', hash(token), now());
    if (!user) throw fail(401, '로그인이 만료됐어요. 다시 로그인해 주세요.');
    return user;
  }
  function deviceFrom(req) {
    const token = bearer(req) || cookies(req).moacam_device;
    const device = token && get('SELECT d.camera_id,c.home_id FROM devices d JOIN cameras c ON c.id=d.camera_id WHERE d.token=?', hash(token));
    if (!device) throw fail(401, '카메라 연결이 해제됐어요. 새 연결 링크로 등록해 주세요.');
    return device;
  }
  function context(req) {
    const user = userFrom(req);
    let member = get('SELECT role FROM members WHERE home_id=? AND user_id=?', user.home_id, user.id);
    if (!member) {
      const own = get("SELECT home_id,role FROM members WHERE user_id=? ORDER BY role='owner' DESC LIMIT 1", user.id);
      if (!own) throw fail(403, '이 집에 접근할 권한이 없어요.');
      run('UPDATE users SET home_id=? WHERE id=?', own.home_id, user.id); user.home_id = own.home_id; member = own;
    }
    return { user, homeId: user.home_id, role: member.role };
  }
  const managerial = ctx => { if (!['owner', 'admin'].includes(ctx.role)) throw fail(403, '관리자만 변경할 수 있어요.'); return ctx; };
  function cameraFor(ctx, id) {
    const camera = get('SELECT * FROM cameras WHERE id=? AND home_id=?', id, ctx.homeId);
    if (!camera) throw fail(404, '카메라를 찾을 수 없어요.');
    return camera;
  }
  function scope(homeId, userId, cameraId) {
    const membership = get('SELECT role FROM members WHERE home_id=? AND user_id=?', homeId, userId);
    if (!membership) return null;
    if (['owner', 'admin'].includes(membership.role)) return fullPermissions;
    const row = get('SELECT video,audio,control FROM grants WHERE home_id=? AND user_id=? AND camera_id=?', homeId, userId, cameraId);
    return row ? Object.fromEntries(Object.entries(row).map(([k, v]) => [k, !!v])) : { video: false, audio: false, control: false };
  }
  function validateGrants(ctx, grants) { for (const grant of grants) cameraFor(ctx, grant.cameraId); }
  function writeGrants(homeId, userId, grants) {
    run('DELETE FROM grants WHERE home_id=? AND user_id=?', homeId, userId);
    for (const g of grants) run('INSERT INTO grants(home_id,user_id,camera_id,video,audio,control) VALUES(?,?,?,?,?,?)', homeId, userId, g.cameraId, +g.video, +g.audio, +g.control);
  }
  function issueSession(res, userId) {
    const token = secret();
    run('INSERT INTO sessions VALUES(?,?,?)', hash(token), userId, now() + 7 * 86400000);
    res.cookie('moacam_session', token, { httpOnly: true, secure: production || publicUrl.startsWith('https:'), sameSite: 'strict', maxAge: 7 * 86400000, path: '/' });
    res.set('Cache-Control', 'no-store');
    return token;
  }
  function iceServers(identity) {
    const result = [];
    const stun = options.stunUrl ?? process.env.STUN_URL ?? 'stun:stun.l.google.com:19302';
    if (stun) result.push({ urls: stun });
    const urls = (options.turnUrls || process.env.TURN_URLS || '').split(',').map(x => x.trim()).filter(Boolean);
    const turnSecret = options.turnSecret || process.env.TURN_SECRET;
    if (urls.length && turnSecret) {
      const username = `${Math.floor(now() / 1000) + 600}:${identity}`;
      result.push({ urls, username, credential: createHmac('sha1', turnSecret).update(username).digest('base64') });
    }
    return result;
  }

  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:'], mediaSrc: ["'self'", 'blob:'],
    connectSrc: ["'self'", origin.replace(/^http/, 'ws')], objectSrc: ["'none'"], frameAncestors: ["'none'"],
    upgradeInsecureRequests: production ? [] : null,
  } }, crossOriginEmbedderPolicy: false }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.headers.origin && req.headers.origin !== origin) return next(fail(403, '허용되지 않은 요청 주소예요.'));
    if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-moacam'] !== '1') return next(fail(403, '요청을 확인할 수 없어요.'));
    next();
  });
  app.use('/api', rateLimit({ windowMs: 60000, limit: options.test ? 10000 : 240, standardHeaders: 'draft-8', legacyHeaders: false }));
  const authLimiter = rateLimit({ windowMs: 15 * 60000, limit: options.test ? 10000 : 30, standardHeaders: 'draft-8', legacyHeaders: false });
  const route = fn => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
  app.get('/api/health', (_req, res) => res.json({ ok: true, version: '0.2.0' }));
  app.post('/api/auth/register', authLimiter, route(async (req, res) => {
    const { email, password, name } = credentialsSchema.extend({ name: z.string().trim().min(1).max(30) }).parse(req.body);
    if (get('SELECT id FROM users WHERE email=?', email)) throw fail(409, '이미 등록된 이메일이에요. 로그인해 주세요.');
    const salt = secret(); const digest = (await derive(password, salt, 64)).toString('hex');
    const id = randomUUID(), homeId = randomUUID();
    transaction(() => {
      run('INSERT INTO homes VALUES(?,?)', homeId, `${name}의 집`);
      run('INSERT INTO users VALUES(?,?,?,?,?)', id, email, name, `${salt}:${digest}`, homeId);
      run('INSERT INTO members VALUES(?,?,?)', homeId, id, 'owner');
    });
    res.status(201).json({ token: issueSession(res, id) });
  }));
  app.post('/api/auth/login', authLimiter, route(async (req, res) => {
    const { email, password } = credentialsSchema.parse(req.body);
    const user = get('SELECT * FROM users WHERE email=?', email);
    const [salt, digest] = user?.password.split(':') || ['moacam-dummy-salt', '0'.repeat(128)];
    const actual = await derive(password, salt, 64);
    if (!timingSafeEqual(actual, Buffer.from(digest, 'hex')) || !user) throw fail(401, '이메일 또는 비밀번호를 확인해 주세요.');
    res.json({ token: issueSession(res, user.id) });
  }));
  app.post('/api/auth/logout', route((req, res) => {
    const user = userFrom(req); run('DELETE FROM sessions WHERE token=?', user.session_hash);
    disconnectUser(user.id, '로그아웃되어 시청을 종료했어요.', user.session_hash);
    res.clearCookie('moacam_session', { path: '/' }).json({ ok: true });
  }));
  // 계정 삭제: 내 집과 그 카메라·기기 등록·기록, 다른 집의 내 구성원 정보, 모든 로그인을 지운다.
  app.post('/api/account/delete', authLimiter, route(async (req, res) => {
    const user = userFrom(req); const { password } = z.object({ password: z.string().min(1).max(128) }).parse(req.body);
    const [salt, digest] = user.password.split(':');
    if (!timingSafeEqual(await derive(password, salt, 64), Buffer.from(digest, 'hex'))) throw fail(403, '비밀번호가 맞지 않아요.');
    const owned = all("SELECT home_id FROM members WHERE user_id=? AND role='owner'", user.id).map(row => row.home_id);
    const cameras = owned.flatMap(home => all('SELECT id FROM cameras WHERE home_id=?', home).map(row => row.id));
    const others = owned.flatMap(home => all('SELECT user_id FROM members WHERE home_id=? AND user_id<>?', home, user.id).map(row => row.user_id));
    transaction(() => {
      for (const id of cameras) { run('DELETE FROM devices WHERE camera_id=?', id); run('DELETE FROM pairings WHERE camera_id=?', id); run('DELETE FROM grants WHERE camera_id=?', id); }
      for (const home of owned) for (const table of ['cameras', 'members', 'grants', 'invites', 'audit']) run(`DELETE FROM ${table} WHERE home_id=?`, home);
      for (const home of owned) run('DELETE FROM homes WHERE id=?', home);
      // 다른 집에 남는 기록에서 이 사람이 한 일과 이 사람의 이름·이메일이 적힌 줄을 지운다.
      run("DELETE FROM audit WHERE actor=? OR detail IN (?,?) OR (event LIKE 'member.%' AND detail=? AND home_id IN (SELECT home_id FROM members WHERE user_id=?))", user.id, user.id, user.email, user.name, user.id);
      run('DELETE FROM members WHERE user_id=?', user.id); run('DELETE FROM grants WHERE user_id=?', user.id);
      run('DELETE FROM invites WHERE created_by=? OR email=?', user.id, user.email);
      run('DELETE FROM sessions WHERE user_id=?', user.id); run('DELETE FROM users WHERE id=?', user.id);
    });
    disconnectUser(user.id, '계정이 삭제되어 시청을 종료했어요.');
    for (const id of cameras) disconnectCamera(id, '계정이 삭제되어 카메라 연결을 해제했어요.');
    for (const id of others) disconnectUser(id, '집이 삭제되어 시청을 종료했어요.');
    res.clearCookie('moacam_session', { path: '/' }).json({ ok: true });
  }));
  app.get('/api/me', route((req, res) => {
    const ctx = context(req);
    res.json({ user: { id: ctx.user.id, email: ctx.user.email, name: ctx.user.name }, role: ctx.role,
      home: get('SELECT * FROM homes WHERE id=?', ctx.homeId),
      homes: all('SELECT h.id,h.name,m.role FROM homes h JOIN members m ON m.home_id=h.id WHERE m.user_id=?', ctx.user.id),
      relayConfigured: iceServers(ctx.user.id).some(x => String(x.urls).includes('turn')) });
  }));
  app.post('/api/home/select', route((req, res) => {
    const user = userFrom(req); const { homeId } = z.object({ homeId: z.string().uuid() }).parse(req.body);
    if (!get('SELECT 1 FROM members WHERE home_id=? AND user_id=?', homeId, user.id)) throw fail(403, '이 집에 접근할 권한이 없어요.');
    run('UPDATE users SET home_id=? WHERE id=?', homeId, user.id); res.json({ ok: true });
  }));
  app.get('/api/cameras', route((req, res) => {
    const ctx = context(req);
    const cameras = all('SELECT * FROM cameras WHERE home_id=? ORDER BY rowid', ctx.homeId).map(c => {
      const permissions = scope(ctx.homeId, ctx.user.id, c.id);
      return { id: c.id, name: c.name, kind: c.kind, permissions, online: sources.has(c.id) && now() - c.last_seen < liveWindow,
        lastSeen: c.last_seen, status: JSON.parse(c.status), viewers: [...watches.values()].filter(w => w.cameraId === c.id).length,
        pending: ['owner', 'admin'].includes(ctx.role) ? get("SELECT id,agent,phase FROM pairings WHERE camera_id=? AND phase='claimed' AND expires>?", c.id, now()) || null : null };
    }).filter(c => ['owner', 'admin'].includes(ctx.role) || c.permissions.video || c.permissions.audio || c.permissions.control);
    res.json(cameras);
  }));
  app.post('/api/cameras', route((req, res) => {
    const ctx = managerial(context(req));
    const { name, kind } = z.object({ name: z.string().trim().min(1).max(40), kind: z.enum(['web', 'android']) }).parse(req.body);
    if (get('SELECT count(*) AS n FROM cameras WHERE home_id=?', ctx.homeId).n >= limits.cameras) throw fail(409, `카메라는 집 하나에 ${limits.cameras}대까지 등록할 수 있어요.`);
    const id = randomUUID(); run('INSERT INTO cameras(id,home_id,name,kind) VALUES(?,?,?,?)', id, ctx.homeId, name, kind);
    const pairing = createPairing(id); audit(ctx.homeId, ctx.user.id, 'camera.created', name);
    res.status(201).json({ cameraId: id, ...pairing });
  }));
  function createPairing(cameraId) {
    const token = secret(), id = randomUUID(), expires = now() + 10 * 60000;
    run('DELETE FROM pairings WHERE camera_id=?', cameraId);
    run('INSERT INTO pairings(id,token,camera_id,phase,expires) VALUES(?,?,?,?,?)', id, hash(token), cameraId, 'waiting', expires);
    return { pairingId: id, token, expires, url: `${publicUrl}/camera#pair=${token}` };
  }
  app.post('/api/cameras/:id/pairing', route((req, res) => {
    const ctx = managerial(context(req)); cameraFor(ctx, req.params.id);
    res.json(createPairing(req.params.id));
  }));
  app.post('/api/pairings/:id/approve', route((req, res) => {
    const ctx = managerial(context(req));
    const pair = get("SELECT p.* FROM pairings p JOIN cameras c ON c.id=p.camera_id WHERE p.id=? AND c.home_id=? AND p.phase='claimed' AND p.expires>?", req.params.id, ctx.homeId, now());
    if (!pair) throw fail(404, '만료되었거나 이미 처리한 연결 요청이에요.');
    run("UPDATE pairings SET phase='approved' WHERE id=?", pair.id);
    audit(ctx.homeId, ctx.user.id, 'camera.approved', get('SELECT name FROM cameras WHERE id=?', pair.camera_id).name); res.json({ ok: true });
  }));
  app.post('/api/device/claim', route((req, res) => {
    const { token } = z.object({ token: z.string().min(32).max(100) }).parse(req.body);
    const pair = get("SELECT * FROM pairings WHERE token=? AND phase='waiting' AND expires>?", hash(token), now());
    if (!pair) throw fail(410, '연결 링크가 만료되었거나 이미 사용됐어요. 앱에서 새 링크를 만들어 주세요.');
    const claim = secret(); run("UPDATE pairings SET claim=?,phase='claimed',agent=? WHERE id=?", hash(claim), (req.headers['user-agent'] || 'Android 앱').slice(0, 160), pair.id);
    res.cookie('moacam_claim', claim, { httpOnly: true, secure: publicUrl.startsWith('https:'), sameSite: 'strict', path: '/api/device', maxAge: 10 * 60000 });
    res.json({ claim, pairingId: pair.id, cameraId: pair.camera_id });
  }));
  function claimed(req) {
    const claim = req.headers['x-pair-claim'] || cookies(req).moacam_claim;
    const pair = claim && get('SELECT * FROM pairings WHERE claim=? AND expires>?', hash(claim), now());
    if (!pair) throw fail(410, '연결 요청이 만료됐어요. 새 링크로 다시 연결해 주세요.'); return pair;
  }
  app.get('/api/device/claim', route((req, res) => res.json({ phase: claimed(req).phase })));
  app.post('/api/device/activate', route((req, res) => {
    const pair = claimed(req); if (pair.phase !== 'approved') throw fail(409, '관리자의 연결 승인이 필요해요.');
    const credential = secret();
    transaction(() => { run('DELETE FROM devices WHERE camera_id=?', pair.camera_id); run('INSERT INTO devices VALUES(?,?)', hash(credential), pair.camera_id); run("UPDATE pairings SET phase='completed',claim=NULL WHERE id=?", pair.id); });
    disconnectCamera(pair.camera_id, '카메라를 새 기기에 연결했어요.');
    res.cookie('moacam_device', credential, { httpOnly: true, secure: publicUrl.startsWith('https:'), sameSite: 'strict', path: '/api/device', maxAge: 365 * 86400000 });
    res.clearCookie('moacam_claim', { path: '/api/device' });
    res.json({ credential, cameraId: pair.camera_id });
  }));
  app.get('/api/device/me', route((req, res) => { const device = deviceFrom(req); res.json(get('SELECT id,name,kind FROM cameras WHERE id=?', device.camera_id)); }));
  app.delete('/api/cameras/:id', route((req, res) => {
    const ctx = managerial(context(req)); const camera = cameraFor(ctx, req.params.id);
    transaction(() => { run('DELETE FROM devices WHERE camera_id=?', camera.id); run('DELETE FROM pairings WHERE camera_id=?', camera.id); run('DELETE FROM grants WHERE camera_id=?', camera.id); run('DELETE FROM cameras WHERE id=?', camera.id); });
    disconnectCamera(camera.id, '관리자가 카메라 연결을 해제했어요.'); audit(ctx.homeId, ctx.user.id, 'camera.deleted', camera.name); res.json({ ok: true });
  }));
  app.patch('/api/cameras/:id', route((req, res) => {
    const ctx = managerial(context(req)); cameraFor(ctx, req.params.id);
    const { name } = z.object({ name: z.string().trim().min(1).max(40) }).parse(req.body);
    run('UPDATE cameras SET name=? WHERE id=?', name, req.params.id); res.json({ ok: true });
  }));
  app.post('/api/cameras/:id/stop', route((req, res) => {
    const ctx = context(req); const camera = cameraFor(ctx, req.params.id);
    if (!scope(ctx.homeId, ctx.user.id, camera.id)?.control) throw fail(403, '촬영을 중지할 권한이 없어요.');
    const source = sources.get(camera.id); if (!source) throw fail(409, '카메라가 연결되어 있지 않아요.');
    send(source.socket, { type: 'stop-capture' }); closeWatches(camera.id, '촬영을 중지했어요.');
    const status = JSON.parse(camera.status); status.capturing = false; run('UPDATE cameras SET status=? WHERE id=?', JSON.stringify(status), camera.id);
    audit(ctx.homeId, ctx.user.id, 'camera.stopped', camera.name); res.json({ ok: true });
  }));
  app.get('/api/members', route((req, res) => {
    const ctx = managerial(context(req));
    res.json(all('SELECT u.id,u.email,u.name,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.home_id=?', ctx.homeId).map(m => ({ ...m,
      grants: all('SELECT camera_id AS cameraId,video,audio,control FROM grants WHERE home_id=? AND user_id=?', ctx.homeId, m.id).map(g => ({ ...g, video: !!g.video, audio: !!g.audio, control: !!g.control })) })));
  }));
  app.post('/api/invites', route((req, res) => {
    const ctx = managerial(context(req));
    const input = z.object({ email: z.string().email().transform(v => v.toLowerCase()), role: z.enum(['admin', 'family']), grants: grantsSchema, hours: z.number().int().min(1).max(168).default(24) }).parse(req.body);
    if (input.role === 'admin' && ctx.role !== 'owner') throw fail(403, '집 소유자만 관리자를 초대할 수 있어요.');
    validateGrants(ctx, input.grants);
    const people = get('SELECT count(*) AS n FROM members WHERE home_id=?', ctx.homeId).n + get('SELECT count(*) AS n FROM invites WHERE home_id=? AND expires>?', ctx.homeId, now()).n;
    if (people >= limits.members) throw fail(409, `가족은 집 하나에 ${limits.members}명까지 함께할 수 있어요. 보낸 초대도 포함해요.`);
    const token = secret(), expires = now() + input.hours * 3600000;
    run('INSERT INTO invites VALUES(?,?,?,?,?,?,?)', hash(token), ctx.homeId, input.email, input.role, JSON.stringify(input.grants), expires, ctx.user.id);
    audit(ctx.homeId, ctx.user.id, 'member.invited', input.email);
    res.status(201).json({ token, expires, url: `${publicUrl}/#invite=${token}` });
  }));
  app.post('/api/invites/accept', route((req, res) => {
    const user = userFrom(req); const { token } = z.object({ token: z.string().min(32).max(100) }).parse(req.body);
    const invite = get('SELECT * FROM invites WHERE token=? AND expires>?', hash(token), now());
    if (!invite) throw fail(410, '초대 링크가 만료되었거나 이미 사용됐어요.');
    if (invite.email !== user.email) throw fail(403, '초대받은 이메일로 로그인해 주세요.');
    const inviter = get('SELECT role FROM members WHERE home_id=? AND user_id=?', invite.home_id, invite.created_by);
    if (!inviter || !['owner', 'admin'].includes(inviter.role) || (invite.role === 'admin' && inviter.role !== 'owner')) throw fail(410, '초대가 취소됐어요.');
    if (get('SELECT 1 FROM members WHERE home_id=? AND user_id=?', invite.home_id, user.id)) throw fail(409, '이미 이 집의 구성원이에요.');
    if (get('SELECT count(*) AS n FROM members WHERE home_id=?', invite.home_id).n >= limits.members) throw fail(409, `이 집은 가족이 ${limits.members}명으로 가득 찼어요.`);
    const grants = JSON.parse(invite.grants).filter(g => get('SELECT 1 FROM cameras WHERE id=? AND home_id=?', g.cameraId, invite.home_id));
    transaction(() => { run('INSERT INTO members VALUES(?,?,?)', invite.home_id, user.id, invite.role); writeGrants(invite.home_id, user.id, grants); run('UPDATE users SET home_id=? WHERE id=?', invite.home_id, user.id); run('DELETE FROM invites WHERE token=?', hash(token)); });
    audit(invite.home_id, user.id, 'member.joined', user.name); res.json({ ok: true });
  }));
  app.patch('/api/members/:id', route((req, res) => {
    const ctx = managerial(context(req)); const id = req.params.id;
    const member = get('SELECT m.role,u.name FROM members m JOIN users u ON u.id=m.user_id WHERE m.home_id=? AND m.user_id=?', ctx.homeId, id);
    if (!member) throw fail(404, '구성원을 찾을 수 없어요.');
    if (member.role === 'owner' || (member.role === 'admin' && ctx.role !== 'owner')) throw fail(403, '이 구성원의 권한을 변경할 수 없어요.');
    const { role, grants } = z.object({ role: z.enum(['family', 'admin']), grants: grantsSchema }).parse(req.body);
    if (role === 'admin' && ctx.role !== 'owner') throw fail(403, '집 소유자만 관리자를 지정할 수 있어요.');
    validateGrants(ctx, grants);
    transaction(() => { run('UPDATE members SET role=? WHERE home_id=? AND user_id=?', role, ctx.homeId, id); writeGrants(ctx.homeId, id, grants); });
    disconnectUser(id, '권한이 변경되어 시청을 종료했어요. 다시 연결해 주세요.'); audit(ctx.homeId, ctx.user.id, 'member.permissions', member.name); res.json({ ok: true });
  }));
  app.delete('/api/members/:id', route((req, res) => {
    const ctx = managerial(context(req)); const member = get('SELECT m.role,u.name FROM members m JOIN users u ON u.id=m.user_id WHERE m.home_id=? AND m.user_id=?', ctx.homeId, req.params.id);
    if (!member) throw fail(404, '구성원을 찾을 수 없어요.');
    if (member.role === 'owner' || (member.role === 'admin' && ctx.role !== 'owner')) throw fail(403, '이 구성원은 삭제할 수 없어요.');
    transaction(() => { run('DELETE FROM members WHERE home_id=? AND user_id=?', ctx.homeId, req.params.id); run('DELETE FROM grants WHERE home_id=? AND user_id=?', ctx.homeId, req.params.id); });
    disconnectUser(req.params.id, '가족 접근 권한이 해제됐어요.'); audit(ctx.homeId, ctx.user.id, 'member.removed', member.name); res.json({ ok: true });
  }));
  const named = detail => /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(detail) ? get('SELECT name FROM users WHERE id=?', detail)?.name || get('SELECT name FROM cameras WHERE id=?', detail)?.name || '' : detail;
  app.get('/api/audit', route((req, res) => { const ctx = managerial(context(req)); res.json(all('SELECT a.event,a.detail,a.time,u.name AS actor FROM audit a LEFT JOIN users u ON u.id=a.actor WHERE a.home_id=? ORDER BY a.id DESC LIMIT 50', ctx.homeId).map(e => ({ ...e, detail: named(e.detail) }))); }));

  const sources = new Map(), watches = new Map(), sockets = new Set(), tickets = new Map();
  const send = (socket, value) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value)); };
  function endWatch(id, reason = '시청을 종료했어요.') {
    const watch = watches.get(id); if (!watch) return;
    watches.delete(id);
    send(watch.source.socket, { type: 'unwatch', viewerId: id });
    send(watch.socket, { type: 'ended', reason });
  }
  function closeWatches(cameraId, reason) { for (const [id, watch] of watches) if (watch.cameraId === cameraId) endWatch(id, reason); }
  function disconnectUser(userId, reason, sessionHash) {
    for (const [id, watch] of watches) if (watch.userId === userId && (!sessionHash || watch.sessionHash === sessionHash)) endWatch(id, reason);
  }
  function disconnectCamera(cameraId, reason) {
    closeWatches(cameraId, reason); const source = sources.get(cameraId);
    if (source) { sources.delete(cameraId); send(source.socket, { type: 'revoked', reason }); source.socket.close(4003, 'device revoked'); }
  }
  function issueTicket(identity) { const token = secret(); tickets.set(hash(token), { ...identity, expires: now() + 30000 }); return token; }
  app.post('/api/rtc/ticket', route((req, res) => { const ctx = context(req); res.json({ ticket: issueTicket({ kind: 'viewer', userId: ctx.user.id, homeId: ctx.homeId, sessionHash: ctx.user.session_hash }), iceServers: iceServers(ctx.user.id) }); }));
  app.post('/api/device/ticket', route((req, res) => { const device = deviceFrom(req); res.json({ ticket: issueTicket({ kind: 'camera', cameraId: device.camera_id, deviceHash: hash(bearer(req) || cookies(req).moacam_device) }), iceServers: iceServers(device.camera_id) }); }));
  const dist = resolve('web/dist');
  if (existsSync(dist)) { app.use(express.static(dist, { index: false })); app.get(['/','/camera'], (_req, res) => res.sendFile(resolve(dist, 'index.html'))); }
  app.use((error, _req, res, _next) => {
    const status = error instanceof z.ZodError ? 400 : error.status || 500;
    if (status === 500) console.error('API operation failed:', error.name);
    res.status(status).json({ error: status === 500 ? '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' : error instanceof z.ZodError ? '입력한 내용을 확인해 주세요.' : error.message });
  });
  const server = createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, publicUrl);
    const key = hash(url.searchParams.get('ticket') || ''); const ticket = tickets.get(key); tickets.delete(key);
    const valid = ticket && ticket.expires > now() && (ticket.kind === 'camera'
      ? get('SELECT 1 FROM devices WHERE token=? AND camera_id=?', ticket.deviceHash, ticket.cameraId)
      : get('SELECT 1 FROM sessions WHERE token=? AND expires>?', ticket.sessionHash, now()));
    if (url.pathname !== '/signal' || !valid || (req.headers.origin && req.headers.origin !== origin)) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => { ws.identity = ticket; wss.emit('connection', ws); });
  });
  wss.on('connection', socket => {
    sockets.add(socket); socket.alive = true; socket.budget = { start: now(), n: 0 };
    const identity = socket.identity;
    socket.on('pong', () => {
      socket.alive = true;
      if (identity.kind === 'camera' && sources.get(identity.cameraId)?.socket === socket) run('UPDATE cameras SET last_seen=? WHERE id=?', now(), identity.cameraId);
    });
    if (identity.kind === 'camera') {
      disconnectCamera(identity.cameraId, '카메라가 다시 연결됐어요.');
      sources.set(identity.cameraId, { socket }); send(socket, { type: 'ready', cameraId: identity.cameraId });
    } else send(socket, { type: 'ready', viewerId: randomUUID() });
    socket.on('message', raw => {
      try {
        if (now() - socket.budget.start > 2000) socket.budget = { start: now(), n: 0 };
        if (++socket.budget.n > 100) throw fail(429, '연결 요청이 너무 많아요.');
        const message = JSON.parse(raw.toString());
        if (identity.kind === 'camera') {
          if (!get('SELECT 1 FROM devices WHERE token=? AND camera_id=?', identity.deviceHash, identity.cameraId) || sources.get(identity.cameraId)?.socket !== socket) throw fail(403, '카메라 연결이 해제됐어요.');
          if (message.type === 'status') {
            const status = statusSchema.parse(message.status); const camera = get('SELECT kind FROM cameras WHERE id=?', identity.cameraId);
            if (status.source !== camera.kind) throw fail(400, '카메라 유형이 일치하지 않아요.');
            run('UPDATE cameras SET status=?,last_seen=? WHERE id=?', JSON.stringify(status), now(), identity.cameraId);
            if (!status.capturing) closeWatches(identity.cameraId, '카메라 촬영이 중지됐어요.');
          } else if (message.type === 'signal') {
            const watch = watches.get(message.viewerId);
            if (!watch || watch.cameraId !== identity.cameraId || watch.source.socket !== socket) throw fail(403, '허용되지 않은 영상 연결이에요.');
            forwardSignal(message, watch.socket, message.viewerId, 'offer');
          }
        } else {
          if (!get('SELECT 1 FROM sessions WHERE token=? AND expires>?', identity.sessionHash, now())) throw fail(401, '로그인이 만료됐어요.');
          if (message.type === 'watch') {
            for (const [id, watch] of watches) if (watch.socket === socket) endWatch(id);
            const camera = get('SELECT * FROM cameras WHERE id=? AND home_id=?', message.cameraId, identity.homeId);
            const permissions = camera && scope(identity.homeId, identity.userId, camera.id);
            if (!permissions || (!permissions.video && !permissions.audio)) throw fail(403, '이 카메라를 볼 권한이 없어요.');
            const source = sources.get(camera.id);
            if (!source || now() - camera.last_seen > liveWindow || !JSON.parse(camera.status).capturing) throw fail(409, '카메라가 촬영 중이 아니에요.');
            if ([...watches.values()].filter(w => w.cameraId === camera.id).length >= limits.viewersPerCamera) throw fail(409, `지금 ${limits.viewersPerCamera}명이 이 카메라를 보고 있어요. 한 명이 나가면 볼 수 있어요.`);
            if ([...watches.values()].filter(w => w.homeId === identity.homeId).length >= limits.viewersPerHome) throw fail(409, `우리 집 카메라를 지금 ${limits.viewersPerHome}명이 보고 있어요. 한 명이 나가면 볼 수 있어요.`);
            const id = randomUUID(); watches.set(id, { socket, source, cameraId: camera.id, userId: identity.userId, sessionHash: identity.sessionHash, homeId: identity.homeId, permissions, checkAt: now() + limits.watchMs, asked: false });
            send(socket, { type: 'watching', viewerId: id, permissions }); send(source.socket, { type: 'watch', viewerId: id, permissions }); audit(camera.home_id, identity.userId, 'camera.viewed', camera.name);
          } else if (message.type === 'continue') {
            // "계속 볼까요?"에 답했다: 다음 확인까지 다시 센다.
            for (const watch of watches.values()) if (watch.socket === socket) { watch.checkAt = now() + limits.watchMs; watch.asked = false; }
          } else if (message.type === 'unwatch') {
            for (const [id, watch] of watches) if (watch.socket === socket) endWatch(id);
          } else if (message.type === 'signal') {
            const watch = watches.get(message.viewerId);
            if (!watch || watch.socket !== socket) throw fail(403, '허용되지 않은 영상 연결이에요.');
            const permissions = scope(watch.homeId, identity.userId, watch.cameraId);
            if (!permissions || (!permissions.audio && !permissions.video)) { endWatch(message.viewerId, '시청 권한이 해제됐어요.'); return; }
            forwardSignal(message, watch.source.socket, message.viewerId, 'answer');
          }
        }
      } catch (error) { send(socket, { type: 'error', message: error instanceof z.ZodError ? '기기 상태를 확인할 수 없어요.' : error.status ? error.message : '연결 요청을 처리하지 못했어요.' }); }
    });
    socket.on('close', () => {
      sockets.delete(socket);
      if (identity.kind === 'camera' && sources.get(identity.cameraId)?.socket === socket) {
        sources.delete(identity.cameraId); closeWatches(identity.cameraId, '카메라 연결이 끊겼어요.');
      }
      for (const [id, watch] of watches) if (watch.socket === socket) endWatch(id);
    });
  });
  function forwardSignal(message, target, viewerId, expected) {
    const input = z.object({ description: z.object({ type: z.literal(expected), sdp: z.string().max(50000) }).optional(),
      candidate: z.object({ candidate: z.string().max(2048), sdpMid: z.string().nullable().optional(), sdpMLineIndex: z.number().int().nullable().optional(), usernameFragment: z.string().optional() }).optional() }).parse(message);
    if (!input.description && !input.candidate) throw fail(400, '영상 연결 정보가 없어요.');
    send(target, { type: 'signal', viewerId, ...input });
  }
  // 오래 켜 둔 시청은 계속 볼지 묻고, 답이 없으면 끝낸다.
  const watchTimer = setInterval(() => {
    for (const [id, watch] of watches) {
      if (now() < watch.checkAt) continue;
      if (!watch.asked) { watch.asked = true; send(watch.socket, { type: 'still-watching', viewerId: id, seconds: Math.round(limits.answerMs / 1000) }); }
      else if (now() >= watch.checkAt + limits.answerMs) endWatch(id, '오래 켜 두어 시청을 끝냈어요. 다시 보려면 시청 시작을 눌러 주세요.');
    }
  }, Math.max(20, Math.min(1000, limits.answerMs / 4))); watchTimer.unref();
  const timer = setInterval(() => {
    for (const socket of sockets) { if (!socket.alive) socket.terminate(); else { socket.alive = false; socket.ping(); } }
    for (const [key, ticket] of tickets) if (ticket.expires <= now()) tickets.delete(key);
    for (const [id, watch] of watches) {
      const permissions = scope(watch.homeId, watch.userId, watch.cameraId);
      const camera = get('SELECT last_seen FROM cameras WHERE id=?', watch.cameraId);
      if (!permissions || !get('SELECT 1 FROM sessions WHERE token=? AND expires>?', watch.sessionHash, now()) || !camera || now() - camera.last_seen > liveWindow) endWatch(id, '접근 권한 또는 카메라 연결이 만료됐어요.');
    }
    run('DELETE FROM sessions WHERE expires<?', now()); run('DELETE FROM pairings WHERE expires<?', now()); run('DELETE FROM invites WHERE expires<?', now());
  }, sweep); timer.unref();
  return { app, server, db, wss, async close() { clearInterval(timer); clearInterval(watchTimer); for (const socket of sockets) socket.terminate(); wss.close(); await new Promise(resolve => server.listening ? server.close(resolve) : resolve()); db.close(); } };
}

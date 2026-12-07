// 앞단: /api 요청을 받아 로그인(Firebase 토큰)과 요청 출처를 확인하고, 알맞은 집·사람 객체로 넘긴다.
// 상태를 갖지 않으므로 Cloudflare에서는 Worker 자체가 이 일을 하고, 사용자가 늘어도 한곳에 몰리지 않는다.
//   - 사람에 관한 요청(가입·삭제·내 정보·집 고르기·초대 수락) → 사람 객체(uid마다 하나)
//   - 집에 관한 요청 → 사람 객체에서 지금 집을 알아낸 뒤 그 집 객체
//   - 카메라 기기 요청·웹소켓 → 토큰 앞에 붙은 집 ID로 바로 그 집 객체
import { z } from 'zod';
import { fail, unwrap, homeOf, messages } from './common.js';

const HOME_ROUTES = [
  'GET /cameras', 'POST /cameras', 'POST /cameras/:id/pairing', 'POST /pairings/:id/approve', 'DELETE /cameras/:id', 'PATCH /cameras/:id',
  'POST /cameras/:id/stop', 'PATCH /cameras/:id/ai', 'GET /alerts', 'POST /alerts/:id/ack', 'GET /members', 'POST /invites', 'PATCH /members/:id', 'DELETE /members/:id', 'GET /audit', 'POST /rtc/ticket',
];
const cookies = request => Object.fromEntries((request.headers.get('cookie') || '').split(';').map(x => x.trim().split('=')).filter(x => x.length === 2));
const bearer = request => { const value = request.headers.get('authorization') || ''; return value.startsWith('Bearer ') ? value.slice(7) : null; };

/**
 * home(homeId) / person(uid): 객체(또는 Cloudflare 스텁). 메서드는 모두 {status, body}를 돌려준다.
 * verifyToken(token) → Firebase 토큰의 claims.
 */
export function createFront(options) {
  const { verifyToken, home, person, now = Date.now, test = false } = options;
  const publicUrl = options.publicUrl || 'http://localhost:8080';
  const origin = new URL(publicUrl).origin;
  const requireVerified = options.requireVerifiedEmail ?? true;

  // 요청 수 제한. 이 앞단 인스턴스의 메모리에만 둔다(Cloudflare에서는 인스턴스마다 따로 센다).
  const counters = new Map();
  function throttle(request, bucket, max, windowMs) {
    if (test) return;
    const key = `${bucket}:${request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || 'local'}`;
    const entry = counters.get(key);
    if (!entry || now() - entry.start > windowMs) { if (counters.size > 10000) counters.clear(); counters.set(key, { start: now(), n: 1 }); return; }
    if (++entry.n > max) throw fail(429, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
  }
  async function signedIn(request) {
    const token = bearer(request);
    if (!token) throw fail(401, '로그인이 필요해요.');
    const claims = await verifyToken(token);
    const email = String(claims.email || '').toLowerCase();
    if (!email) throw fail(403, '이메일로 가입한 계정만 쓸 수 있어요.');
    if (requireVerified && claims.email_verified !== true) throw fail(403, '메일함에서 이메일 인증을 마쳐 주세요.', 'verify-email');
    return { user: { id: claims.sub, email }, claims };
  }
  // 지금 집에 요청한다. 그 사이 집에서 빠졌으면(not-member) 사람 객체의 목록을 고치고 남은 집으로 한 번 더 한다.
  async function inHome(user, call) {
    for (let attempt = 0; ; attempt++) {
      const current = unwrap(await person(user.id).current({ user }));
      const result = await home(current.homeId).api({ ...call, user: current.user, homeId: current.homeId });
      if (result.body?.code !== 'not-member' || attempt > 0) return { result, current };
      await person(user.id).sync({ homeId: current.homeId, role: null });
    }
  }

  const routes = [];
  const on = (key, fn) => {
    const [method, pattern] = key.split(' ');
    routes.push({ key, method, re: new RegExp(`^/api${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });
  };
  on('GET /health', () => ({ body: { ok: true, version: '0.4.0' } }));
  on('POST /account', async ({ request, body }) => {
    throttle(request, 'auth', 30, 15 * 60000);
    const { user } = await signedIn(request);
    const { name } = z.object({ name: z.string().trim().min(1).max(30) }).parse(body);
    return person(user.id).account({ user, name });
  });
  // 계정 삭제는 5분 안에 다시 로그인한 토큰만 받는다. Firebase 계정 자체는 앱이 이어서 지운다.
  on('POST /account/delete', async ({ request }) => {
    throttle(request, 'auth', 30, 15 * 60000);
    const { user, claims } = await signedIn(request);
    if (!(claims.auth_time > now() / 1000 - 300)) {
      unwrap(await person(user.id).current({ user }));
      throw fail(401, '보안을 위해 비밀번호를 한 번 더 입력해 주세요.', 'reauth');
    }
    return person(user.id).remove({ user });
  });
  on('GET /me', async ({ request, key }) => {
    const { user } = await signedIn(request);
    const { result, current } = await inHome(user, { key });
    const { role, home: here } = unwrap(result);
    return { body: { user: current.user, role, home: here, homes: current.homes, relayConfigured: !!options.relayConfigured } };
  });
  on('POST /home/select', async ({ request, body }) => {
    const { user } = await signedIn(request);
    return person(user.id).select({ user, homeId: body.homeId });
  });
  on('POST /invites/accept', async ({ request, body }) => {
    const { user } = await signedIn(request);
    return person(user.id).accept({ user, token: body.token });
  });
  for (const key of HOME_ROUTES) on(key, async ({ request, key, params, body }) => {
    const { user } = await signedIn(request);
    return (await inHome(user, { key, params, body })).result;
  });

  // 카메라 기기 쪽: 로그인 없이 토큰만 들고 온다. 토큰 앞의 집 ID로 보낸다.
  const toHome = (token, message, status) => { const id = homeOf(token); if (!id) throw fail(status, message); return home(id); };
  on('POST /device/claim', async ({ request, key, body }) => {
    throttle(request, 'auth', 30, 15 * 60000);
    return toHome(body.token, messages.pairLink, 410).api({ key, body, agent: request.headers.get('user-agent') || '' });
  });
  const claimOf = request => request.headers.get('x-pair-claim') || cookies(request).moacam_claim;
  for (const key of ['GET /device/claim', 'POST /device/activate']) on(key, ({ request }) => toHome(claimOf(request), messages.claim, 410).api({ key, claim: claimOf(request) }));
  const deviceOf = request => bearer(request) || cookies(request).moacam_device;
  for (const key of ['GET /device/me', 'POST /device/ticket']) on(key, ({ request }) => toHome(deviceOf(request), messages.device, 401).api({ key, device: deviceOf(request) }));

  async function readBody(request) {
    if (['GET', 'HEAD'].includes(request.method)) return {};
    const text = await request.text();
    if (text.length > 65536) throw fail(413, '요청이 너무 커요.');
    try { return text ? JSON.parse(text) : {}; } catch { throw fail(400, '입력한 내용을 확인해 주세요.'); }
  }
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
        const result = await route.fn({ request, key: route.key, params: { ...match.groups }, body: await readBody(request) });
        for (const value of result.cookies || []) headers.append('Set-Cookie', value);
        return new Response(JSON.stringify(result.body ?? { ok: true }), { status: result.status || 200, headers });
      }
      throw fail(404, '찾을 수 없어요.');
    } catch (error) {
      const status = error instanceof z.ZodError ? 400 : error.status || 500;
      if (status === 500) console.error('API operation failed:', error?.name, error?.message);
      const message = status === 500 ? '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' : error instanceof z.ZodError ? '입력한 내용을 확인해 주세요.' : error.message;
      return new Response(JSON.stringify({ error: message, ...(error.code ? { code: error.code } : {}) }), { status, headers });
    }
  }
  // 웹소켓 /signal?ticket=집ID.비밀값 → 그 집 ID. 모양이 틀리면 null.
  const signalHome = request => { const url = new URL(request.url); return url.pathname === '/signal' ? homeOf(url.searchParams.get('ticket')) : null; };

  return { fetch, signalHome };
}

// Cloudflare 실행 환경(wrangler dev = workerd)에서 서버를 띄워 핵심 흐름을 한 번 돌린다. 배포하지 않는다.
// 실행: node worker/test/runtime.mjs  (web/dist가 있어야 한다: npm run build)
// Firebase 대신 이 스크립트가 만든 키로 토큰을 서명하고, 서버에는 그 공개 키 주소를 알려 준다.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const PROJECT = 'moacam-test', PORT = 8797, KEYS = 8798, base = `http://127.0.0.1:${PORT}`;
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'runtime-key' };
const keys = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ keys: [jwk] })); }).listen(KEYS, '127.0.0.1');
const b64 = value => Buffer.from(value).toString('base64url');
async function idToken(email) {
  const at = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', kid: 'runtime-key' }));
  const body = b64(JSON.stringify({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: `uid-${email}`, email, email_verified: true, iat: at, exp: at + 3600, auth_time: at }));
  return `${head}.${body}.${b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`)))}`;
}

const state = mkdtempSync(join(tmpdir(), 'moacam-runtime-'));
const vars = { FIREBASE_PROJECT_ID: PROJECT, FIREBASE_KEYS_URL: `http://127.0.0.1:${KEYS}/jwks`, PUBLIC_URL: base, WATCH_CHECK_MS: '1500', WATCH_ANSWER_MS: '1500' };
const dev = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', String(PORT), '--persist-to', state, ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let log = ''; dev.stdout.on('data', d => { log += d; }); dev.stderr.on('data', d => { log += d; });
const finish = code => { try { process.kill(-dev.pid, 'SIGTERM'); } catch {} keys.close(); rmSync(state, { recursive: true, force: true }); process.exit(code); };

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(path, method = 'GET', body, token, extra = {}) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-MoaCam': '1', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, body: await response.json() };
}
async function socket(path, token) {
  const ticket = await api(path, 'POST', {}, token); assert.equal(ticket.status, 200, JSON.stringify(ticket.body));
  const ws = new WebSocket(`${base.replace('http', 'ws')}/signal?ticket=${ticket.body.ticket}`);
  ws.messages = []; ws.onmessage = event => ws.messages.push(event.data === 'pong' ? 'pong' : JSON.parse(event.data));
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  return ws;
}
async function until(ws, test, what, ms = 6000) {
  const end = Date.now() + ms;
  while (!ws.messages.some(test)) { if (Date.now() > end) throw new Error(`${what} 안 옴: ${JSON.stringify(ws.messages)}`); await sleep(25); }
  return ws.messages.find(test);
}
const ok = name => console.log(`✔ ${name}`);

try {
  for (let i = 0; ; i++) {
    try { if ((await (await fetch(`${base}/api/health`)).json()).version) break; } catch {}
    if (i > 120) throw new Error(`wrangler dev가 뜨지 않음\n${log}`);
    await sleep(500);
  }
  ok('wrangler dev(workerd)에서 서버가 뜸');
  assert.equal((await api('/me')).status, 401);
  const owner = await idToken(`owner-${Date.now()}@example.com`);
  assert.equal((await api('/account', 'POST', { name: '집주인' }, owner)).status, 201);
  assert.equal((await api('/me', 'GET', null, owner)).body.role, 'owner');
  ok('Firebase 토큰 확인과 가입');

  const camera = await api('/cameras', 'POST', { name: '거실', kind: 'android' }, owner);
  const claim = await api('/device/claim', 'POST', { token: camera.body.token });
  assert.equal((await api(`/pairings/${claim.body.pairingId}/approve`, 'POST', {}, owner)).status, 200);
  const active = await api('/device/activate', 'POST', {}, null, { 'X-Pair-Claim': claim.body.claim });
  assert.equal(active.status, 200);
  ok('카메라 연결 링크 → 승인 → 등록');

  const device = await socket('/device/ticket', active.body.credential);
  await until(device, m => m.type === 'ready', 'ready');
  device.send('ping'); await until(device, m => m === 'pong', 'pong');
  ok("웹소켓 연결과 'ping' 자동 응답");
  const status = { capturing: true, microphone: false, battery: 80, charging: true, display: 'on', wakeLock: true, source: 'android' };
  device.send(JSON.stringify({ type: 'status', status }));
  await sleep(300);
  const listed = (await api('/cameras', 'GET', null, owner)).body[0];
  assert.equal(listed.online, true); assert.equal(listed.status.battery, 80);
  ok('카메라 상태가 목록에 보임');

  const viewer = await socket('/rtc/ticket', owner);
  viewer.send(JSON.stringify({ type: 'watch', cameraId: camera.body.cameraId }));
  const watching = await until(viewer, m => m.type === 'watching', 'watching');
  await until(device, m => m.type === 'watch', 'watch');
  device.send(JSON.stringify({ type: 'signal', viewerId: watching.viewerId, description: { type: 'offer', sdp: 'v=0' } }));
  await until(viewer, m => m.type === 'signal' && m.description?.type === 'offer', 'offer');
  viewer.send(JSON.stringify({ type: 'signal', viewerId: watching.viewerId, description: { type: 'answer', sdp: 'v=0' } }));
  await until(device, m => m.type === 'signal' && m.description?.type === 'answer', 'answer');
  ok('시청 시작과 영상 연결 신호 전달');

  await until(viewer, m => m.type === 'still-watching', '계속 볼까요?');
  viewer.send(JSON.stringify({ type: 'continue' }));
  await sleep(800); assert.ok(!viewer.messages.some(m => m.type === 'ended'), '답하면 이어짐');
  await until(viewer, m => m.type === 'ended', '무응답 종료', 8000);
  await until(device, m => m.type === 'unwatch', 'unwatch');
  ok('알람으로 "계속 볼까요?" → 답하면 이어지고, 무응답이면 끝남');

  assert.equal((await api(`/cameras/${camera.body.cameraId}/stop`, 'POST', {}, owner)).status, 200);
  await until(device, m => m.type === 'stop-capture', 'stop-capture');
  ok('원격 촬영 중지');

  const family = await idToken(`family-${Date.now()}@example.com`);
  const familyEmail = JSON.parse(Buffer.from(family.split('.')[1], 'base64url')).email;
  assert.equal((await api('/account', 'POST', { name: '가족' }, family)).status, 201);
  const ownHome = (await api('/me', 'GET', null, family)).body.home.id;
  assert.notEqual(ownHome, (await api('/me', 'GET', null, owner)).body.home.id);
  assert.deepEqual((await api('/cameras', 'GET', null, family)).body, []);
  const invite = await api('/invites', 'POST', { email: familyEmail, role: 'family', grants: [] }, owner);
  assert.equal((await api('/invites/accept', 'POST', { token: invite.body.token }, family)).status, 200);
  const joined = (await api('/me', 'GET', null, family)).body;
  assert.equal(joined.role, 'family'); assert.equal(joined.homes.length, 2);
  assert.equal((await api(`/members/${joined.user.id}`, 'DELETE', null, owner)).status, 200);
  const back = (await api('/me', 'GET', null, family)).body;
  assert.equal(back.home.id, ownHome); assert.equal(back.homes.length, 1);
  ok('집마다 따로인 객체: 초대 수락과 내보내기가 사람 객체에 반영됨');

  assert.equal((await api('/account/delete', 'POST', {}, owner)).status, 200);
  await until(device, m => m.type === 'revoked', 'revoked');
  assert.equal((await api('/device/me', 'GET', null, active.body.credential)).status, 401);
  ok('계정 삭제 시 카메라 연결 해제');

  const page = await fetch(`${base}/camera`);
  assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy') || '', /identitytoolkit/);
  ok('웹 화면과 보안 헤더(_headers)');
  finish(0);
} catch (error) {
  console.error(`✖ ${error.message}`);
  finish(1);
}

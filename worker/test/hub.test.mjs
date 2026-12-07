import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { startServer } from '../node.mjs';
import { firebaseVerifier } from '../src/auth.js';

// 시험용 Firebase: 직접 만든 키로 ID 토큰을 서명하고, 서버에는 그 공개 키를 준다.
const PROJECT = 'moacam-test';
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-key' };
const b64 = value => Buffer.from(value).toString('base64url');
async function idToken(claims, { key = pair.privateKey, kid = 'test-key' } = {}) {
  const at = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }));
  const body = b64(JSON.stringify({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, iat: at, exp: at + 3600, auth_time: at, email_verified: true, ...claims }));
  return `${head}.${body}.${b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`)))}`;
}
const tokenFor = (email, claims = {}) => idToken({ sub: `uid-${email.split('@')[0]}`, email, ...claims });

async function fixture(options = {}) {
  const service = await startServer({ databasePath: ':memory:', publicUrl: 'http://localhost:8080', test: true, iceServers: async () => [], pingMs: 25000,
    verifyToken: firebaseVerifier({ projectId: PROJECT, fetchKeys: async () => ({ keys: [jwk] }) }), ...options });
  service.server.listen(0, '127.0.0.1'); await once(service.server, 'listening');
  const base = `http://127.0.0.1:${service.server.address().port}`;
  const sockets = [];
  async function api(path, method = 'GET', body, token, extra = {}) {
    const response = await fetch(base + '/api' + path, { method, headers: { 'Content-Type': 'application/json', 'X-MoaCam': '1', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), headers: response.headers };
  }
  async function register(email) { const token = await tokenFor(email); const result = await api('/account', 'POST', { name: email.split('@')[0] }, token); assert.equal(result.status, 201); return token; }
  async function paired(owner, name = '거실', kind = 'web') {
    const camera = await api('/cameras', 'POST', { name, kind }, owner); assert.equal(camera.status, 201);
    const claim = await api('/device/claim', 'POST', { token: camera.body.token }); assert.equal(claim.status, 200);
    const header = { 'X-Pair-Claim': claim.body.claim };
    assert.equal((await api('/device/activate', 'POST', {}, null, header)).status, 409);
    assert.equal((await api(`/pairings/${camera.body.pairingId}/approve`, 'POST', {}, owner)).status, 200);
    const active = await api('/device/activate', 'POST', {}, null, header); assert.equal(active.status, 200);
    return { ...camera.body, device: active.body.credential, claim: claim.body.claim };
  }
  async function ws(token, device = false) {
    const ticket = await api(device ? '/device/ticket' : '/rtc/ticket', 'POST', {}, token); assert.equal(ticket.status, 200);
    const socket = new WebSocket(base.replace('http', 'ws') + '/signal?ticket=' + ticket.body.ticket);
    sockets.push(socket);
    socket.messages = []; socket.on('message', raw => socket.messages.push(JSON.parse(raw)));
    await once(socket, 'open'); await waitFor(() => socket.messages.some(m => m.type === 'ready'));
    return socket;
  }
  return { service, base, api, register, paired, ws, async close() { for (const socket of sockets) socket.terminate(); await service.close(); } };
}
async function waitFor(fn) { const until = Date.now() + 3000; while (!fn()) { if (Date.now() > until) throw new Error('Expected socket state did not arrive'); await new Promise(r => setTimeout(r, 10)); } }
const state = { capturing: true, microphone: true, battery: null, charging: null, display: 'visible', wakeLock: false, source: 'web' };
const noPermissions = { video: false, audio: false, control: false };
async function join(f, owner, email, grants, role = 'family') {
  const family = await f.register(email);
  const invite = await f.api('/invites', 'POST', { email, role, grants }, owner); assert.equal(invite.status, 201);
  assert.equal((await f.api('/invites/accept', 'POST', { token: invite.body.token }, family)).status, 200);
  return family;
}

test('only valid, verified Firebase tokens get in; a profile is made once; CSRF/origin checked', async () => {
  const f = await fixture(); try {
    assert.equal((await f.api('/me')).status, 401);
    const stranger = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
    assert.equal((await f.api('/me', 'GET', null, await idToken({ sub: 'x', email: 'x@example.com' }, { key: stranger.privateKey }))).status, 401, '다른 키로 서명');
    assert.equal((await f.api('/me', 'GET', null, await tokenFor('x@example.com', { aud: 'other-project' }))).status, 401, '다른 프로젝트');
    assert.equal((await f.api('/me', 'GET', null, await tokenFor('x@example.com', { exp: Math.floor(Date.now() / 1000) - 1 }))).status, 401, '만료');
    const unverified = await f.api('/account', 'POST', { name: '미인증' }, await tokenFor('x@example.com', { email_verified: false }));
    assert.equal(unverified.status, 403); assert.equal(unverified.body.code, 'verify-email');
    const fresh = await tokenFor('owner@example.com');
    const before = await f.api('/me', 'GET', null, fresh); assert.equal(before.status, 404); assert.equal(before.body.code, 'no-profile');
    const owner = await f.register('owner@example.com');
    assert.equal((await f.api('/account', 'POST', { name: '두 번째' }, owner)).status, 200, '두 번 불러도 집이 하나');
    const me = await f.api('/me', 'GET', null, owner); assert.equal(me.body.role, 'owner'); assert.equal(me.body.homes.length, 1); assert.equal(me.body.user.name, 'owner');
    const raw = await fetch(f.base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner}` }, body: JSON.stringify({ name: 'x' }) }); assert.equal(raw.status, 403);
    assert.equal((await f.api('/me', 'GET', null, owner, { Origin: 'https://evil.example' })).status, 403);
  } finally { await f.close(); }
});

test('web camera pairing sets HttpOnly SameSite cookies', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com');
    const camera = await f.api('/cameras', 'POST', { name: '거실', kind: 'web' }, owner);
    const claim = await f.api('/device/claim', 'POST', { token: camera.body.token });
    assert.match(claim.headers.get('set-cookie'), /moacam_claim=.*HttpOnly.*SameSite=Strict/);
  } finally { await f.close(); }
});

test('pairing is one-use, requires approval, device credential cannot become an administrator', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    assert.equal((await f.api('/device/claim', 'POST', { token: camera.token })).status, 410);
    assert.equal((await f.api('/device/activate', 'POST', {}, null, { 'X-Pair-Claim': camera.claim })).status, 410);
    assert.equal((await f.api('/members', 'GET', null, camera.device)).status, 401);
    assert.equal((await f.api('/device/me', 'GET', null, camera.device)).body.id, camera.cameraId);
    const attacker = await f.register('other@example.com');
    assert.equal((await f.api(`/cameras/${camera.cameraId}/pairing`, 'POST', {}, attacker)).status, 404);
    assert.equal((await f.api(`/cameras/${camera.cameraId}`, 'DELETE', null, attacker)).status, 404);
  } finally { await f.close(); }
});

test('family can only accept their own invite, grants restrict camera visibility and control', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const family = await f.register('family@example.com'); const other = await f.register('other@example.com');
    const c1 = await f.paired(owner); const c2 = await f.paired(owner, '침실');
    const grants = [{ cameraId: c1.cameraId, video: true, audio: false, control: false }];
    const invite = await f.api('/invites', 'POST', { email: 'family@example.com', role: 'family', grants }, owner);
    assert.equal((await f.api('/invites/accept', 'POST', { token: invite.body.token }, other)).status, 403);
    assert.equal((await f.api('/invites/accept', 'POST', { token: invite.body.token }, family)).status, 200);
    assert.equal((await f.api('/invites/accept', 'POST', { token: invite.body.token }, family)).status, 410);
    const cameras = await f.api('/cameras', 'GET', null, family); assert.equal(cameras.body.length, 1); assert.equal(cameras.body[0].id, c1.cameraId); assert.equal(cameras.body[0].permissions.audio, false);
    assert.equal((await f.api(`/cameras/${c1.cameraId}/stop`, 'POST', {}, family)).status, 403);
    assert.equal((await f.api('/members', 'GET', null, family)).status, 403);
    assert.equal((await f.api('/cameras', 'POST', { name: 'no', kind: 'web' }, family)).status, 403);
    const viewer = await f.ws(family); viewer.send(JSON.stringify({ type: 'watch', cameraId: c2.cameraId }));
    await waitFor(() => viewer.messages.some(m => m.type === 'error')); assert.match(viewer.messages.at(-1).message, /권한/);
  } finally { await f.close(); }
});

test('media permission reaches sender; revocation ends existing peers immediately', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const family = await join(f, owner, 'family@example.com', [{ cameraId: camera.cameraId, video: true, audio: false, control: false }]);
    const source = await f.ws(camera.device, true); source.send(JSON.stringify({ type: 'status', status: state }));
    await waitFor(() => f.service.camera(camera.cameraId).last_seen > 0);
    const viewer = await f.ws(family); viewer.send(JSON.stringify({ type: 'watch', cameraId: camera.cameraId }));
    await waitFor(() => source.messages.some(m => m.type === 'watch'));
    const watch = source.messages.find(m => m.type === 'watch'); assert.equal(watch.permissions.audio, false); assert.equal(watch.permissions.video, true);
    const familyId = (await f.api('/me', 'GET', null, family)).body.user.id;
    assert.equal((await f.api(`/members/${familyId}`, 'PATCH', { role: 'family', grants: [{ cameraId: camera.cameraId, ...noPermissions }] }, owner)).status, 200);
    await waitFor(() => viewer.messages.some(m => m.type === 'ended') && source.messages.some(m => m.type === 'unwatch'));
    viewer.send(JSON.stringify({ type: 'watch', cameraId: camera.cameraId })); await waitFor(() => viewer.messages.some(m => m.type === 'error'));
    assert.equal((await f.api('/cameras', 'GET', null, family)).body.length, 0);
  } finally { await f.close(); }
});

test('removing device disconnects active viewer and invalidates camera credentials', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const source = await f.ws(camera.device, true); source.send(JSON.stringify({ type: 'status', status: state }));
    await waitFor(() => f.service.camera(camera.cameraId).last_seen > 0);
    const viewer = await f.ws(owner); viewer.send(JSON.stringify({ type: 'watch', cameraId: camera.cameraId })); await waitFor(() => source.messages.some(m => m.type === 'watch'));
    assert.equal((await f.api(`/cameras/${camera.cameraId}`, 'DELETE', null, owner)).status, 200);
    await waitFor(() => viewer.messages.some(m => m.type === 'ended')); assert.equal((await f.api('/device/ticket', 'POST', {}, camera.device)).status, 401);
  } finally { await f.close(); }
});

test('admin cannot promote another admin or remove the owner', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const admin = await join(f, owner, 'admin@example.com', [], 'admin');
    const ownerId = (await f.api('/me', 'GET', null, owner)).body.user.id;
    assert.equal((await f.api(`/members/${ownerId}`, 'DELETE', null, admin)).status, 403);
    assert.equal((await f.api('/invites', 'POST', { email: 'newadmin@example.com', role: 'admin', grants: [] }, admin)).status, 403);
    const family = await join(f, owner, 'family@example.com', []);
    const id = (await f.api('/me', 'GET', null, family)).body.user.id;
    assert.equal((await f.api(`/members/${id}`, 'PATCH', { role: 'admin', grants: [] }, admin)).status, 403);
  } finally { await f.close(); }
});

test('socket tickets cannot be reused and malformed status cannot spoof power', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const source = await f.ws(camera.device, true); source.send(JSON.stringify({ type: 'status', status: { ...state, battery: 999 } }));
    await waitFor(() => source.messages.some(m => m.type === 'error')); assert.equal(f.service.camera(camera.cameraId).last_seen, 0);
    const ticket = await f.api('/rtc/ticket', 'POST', {}, owner);
    const url = f.base.replace('http', 'ws') + '/signal?ticket=' + ticket.body.ticket;
    const first = new WebSocket(url); first.on('error', () => {}); await once(first, 'open'); first.terminate();
    const second = new WebSocket(url); const response = await new Promise(resolve => { second.on('unexpected-response', (_req, res) => { resolve(res.statusCode); second.terminate(); }); second.on('error', () => {}); }); assert.equal(response, 401);
  } finally { await f.close(); }
});

test('control permission sends stop to capture device and records the action', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const family = await join(f, owner, 'family@example.com', [{ cameraId: camera.cameraId, video: false, audio: true, control: true }]);
    const source = await f.ws(camera.device, true); source.send(JSON.stringify({ type: 'status', status: state }));
    await waitFor(() => f.service.camera(camera.cameraId).last_seen > 0);
    assert.equal((await f.api(`/cameras/${camera.cameraId}/stop`, 'POST', {}, family)).status, 200);
    await waitFor(() => source.messages.some(m => m.type === 'stop-capture'));
    assert.equal((await f.api('/cameras', 'GET', null, family)).body[0].status.capturing, false);
    assert.ok((await f.api('/audit', 'GET', null, owner)).body.some(e => e.event === 'camera.stopped'));
  } finally { await f.close(); }
});

test('a removed family member returns to their own home instead of being locked out', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const family = await join(f, owner, 'family@example.com', [{ cameraId: camera.cameraId, video: true, audio: false, control: false }]);
    const before = await f.api('/me', 'GET', null, family); assert.equal(before.body.role, 'family');
    assert.equal((await f.api(`/members/${before.body.user.id}`, 'DELETE', null, owner)).status, 200);
    const after = await f.api('/me', 'GET', null, family); assert.equal(after.status, 200); assert.equal(after.body.role, 'owner');
    assert.equal(after.body.homes.length, 1); assert.deepEqual((await f.api('/cameras', 'GET', null, family)).body, []);
  } finally { await f.close(); }
});

test('history names the camera or person involved, never an internal id', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner, '거실');
    const family = await join(f, owner, 'family@example.com', []);
    const member = (await f.api('/me', 'GET', null, family)).body.user;
    assert.equal((await f.api(`/members/${member.id}`, 'PATCH', { role: 'family', grants: [{ cameraId: camera.cameraId, video: true, audio: true, control: false }] }, owner)).status, 200);
    assert.equal((await f.api(`/members/${member.id}`, 'DELETE', null, owner)).status, 200);
    const events = (await f.api('/audit', 'GET', null, owner)).body;
    const detail = name => events.find(e => e.event === name)?.detail;
    for (const e of events) assert.doesNotMatch(e.detail, /^[0-9a-f]{8}-[0-9a-f]{4}-/, `${e.event} shows an id`);
    assert.equal(detail('camera.approved'), '거실'); assert.equal(detail('member.permissions'), 'family'); assert.equal(detail('member.removed'), 'family');
    assert.equal(detail('member.invited'), 'family@example.com');
  } finally { await f.close(); }
});

test('a camera whose status timer is throttled stays online while its socket answers pings', async () => {
  const f = await fixture({ liveWindowMs: 400, sweepMs: 60, pingMs: 60 }); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const source = await f.ws(camera.device, true); source.send(JSON.stringify({ type: 'status', status: state }));
    const viewer = await f.ws(owner); viewer.send(JSON.stringify({ type: 'watch', cameraId: camera.cameraId }));
    await waitFor(() => viewer.messages.some(m => m.type === 'watching'));
    await new Promise(r => setTimeout(r, 900));
    assert.equal((await f.api('/cameras', 'GET', null, owner)).body[0].online, true);
    assert.equal(viewer.messages.some(m => m.type === 'ended'), false);
  } finally { await f.close(); }
});

test('deleting an account needs a fresh sign-in and removes the home, its cameras and devices', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const family = await join(f, owner, 'family@example.com', [{ cameraId: camera.cameraId, video: true, audio: false, control: false }]);
    const device = await f.ws(camera.device, true);
    const stale = await tokenFor('owner@example.com', { auth_time: Math.floor(Date.now() / 1000) - 600 });
    const refused = await f.api('/account/delete', 'POST', {}, stale); assert.equal(refused.status, 401); assert.equal(refused.body.code, 'reauth');
    assert.equal((await f.api('/me', 'GET', null, owner)).status, 200);
    assert.equal((await f.api('/account/delete', 'POST', {})).status, 401);
    assert.equal((await f.api('/account/delete', 'POST', {}, owner)).status, 200);
    assert.equal((await f.api('/me', 'GET', null, owner)).body.code, 'no-profile');
    assert.equal((await f.api('/device/me', 'GET', null, camera.device)).status, 401);
    await waitFor(() => device.messages.some(m => m.type === 'revoked'));
    const after = await f.api('/me', 'GET', null, family); assert.equal(after.status, 200); assert.equal(after.body.role, 'owner');
    assert.equal(after.body.homes.length, 1); assert.deepEqual((await f.api('/cameras', 'GET', null, family)).body, []);
    const again = await f.register('owner@example.com');
    assert.deepEqual((await f.api('/cameras', 'GET', null, again)).body, []); assert.deepEqual((await f.api('/audit', 'GET', null, again)).body, []);
  } finally { await f.close(); }
});

test('a family member deleting their account leaves the home intact and their name out of its history', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const family = await join(f, owner, 'family@example.com', [{ cameraId: camera.cameraId, video: true, audio: false, control: false }]);
    const viewer = await f.ws(family); const device = await f.ws(camera.device, true);
    device.send(JSON.stringify({ type: 'status', status: state })); viewer.send(JSON.stringify({ type: 'watch', cameraId: camera.cameraId }));
    await waitFor(() => device.messages.some(m => m.type === 'watch'));
    assert.equal((await f.api('/account/delete', 'POST', {}, family)).status, 200);
    await waitFor(() => viewer.messages.some(m => m.type === 'ended')); await waitFor(() => device.messages.some(m => m.type === 'unwatch'));
    const members = await f.api('/members', 'GET', null, owner); assert.deepEqual(members.body.map(m => m.email), ['owner@example.com']);
    assert.equal((await f.api('/cameras', 'GET', null, owner)).body.length, 1);
    const history = JSON.stringify((await f.api('/audit', 'GET', null, owner)).body);
    assert.doesNotMatch(history, /family/); assert.match(history, /camera\.created/);
  } finally { await f.close(); }
});

async function live(f, camera) {
  const source = await f.ws(camera.device, true); source.send(JSON.stringify({ type: 'status', status: state }));
  await waitFor(() => f.service.camera(camera.cameraId).last_seen > 0);
  return source;
}
async function watching(f, token, cameraId) {
  const viewer = await f.ws(token); viewer.send(JSON.stringify({ type: 'watch', cameraId }));
  await waitFor(() => viewer.messages.some(m => m.type === 'watching' || m.type === 'error'));
  return viewer;
}

test('a home cannot register more cameras or invite more people than its limits', async () => {
  const f = await fixture({ limits: { cameras: 2, members: 2 } }); try {
    const owner = await f.register('owner@example.com');
    assert.equal((await f.api('/cameras', 'POST', { name: '거실', kind: 'web' }, owner)).status, 201);
    assert.equal((await f.api('/cameras', 'POST', { name: '현관', kind: 'web' }, owner)).status, 201);
    const third = await f.api('/cameras', 'POST', { name: '방', kind: 'web' }, owner);
    assert.equal(third.status, 409); assert.match(third.body.error, /2대까지/);
    // 소유자 1명 + 보낸 초대 1건이면 가득 찬 것으로 센다.
    assert.equal((await f.api('/invites', 'POST', { email: 'a@example.com', role: 'family', grants: [] }, owner)).status, 201);
    const second = await f.api('/invites', 'POST', { email: 'b@example.com', role: 'family', grants: [] }, owner);
    assert.equal(second.status, 409); assert.match(second.body.error, /2명까지/);
  } finally { await f.close(); }
});

test('viewers beyond the per-camera and per-home limits are turned away with a reason', async () => {
  const f = await fixture({ limits: { viewersPerCamera: 1, viewersPerHome: 2 } }); try {
    const owner = await f.register('owner@example.com');
    const a = await f.paired(owner, '거실'), b = await f.paired(owner, '현관'), c = await f.paired(owner, '방');
    for (const camera of [a, b, c]) await live(f, camera);
    assert.ok((await watching(f, owner, a.cameraId)).messages.some(m => m.type === 'watching'));
    const sameCamera = await watching(f, owner, a.cameraId);
    assert.match(sameCamera.messages.find(m => m.type === 'error').message, /1명이 이 카메라를/);
    assert.ok((await watching(f, owner, b.cameraId)).messages.some(m => m.type === 'watching'));
    const thirdInHome = await watching(f, owner, c.cameraId);
    assert.match(thirdInHome.messages.find(m => m.type === 'error').message, /우리 집 카메라를 지금 2명/);
  } finally { await f.close(); }
});

test('a long watch is asked whether to continue; answering keeps it, silence ends it', async () => {
  const f = await fixture({ limits: { watchMs: 150, answerMs: 200 } }); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner); const source = await live(f, camera);
    const viewer = await watching(f, owner, camera.cameraId);
    await waitFor(() => viewer.messages.some(m => m.type === 'still-watching'));
    assert.ok(!viewer.messages.some(m => m.type === 'ended'));
    viewer.send(JSON.stringify({ type: 'continue' }));
    await new Promise(r => setTimeout(r, 120)); assert.ok(!viewer.messages.some(m => m.type === 'ended'), '답한 뒤에는 이어진다');
    await waitFor(() => viewer.messages.filter(m => m.type === 'still-watching').length === 2);
    await waitFor(() => viewer.messages.some(m => m.type === 'ended'));
    assert.match(viewer.messages.find(m => m.type === 'ended').reason, /오래 켜 두어/);
    assert.ok(source.messages.some(m => m.type === 'unwatch'), '카메라 쪽 연결도 닫는다');
  } finally { await f.close(); }
});

test('each home lives in its own object; a token cannot be steered into another home', async () => {
  const f = await fixture(); try {
    const a = await f.register('a@example.com'), b = await f.register('b@example.com');
    const camA = await f.paired(a, 'A 거실'), camB = await f.paired(b, 'B 거실');
    const homeA = (await f.api('/me', 'GET', null, a)).body.home.id, homeB = (await f.api('/me', 'GET', null, b)).body.home.id;
    assert.notEqual(homeA, homeB);
    assert.ok(camA.device.startsWith(`${homeA}.`) && camB.device.startsWith(`${homeB}.`), '기기 토큰 앞에 집 ID');
    assert.equal(f.service.home(homeA) === f.service.home(homeB), false);
    assert.deepEqual((await f.api('/cameras', 'GET', null, a)).body.map(c => c.name), ['A 거실']);
    // A의 비밀값에 B의 집 ID를 붙여도 B 집에는 그런 기기가 없다.
    const forged = `${homeB}.${camA.device.split('.')[1]}`;
    assert.equal((await f.api('/device/me', 'GET', null, forged)).status, 401);
    assert.equal((await f.api('/device/me', 'GET', null, 'not-a-home.secret')).status, 401);
    assert.equal((await f.api('/device/me', 'GET', null, camA.device)).body.name, 'A 거실');
    // B가 A 집 카메라를 시청하려 해도 B의 입장권은 B 집 소켓이라 A 카메라가 없다.
    const viewer = await f.ws(b); viewer.send(JSON.stringify({ type: 'watch', cameraId: camA.cameraId }));
    await waitFor(() => viewer.messages.some(m => m.type === 'error'));
    assert.equal((await f.api('/home/select', 'POST', { homeId: homeA }, b)).status, 403);
  } finally { await f.close(); }
});

test('a person in two homes switches between them; role changes and removal reach their home list', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const family = await join(f, owner, 'family@example.com', [{ cameraId: camera.cameraId, video: true, audio: false, control: false }]);
    let me = (await f.api('/me', 'GET', null, family)).body;
    assert.equal(me.homes.length, 2); assert.equal(me.role, 'family');
    const shared = me.home.id, own = me.homes.find(h => h.role === 'owner').id;
    assert.equal((await f.api(`/members/${me.user.id}`, 'PATCH', { role: 'admin', grants: [] }, owner)).status, 200);
    me = (await f.api('/me', 'GET', null, family)).body;
    assert.equal(me.role, 'admin'); assert.equal(me.homes.find(h => h.id === shared).role, 'admin');
    assert.equal((await f.api('/home/select', 'POST', { homeId: own }, family)).status, 200);
    assert.deepEqual((await f.api('/cameras', 'GET', null, family)).body, []);
    assert.equal((await f.api('/home/select', 'POST', { homeId: shared }, family)).status, 200);
    assert.equal((await f.api('/cameras', 'GET', null, family)).body.length, 1);
    assert.equal((await f.api(`/members/${me.user.id}`, 'DELETE', null, owner)).status, 200);
    me = (await f.api('/me', 'GET', null, family)).body;
    assert.equal(me.home.id, own); assert.deepEqual(me.homes.map(h => h.id), [own]);
  } finally { await f.close(); }
});

test('history older than 90 days is dropped when new history is written', async () => {
  let clock = Date.now();
  const f = await fixture({ now: () => clock }); try {
    const owner = await f.register('owner@example.com');
    await f.paired(owner, '거실');
    clock += 91 * 86400000;
    assert.equal((await f.api('/cameras', 'POST', { name: '부엌', kind: 'web' }, owner)).status, 201);
    const events = (await f.api('/audit', 'GET', null, owner)).body;
    assert.deepEqual(events.map(e => e.detail), ['부엌']);
  } finally { await f.close(); }
});

test('on-device AI alerts reach permitted family live, are rate limited, described, acknowledged, and follow camera AI settings', async () => {
  const described = [];
  const f = await fixture({ alertCooldownMs: 60000, describe: async (jpeg, kind, label) => { described.push(kind); return `${label}: 바닥에 사람이 누워 있음. 즉시 확인 필요`; } });
  try {
    const owner = await f.register('owner@example.com');
    const living = await f.paired(owner, '거실'), room = await f.paired(owner, '안방');
    const allowed = await join(f, owner, 'kid@example.com', [{ cameraId: living.cameraId, video: true, audio: false, control: false }]);
    const blind = await join(f, owner, 'other@example.com', [{ cameraId: room.cameraId, video: true, audio: false, control: false }]);
    const me = await f.api('/device/me', 'GET', null, null, { Authorization: `Bearer ${living.device}` });
    assert.equal(me.body.ai.enabled, true); assert.equal(me.body.ai.fall, true);
    const camera = await f.ws(living.device, true); assert.equal(camera.messages.find(m => m.type === 'ready').ai.enabled, true);
    const ownerSocket = await f.ws(owner), kidSocket = await f.ws(allowed), otherSocket = await f.ws(blind);
    camera.send(JSON.stringify({ type: 'alert', alert: { kind: 'fall', confidence: 0.91, detail: '급격한 하강 후 1.2초 이상 누운 자세', snapshot: Buffer.from('jpeg').toString('base64') } }));
    await waitFor(() => kidSocket.messages.filter(m => m.type === 'alert').some(m => m.alert.summary));
    const live = kidSocket.messages.filter(m => m.type === 'alert');
    assert.equal(live[0].alert.kind, 'fall'); assert.equal(live[0].alert.level, 'critical'); assert.equal(live[0].alert.label, '낙상 의심'); assert.equal(live[0].alert.cameraName, '거실');
    assert.match(live.at(-1).alert.summary, /즉시 확인/); assert.deepEqual(described, ['fall']);
    await waitFor(() => ownerSocket.messages.some(m => m.type === 'alert'));
    assert.equal(otherSocket.messages.filter(m => m.type === 'alert').length, 0, '볼 수 없는 카메라의 알림은 받지 않는다');
    // 같은 종류는 쉬는 시간 동안 다시 적지 않는다. 다른 종류는 적는다.
    camera.send(JSON.stringify({ type: 'alert', alert: { kind: 'fall', confidence: 0.8, detail: '다시' } }));
    camera.send(JSON.stringify({ type: 'alert', alert: { kind: 'pet-barking', confidence: 0.7, detail: '짖음 40초 지속' } }));
    await waitFor(() => kidSocket.messages.some(m => m.type === 'alert' && m.alert.kind === 'pet-barking'));
    const list = await f.api('/alerts', 'GET', null, allowed); assert.equal(list.status, 200);
    assert.deepEqual(list.body.map(a => a.kind), ['pet-barking', 'fall']);
    assert.equal((await f.api('/alerts', 'GET', null, blind)).body.length, 0);
    assert.equal((await f.api('/cameras', 'GET', null, owner)).body.find(c => c.id === living.cameraId).alerts, 2);
    // 사진은 어디에도 남지 않는다.
    assert.ok(!JSON.stringify(list.body).includes(Buffer.from('jpeg').toString('base64')));
    const ack = await f.api(`/alerts/${list.body[1].id}/ack`, 'POST', {}, allowed); assert.equal(ack.status, 200); assert.equal(ack.body.ackName, 'kid');
    await waitFor(() => ownerSocket.messages.some(m => m.type === 'alert' && m.alert.ackName === 'kid'));
    assert.equal((await f.api(`/alerts/${list.body[1].id}/ack`, 'POST', {}, blind)).status, 404);
    // 설정: 가족은 못 바꾸고, 관리자가 끄면 카메라에 바로 가고 이후 알림은 적지 않는다.
    assert.equal((await f.api(`/cameras/${living.cameraId}/ai`, 'PATCH', { enabled: false }, allowed)).status, 403);
    const off = await f.api(`/cameras/${living.cameraId}/ai`, 'PATCH', { enabled: false, inactivityMin: 10 }, owner); assert.equal(off.status, 200);
    assert.equal(off.body.ai.inactivityMin, 10); assert.equal(off.body.ai.fall, true);
    await waitFor(() => camera.messages.some(m => m.type === 'ai-config' && m.ai.enabled === false));
    assert.equal((await f.api(`/cameras/${living.cameraId}/ai`, 'PATCH', { inactivityMin: 0 }, owner)).status, 400);
    camera.send(JSON.stringify({ type: 'alert', alert: { kind: 'distress-sound', confidence: 0.9 } }));
    camera.send(JSON.stringify({ type: 'alert', alert: { kind: 'bogus', confidence: 0.9 } }));
    await waitFor(() => camera.messages.some(m => m.type === 'error'));
    assert.equal((await f.api('/alerts', 'GET', null, owner)).body.length, 2);
    // 뷰어는 알림을 보낼 수 없다.
    ownerSocket.send(JSON.stringify({ type: 'alert', alert: { kind: 'fall', confidence: 1 } }));
    await new Promise(r => setTimeout(r, 100));
    assert.equal((await f.api('/alerts', 'GET', null, owner)).body.length, 2);
  } finally { await f.close(); }
});

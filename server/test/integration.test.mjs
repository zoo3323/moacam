import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createApplication } from '../app.mjs';

async function fixture(options = {}) {
  const service = createApplication({ databasePath: ':memory:', publicUrl: 'http://localhost:8080', test: true, stunUrl: '', ...options });
  service.server.listen(0, '127.0.0.1'); await once(service.server, 'listening');
  const base = `http://127.0.0.1:${service.server.address().port}`;
  const sockets = [];
  async function api(path, method = 'GET', body, token, extra = {}) {
    const response = await fetch(base + '/api' + path, { method, headers: { 'Content-Type': 'application/json', 'X-MoaCam': '1', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), headers: response.headers };
  }
  async function register(email) { const result = await api('/auth/register', 'POST', { email, name: email.split('@')[0], password: 'moacam-password-123' }); assert.equal(result.status, 201); return result.body.token; }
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

test('registration protects credentials and persists across logout; CSRF/origin checked', async () => {
  const f = await fixture(); try {
    const owner = await f.register('owner@example.com');
    const me = await f.api('/me', 'GET', null, owner); assert.equal(me.body.role, 'owner'); assert.equal(me.body.user.password, undefined);
    assert.equal((await f.api('/auth/login', 'POST', { email: 'owner@example.com', password: 'wrong-password-123' })).status, 401);
    const raw = await fetch(f.base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }); assert.equal(raw.status, 403);
    assert.equal((await f.api('/me', 'GET', null, owner, { Origin: 'https://evil.example' })).status, 403);
    const logout = await f.api('/auth/logout', 'POST', {}, owner); assert.equal(logout.status, 200);
    assert.equal((await f.api('/me', 'GET', null, owner)).status, 401);
    const login = await f.api('/auth/login', 'POST', { email: 'owner@example.com', password: 'moacam-password-123' }); assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie'), /HttpOnly/); assert.match(login.headers.get('set-cookie'), /SameSite=Strict/);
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
    await waitFor(() => f.service.db.prepare('SELECT last_seen FROM cameras WHERE id=?').get(camera.cameraId).last_seen > 0);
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
    await waitFor(() => f.service.db.prepare('SELECT last_seen FROM cameras WHERE id=?').get(camera.cameraId).last_seen > 0);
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
    await waitFor(() => source.messages.some(m => m.type === 'error')); assert.equal(f.service.db.prepare('SELECT last_seen FROM cameras WHERE id=?').get(camera.cameraId).last_seen, 0);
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
    await waitFor(() => f.service.db.prepare('SELECT last_seen FROM cameras WHERE id=?').get(camera.cameraId).last_seen > 0);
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
  const f = await fixture({ liveWindowMs: 400, sweepMs: 60 }); try {
    const owner = await f.register('owner@example.com'); const camera = await f.paired(owner);
    const source = await f.ws(camera.device, true); source.send(JSON.stringify({ type: 'status', status: state }));
    const viewer = await f.ws(owner); viewer.send(JSON.stringify({ type: 'watch', cameraId: camera.cameraId }));
    await waitFor(() => viewer.messages.some(m => m.type === 'watching'));
    await new Promise(r => setTimeout(r, 900));
    assert.equal((await f.api('/cameras', 'GET', null, owner)).body[0].online, true);
    assert.equal(viewer.messages.some(m => m.type === 'ended'), false);
  } finally { await f.close(); }
});

// Cloudflare 진입점. /api·/signal은 Durable Object 하나(Hub)가 받고, 나머지는 web/dist 정적 파일이 받는다.
// Hub는 SQLite 저장소와 모든 웹소켓을 쥐고 core.js를 돌린다. 웹소켓은 hibernation 방식이라 쉬는 동안 요금이 쌓이지 않는다.
import { DurableObject } from 'cloudflare:workers';
import { createHub } from './core.js';
import { firebaseVerifier } from './auth.js';

const number = value => Number(value) || undefined;

// Cloudflare TURN(Realtime). 키를 넣었을 때만 쓴다. 응답 모양은 켤 때 실제로 확인할 것.
async function cloudflareIce(env) {
  const stun = [{ urls: env.STUN_URL || 'stun:stun.cloudflare.com:3478' }];
  if (!env.TURN_KEY_ID || !env.TURN_KEY_TOKEN) return () => stun;
  return async () => {
    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 3600 }) });
    if (!response.ok) return stun;
    const { iceServers } = await response.json();
    return Array.isArray(iceServers) ? iceServers : [iceServers];
  };
}

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.ready = cloudflareIce(env).then(iceServers => {
      this.hub = createHub({
        db: { all: (query, ...args) => sql.exec(query, ...args).toArray(), run: (query, ...args) => { sql.exec(query, ...args); }, transaction: fn => ctx.storage.transactionSync(fn) },
        sockets: {
          list: () => ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN),
          meta: ws => ws.deserializeAttachment(), setMeta: (ws, meta) => ws.serializeAttachment(meta),
          send: (ws, value) => { try { ws.send(JSON.stringify(value)); } catch {} },
          close: (ws, code, reason) => { try { ws.close(code, reason); } catch {} },
          lastPing: ws => ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0,
        },
        schedule: at => ctx.storage.setAlarm(at),
        verifyToken: firebaseVerifier({ projectId: env.FIREBASE_PROJECT_ID, keysUrl: env.FIREBASE_KEYS_URL || undefined }),
        iceServers, relayConfigured: !!env.TURN_KEY_ID,
        publicUrl: env.PUBLIC_URL,
        limits: { cameras: number(env.MAX_CAMERAS_PER_HOME), members: number(env.MAX_MEMBERS_PER_HOME), viewersPerCamera: number(env.MAX_VIEWERS_PER_CAMERA),
          viewersPerHome: number(env.MAX_VIEWERS_PER_HOME), watchMs: number(env.WATCH_CHECK_MS), answerMs: number(env.WATCH_ANSWER_MS) },
      });
    });
  }
  async fetch(request) {
    await this.ready;
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return this.hub.fetch(request);
    const meta = await this.hub.admit(request);
    if (!meta) return new Response('Unauthorized', { status: 401 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(meta);
    this.hub.opened(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, message) { await this.ready; this.hub.message(ws, message); }
  async webSocketClose(ws) { await this.ready; this.hub.closed(ws); }
  async webSocketError(ws) { await this.ready; this.hub.closed(ws); }
  async alarm() { await this.ready; this.hub.tick(); }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/') || pathname === '/signal') return env.HUB.get(env.HUB.idFromName('main')).fetch(request);
    return env.ASSETS.fetch(request);
  },
};

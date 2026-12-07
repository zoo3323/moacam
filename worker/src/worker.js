// Cloudflare 진입점.
//   - Worker(이 파일의 default): 앞단(front.js). 로그인 확인 후 집·사람 객체로 넘긴다. 나머지 경로는 web/dist 정적 파일.
//   - Hub: 집 하나의 Durable Object(idFromName(집 ID)). SQLite 저장소와 그 집의 웹소켓을 쥐고 home.js를 돌린다.
//     웹소켓은 hibernation 방식이라 쉬는 동안 요금이 쌓이지 않는다.
//   - Person: 사람 한 명의 Durable Object(idFromName(Firebase uid)). person.js를 돌린다.
// 집과 사람이 각자 객체를 가지므로 사용자가 늘어도 한 객체에 일이 몰리지 않는다.
import { DurableObject } from 'cloudflare:workers';
import { createHome } from './home.js';
import { createPerson } from './person.js';
import { createFront } from './front.js';
import { firebaseVerifier } from './auth.js';

const number = value => Number(value) || undefined;
const homeOf = (env, id) => env.HUB.get(env.HUB.idFromName(id));
const personOf = (env, id) => env.PERSON.get(env.PERSON.idFromName(id));
const sqlite = ctx => ({
  all: (query, ...args) => ctx.storage.sql.exec(query, ...args).toArray(),
  run: (query, ...args) => { ctx.storage.sql.exec(query, ...args); },
  transaction: fn => ctx.storage.transactionSync(fn),
});

// Cloudflare TURN(Realtime). 키를 넣었을 때만 쓴다. 응답은 { iceServers: [STUN, TURN(username·credential)] } 모양이다(2026-10-21 확인).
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

// 생성형 AI 상황 설명. AI 감지 알림에 붙은 사진 한 장을 보고 한국어 한 줄로 설명한다. 사진은 저장하지 않는다.
// OPENAI_API_KEY가 있을 때만 켠다(없으면 감지 알림만 간다).
function openaiDescriber(env) {
  if (!env.OPENAI_API_KEY) return null;
  const model = env.OPENAI_VISION_MODEL || 'gpt-4.1-mini';
  return async (jpeg, kind, label) => {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 120, temperature: 0.2, messages: [
        { role: 'system', content: '너는 독거 어르신과 반려동물을 지켜보는 홈캠의 안전 보조원이다. 사진 한 장을 보고 보호자가 바로 판단할 수 있게 자연스럽고 문법에 맞는 한국어로 짧게(60자 이내) 설명한다. 형식: 「<보이는 상황>. <판단>.」 예: 「거실 바닥에 사람이 누운 채 움직임이 거의 없습니다. 즉시 확인이 필요합니다.」 같은 말을 반복하지 않는다. 사람 얼굴이나 신원, 나이는 추측하지 않고 「사람」이라고 부른다. 보이지 않는 것은 단정하지 않는다. 위험해 보이면 「즉시 확인이 필요합니다.」로 끝낸다.' },
        { role: 'user', content: [{ type: 'text', text: `기기 AI가 '${label}'(${kind})을 감지했다. 사진 속 상황을 설명해 줘.` }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg}`, detail: 'low' } }] },
      ] }),
    });
    if (!response.ok) throw new Error(`openai ${response.status}`);
    const data = await response.json();
    return data.choices?.[0]?.message?.content || '';
  };
}

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.ready = cloudflareIce(env).then(iceServers => {
      this.home = createHome({
        db: sqlite(ctx),
        sockets: {
          list: () => ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN),
          meta: ws => ws.deserializeAttachment(), setMeta: (ws, meta) => ws.serializeAttachment(meta),
          send: (ws, value) => { try { ws.send(JSON.stringify(value)); } catch {} },
          close: (ws, code, reason) => { try { ws.close(code, reason); } catch {} },
          lastPing: ws => ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0,
        },
        schedule: at => ctx.storage.setAlarm(at),
        notify: (userId, homeId, role) => personOf(env, userId).sync({ homeId, role }),
        iceServers, publicUrl: env.PUBLIC_URL, describe: openaiDescriber(env),
        limits: { cameras: number(env.MAX_CAMERAS_PER_HOME), members: number(env.MAX_MEMBERS_PER_HOME), viewersPerCamera: number(env.MAX_VIEWERS_PER_CAMERA),
          viewersPerHome: number(env.MAX_VIEWERS_PER_HOME), watchMs: number(env.WATCH_CHECK_MS), answerMs: number(env.WATCH_ANSWER_MS) },
      });
    });
  }
  async api(call) { await this.ready; return this.home.api(call); }
  async create(call) { await this.ready; return this.home.create(call); }
  async accept(call) { await this.ready; return this.home.accept(call); }
  async leave(call) { await this.ready; return this.home.leave(call); }
  // 웹소켓 연결만 fetch로 받는다(hibernation은 객체가 직접 소켓을 받아야 한다).
  async fetch(request) {
    await this.ready;
    const meta = request.headers.get('upgrade')?.toLowerCase() === 'websocket' && await this.home.admit(request);
    if (!meta) return new Response('Unauthorized', { status: 401 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(meta);
    this.home.opened(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, message) { await this.ready; await this.home.message(ws, message); }
  async webSocketClose(ws) { await this.ready; this.home.closed(ws); }
  async webSocketError(ws) { await this.ready; this.home.closed(ws); }
  async alarm() { await this.ready; this.home.tick(); }
}

export class Person extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.person = createPerson({ db: sqlite(ctx), home: id => homeOf(env, id) });
  }
  account(call) { return this.person.account(call); }
  current(call) { return this.person.current(call); }
  select(call) { return this.person.select(call); }
  accept(call) { return this.person.accept(call); }
  sync(call) { return this.person.sync(call); }
  remove(call) { return this.person.remove(call); }
}

// 앞단은 Worker 인스턴스마다 하나 만들어 둔다(Firebase 공개 키 캐시를 이어 쓰려고).
let front;
export default {
  async fetch(request, env) {
    front ??= createFront({
      verifyToken: firebaseVerifier({ projectId: env.FIREBASE_PROJECT_ID, keysUrl: env.FIREBASE_KEYS_URL || undefined }),
      home: id => homeOf(env, id), person: id => personOf(env, id),
      publicUrl: env.PUBLIC_URL, relayConfigured: !!env.TURN_KEY_ID,
    });
    const { pathname } = new URL(request.url);
    if (pathname === '/signal') {
      const id = front.signalHome(request);
      return id ? homeOf(env, id).fetch(request) : new Response('Unauthorized', { status: 401 });
    }
    if (pathname.startsWith('/api/')) return front.fetch(request);
    return env.ASSETS.fetch(request);
  },
};

// 앞단(front.js)·집(home.js)·사람(person.js)이 같이 쓰는 작은 도구들.
import { z } from 'zod';

const encoder = new TextEncoder();
export const hash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))].map(b => b.toString(16).padStart(2, '0')).join('');
export const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

// 기기 토큰·연결 링크·초대 링크·웹소켓 입장권은 모두 "집ID.비밀값" 모양이다.
// 앞단은 점 앞부분만 보고 어느 집으로 보낼지 정하고, 진짜인지는 그 집이 해시로 확인한다.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const homeToken = homeId => `${homeId}.${secret()}`;
export const homeOf = token => { const id = String(token || '').split('.')[0]; return UUID.test(id) ? id : null; };

export const messages = {
  device: '카메라 연결이 해제됐어요. 새 연결 링크로 등록해 주세요.',
  pairLink: '연결 링크가 만료되었거나 이미 사용됐어요. 앱에서 새 링크를 만들어 주세요.',
  claim: '연결 요청이 만료됐어요. 새 링크로 다시 연결해 주세요.',
  invite: '초대 링크가 만료되었거나 이미 사용됐어요.',
};

// 집·사람 객체의 메서드는 예외를 던지지 않고 {status, body}를 돌려준다.
// Cloudflare 객체 사이 호출(RPC)에서는 예외의 status·code가 사라지기 때문이다.
export async function outcome(fn) {
  try {
    const result = await fn();
    return { status: result?.status || 200, body: result?.body ?? { ok: true }, ...(result?.cookies ? { cookies: result.cookies } : {}) };
  } catch (error) {
    const status = error instanceof z.ZodError ? 400 : error.status || 500;
    if (status === 500) console.error('operation failed:', error?.name, error?.message);
    const message = status === 500 ? '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' : error instanceof z.ZodError ? '입력한 내용을 확인해 주세요.' : error.message;
    return { status, body: { error: message, ...(error.code ? { code: error.code } : {}) } };
  }
}
export const unwrap = result => { if (result.status >= 400) throw fail(result.status, result.body.error, result.body.code); return result.body; };

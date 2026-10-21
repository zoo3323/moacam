// Firebase 로그인 토큰(ID 토큰) 확인. 구글 공개 키로 서명을 검사하고 발급처·대상·만료를 본다.
// Cloudflare Workers와 Node 모두 Web Crypto만 쓴다.
const KEYS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const text = new TextDecoder();
const decode = part => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = part => JSON.parse(text.decode(decode(part)));
const denied = message => Object.assign(new Error(message), { status: 401 });

const fetchFrom = url => async () => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Firebase key fetch failed');
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') || '')?.[1] || 3600);
  return { keys: (await response.json()).keys, maxAge };
};

// keysUrl은 맥에서 Cloudflare 실행 환경을 시험할 때만 바꾼다(배포 설정에는 넣지 않는다).
export function firebaseVerifier({ projectId, keysUrl = KEYS_URL, fetchKeys = fetchFrom(keysUrl), now = Date.now }) {
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is required');
  let cache = { keys: new Map(), until: 0 };
  async function key(kid) {
    if (now() >= cache.until || !cache.keys.has(kid)) {
      const { keys, maxAge = 3600 } = await fetchKeys();
      const imported = new Map();
      for (const jwk of keys) imported.set(jwk.kid, await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
      cache = { keys: imported, until: now() + maxAge * 1000 };
    }
    return cache.keys.get(kid);
  }
  return async token => {
    const parts = String(token).split('.');
    if (parts.length !== 3) throw denied('로그인이 필요해요.');
    let header, claims;
    try { header = json(parts[0]); claims = json(parts[1]); } catch { throw denied('로그인이 필요해요.'); }
    if (header.alg !== 'RS256' || !header.kid) throw denied('로그인이 필요해요.');
    const publicKey = await key(header.kid);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    if (!publicKey || !await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, decode(parts[2]), signed)) throw denied('로그인이 필요해요.');
    const seconds = now() / 1000;
    if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) throw denied('로그인이 필요해요.');
    if (!claims.sub || claims.sub.length > 128 || typeof claims.exp !== 'number' || claims.exp <= seconds) throw denied('로그인이 만료됐어요. 다시 로그인해 주세요.');
    if (claims.iat > seconds + 300 || claims.auth_time > seconds + 300) throw denied('로그인이 필요해요.');
    return claims;
  };
}

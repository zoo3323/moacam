import { auth } from './firebase';
export class ApiError extends Error { constructor(message: string, public status: number, public code?: string) { super(message); } }
export async function api<T = any>(path: string, method='GET', body?: unknown): Promise<T> {
  let response: Response;
  // 카메라 기기 요청(/device/…)은 기기 쿠키로만 확인한다. 같은 브라우저에 로그인돼 있어도 로그인 토큰을 붙이지 않는다.
  const user = path.startsWith('/device/') ? null : auth.currentUser;
  try {
    const token = user ? await user.getIdToken() : null;
    response = await fetch(`/api${path}`, {method, credentials:'same-origin', headers:{'Content-Type':'application/json','X-MoaCam':'1',...(token ? {Authorization:`Bearer ${token}`} : {})}, ...(body !== undefined ? {body:JSON.stringify(body)} : {})});
  }
  catch { throw new ApiError('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', 0); }
  let data: any = null;
  try { data = await response.json(); } catch { /* 서버 앞단이 JSON이 아닌 오류 페이지를 돌려준 경우 */ }
  if (!response.ok) throw new ApiError(data?.error || (response.status === 429 ? '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.' : response.status >= 500 ? '서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.' : '요청을 처리하지 못했어요.'), response.status, data?.code);
  return data as T;
}
export type Permissions={video:boolean;audio:boolean;control:boolean};
export type Camera={id:string;name:string;kind:'web'|'android';online:boolean;lastSeen:number;viewers:number;permissions:Permissions;pending:null|{id:string;agent:string};ai?:import('./ai/rules').AiSettings;alerts?:number;status:{capturing?:boolean;microphone?:boolean;battery?:number|null;charging?:boolean|null;display?:string;wakeLock?:boolean}};
export function socketUrl(ticket:string){return `${location.protocol==='https:'?'wss':'ws'}://${location.host}/signal?ticket=${encodeURIComponent(ticket)}`;}
export type Alert={id:number;cameraId:string;cameraName:string;kind:string;level:'critical'|'warning'|'info';label:string;confidence:number;detail:string;summary:string|null;time:number;ackName:string|null;ackAt:number|null};

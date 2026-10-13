export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function api<T = any>(path: string, method='GET', body?: unknown): Promise<T> {
  let response: Response;
  try { response = await fetch(`/api${path}`, {method, credentials:'same-origin', headers:{'Content-Type':'application/json','X-MoaCam':'1'}, ...(body !== undefined ? {body:JSON.stringify(body)} : {})}); }
  catch { throw new ApiError('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', 0); }
  let data: any = null;
  try { data = await response.json(); } catch { /* 서버 앞단이 JSON이 아닌 오류 페이지를 돌려준 경우 */ }
  if (!response.ok) throw new ApiError(data?.error || (response.status === 429 ? '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.' : response.status >= 500 ? '서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.' : '요청을 처리하지 못했어요.'), response.status);
  return data as T;
}
export type Permissions={video:boolean;audio:boolean;control:boolean};
export type Camera={id:string;name:string;kind:'web'|'android';online:boolean;lastSeen:number;viewers:number;permissions:Permissions;pending:null|{id:string;agent:string};status:{capturing?:boolean;microphone?:boolean;battery?:number|null;charging?:boolean|null;display?:string;wakeLock?:boolean}};
export function socketUrl(ticket:string){return `${location.protocol==='https:'?'wss':'ws'}://${location.host}/signal?ticket=${encodeURIComponent(ticket)}`;}

export async function api<T = any>(path: string, method='GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {method, credentials:'same-origin', headers:{'Content-Type':'application/json','X-MoaCam':'1'}, ...(body !== undefined ? {body:JSON.stringify(body)} : {})});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '연결을 확인해 주세요.');
  return data as T;
}
export type Permissions={video:boolean;audio:boolean;control:boolean};
export type Camera={id:string;name:string;kind:'web'|'android';online:boolean;lastSeen:number;viewers:number;permissions:Permissions;pending:null|{id:string;agent:string};status:{capturing?:boolean;microphone?:boolean;battery?:number|null;charging?:boolean|null;display?:string;wakeLock?:boolean}};
export function socketUrl(ticket:string){return `${location.protocol==='https:'?'wss':'ws'}://${location.host}/signal?ticket=${encodeURIComponent(ticket)}`;}

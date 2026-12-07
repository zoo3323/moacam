import {api,socketUrl} from './api';
import type {Permissions} from './api';
/** 영상이 중계 서버를 거쳐 갈 때만 화질을 낮춘다(720p → 480p, 0.7Mbps). 직접 연결은 그대로 둔다. */
async function capRelay(peer:RTCPeerConnection){
  try{
    const stats=await peer.getStats();let relay=false;
    stats.forEach(r=>{if(r.type==='candidate-pair'&&r.nominated&&r.state==='succeeded'){if(stats.get(r.localCandidateId)?.candidateType==='relay'||stats.get(r.remoteCandidateId)?.candidateType==='relay')relay=true;}});
    if(!relay)return;
    for(const sender of peer.getSenders()){
      if(sender.track?.kind!=='video')continue;
      const p=sender.getParameters();if(!p.encodings?.length)continue;
      p.encodings[0].maxBitrate=700_000;p.encodings[0].scaleResolutionDownBy=1.5;await sender.setParameters(p);
    }
  }catch{/* 화질을 낮추지 못해도 영상은 그대로 간다 */}
}
export class Capture {
  socket:WebSocket|null=null; stream:MediaStream|null=null; peers=new Map<string,RTCPeerConnection>(); candidates=new Map<string,RTCIceCandidateInit[]>();
  running=false; ticks=0; timer:ReturnType<typeof setInterval>|null=null; retry:ReturnType<typeof setTimeout>|null=null; wake:WakeLockSentinel|null=null;
  config:RTCConfiguration={}; onChange:()=>void=()=>{}; onError:(message:string)=>void=()=>{};
  /** 서버가 이 카메라의 AI 감지 설정을 알려 줄 때(연결 직후·관리자가 바꿀 때). */
  onAi:(ai:any)=>void=()=>{};
  /** 기기 안 AI가 감지한 일을 서버로 보낸다. 사진은 생성형 AI 상황 설명에만 쓰이고 저장되지 않는다. */
  alert(kind:string,confidence:number,detail:string,snapshot:string|null){this.send({type:'alert',alert:{kind,confidence,detail,...(snapshot&&snapshot.length<400000?{snapshot}:{})}});}
  async start(deviceId:string,microphone:boolean){
    if (!window.isSecureContext) throw new Error('카메라 연결에는 HTTPS 주소가 필요해요.');
    this.stream=await navigator.mediaDevices.getUserMedia({video:{...(deviceId?{deviceId:{exact:deviceId}}:{}),width:{ideal:1280},height:{ideal:720},frameRate:{ideal:15,max:24}},audio:microphone});
    for(const track of this.stream.getTracks())track.onended=()=>{this.stop();this.onError('카메라 연결이 끊겼어요. 장치를 확인하고 다시 시작해 주세요.');};
    this.running=true;
    await this.connect();
    // 30초마다 'ping'(서버가 깨지 않고 바로 답한다)으로 연결을 살려 두고, 상태는 1분마다·화면이 바뀔 때 보낸다.
    this.timer=setInterval(()=>{if(this.socket?.readyState===WebSocket.OPEN)this.socket.send('ping');if(++this.ticks%2===0)void this.report();},30000);
    document.addEventListener('visibilitychange',this.visible);this.onChange();
  }
  async connect(){
    if(!this.running)return;
    try {
      const ticket=await api('/device/ticket','POST',{});this.config={iceServers:ticket.iceServers};
      const socket=new WebSocket(socketUrl(ticket.ticket));this.socket=socket;
      socket.onopen=()=>{this.report();this.onChange();};
      socket.onmessage=event=>{if(event.data==='pong')return;void this.message(JSON.parse(event.data)).catch(e=>this.onError(e.message));};
      socket.onclose=()=>{for(const id of this.peers.keys())this.endPeer(id);this.onChange();if(this.running)this.retry=setTimeout(()=>void this.connect(),2500);};
    } catch(e){this.onError((e as Error).message);if(this.running)this.retry=setTimeout(()=>void this.connect(),5000);}
  }
  send(value:unknown){if(this.socket?.readyState===WebSocket.OPEN)this.socket.send(JSON.stringify(value));}
  async message(message:any){
    if(message.type==='watch'){
      const peer=new RTCPeerConnection(this.config);this.peers.set(message.viewerId,peer);this.candidates.set(message.viewerId,[]);
      const permissions=message.permissions as Permissions;
      for(const track of this.stream?.getTracks()||[])if((track.kind==='video'&&permissions.video)||(track.kind==='audio'&&permissions.audio))peer.addTrack(track,this.stream!);
      peer.onicecandidate=event=>{if(event.candidate)this.send({type:'signal',viewerId:message.viewerId,candidate:event.candidate.toJSON()});};
      peer.onconnectionstatechange=()=>{if(['failed','closed'].includes(peer.connectionState))this.endPeer(message.viewerId);else if(peer.connectionState==='connected')void capRelay(peer);};
      await peer.setLocalDescription(await peer.createOffer());this.send({type:'signal',viewerId:message.viewerId,description:peer.localDescription?.toJSON()});this.onChange();
    }else if(message.type==='signal'){
      const peer=this.peers.get(message.viewerId);if(!peer)return;
      if(message.description){await peer.setRemoteDescription(message.description);for(const c of this.candidates.get(message.viewerId)||[])await peer.addIceCandidate(c);this.candidates.set(message.viewerId,[]);}
      if(message.candidate){if(peer.remoteDescription)await peer.addIceCandidate(message.candidate);else this.candidates.get(message.viewerId)?.push(message.candidate);}
    }else if(message.type==='unwatch'){this.endPeer(message.viewerId);}
    else if((message.type==='ready'||message.type==='ai-config')&&message.ai){this.onAi(message.ai);}
    else if(message.type==='stop-capture'){await this.stop();}
    else if(message.type==='revoked'){await this.stop();this.onError(message.reason);}
    else if(message.type==='error'){this.onError(message.message);}
  }
  endPeer(id:string){this.peers.get(id)?.close();this.peers.delete(id);this.candidates.delete(id);this.onChange();}
  async report(){
    let battery:number|null=null,charging:boolean|null=null;
    try{const n=navigator as Navigator&{getBattery?:()=>Promise<{level:number;charging:boolean}>};if(n.getBattery){const b=await n.getBattery();battery=Math.round(b.level*100);charging=b.charging;}}catch{/* unavailable */}
    this.send({type:'status',status:{capturing:!!this.stream?.getVideoTracks().some(t=>t.readyState==='live'),microphone:!!this.stream?.getAudioTracks().length,battery,charging,display:document.visibilityState==='visible'?'visible':'hidden',wakeLock:!!this.wake&&!this.wake.released,source:'web'}});
  }
  visible=()=>{void this.report();};
  async keepScreen(){try{this.wake=await navigator.wakeLock.request('screen');this.wake.addEventListener('release',()=>{this.wake=null;this.onChange();void this.report();});this.onChange();void this.report();}catch{throw new Error('이 브라우저에서는 화면 켜짐 유지 요청을 사용할 수 없어요.');}}
  async stop(){this.running=false;document.removeEventListener('visibilitychange',this.visible);if(this.retry)clearTimeout(this.retry);if(this.timer)clearInterval(this.timer);for(const track of this.stream?.getTracks()||[]){track.onended=null;track.stop();}this.stream=null;for(const id of this.peers.keys())this.endPeer(id);await this.wake?.release();this.wake=null;await this.report();this.socket?.close();this.socket=null;this.onChange();}
}
export class Viewer {
  socket:WebSocket|null=null;peer:RTCPeerConnection|null=null;stream:MediaStream|null=null;id='';pinger:ReturnType<typeof setInterval>|null=null;candidates:RTCIceCandidateInit[]=[];config:RTCConfiguration={};
  onStream:(stream:MediaStream|null)=>void=()=>{};onState:(state:string)=>void=()=>{};onEnd:()=>void=()=>{};
  /** 오래 켜 두면 서버가 계속 볼지 묻는다. 남은 초를 주고, 물음이 끝나면 null. */
  onAsk:(seconds:number|null)=>void=()=>{};
  keep(){this.socket?.send(JSON.stringify({type:'continue'}));this.onAsk(null);}
  async start(cameraId:string){
    await this.stop();this.onState('연결 중');const ticket=await api('/rtc/ticket','POST',{});this.config={iceServers:ticket.iceServers};
    const socket=new WebSocket(socketUrl(ticket.ticket));this.socket=socket;
    socket.onopen=()=>{socket.send(JSON.stringify({type:'watch',cameraId}));this.pinger=setInterval(()=>{if(socket.readyState===WebSocket.OPEN)socket.send('ping');},30000);};
    socket.onmessage=event=>{if(event.data==='pong')return;void this.message(JSON.parse(event.data)).catch(e=>{this.onState(e.message);this.peer?.close();});};
    socket.onclose=()=>{if(this.pinger)clearInterval(this.pinger);this.peer?.close();for(const t of this.stream?.getTracks()||[])t.stop();this.stream=null;this.onStream(null);this.onState('연결이 끊겼어요. 다시 연결해 주세요.');this.onAsk(null);this.onEnd();};
  }
  async message(message:any){
    if(message.type==='watching'){this.id=message.viewerId;this.peer=new RTCPeerConnection(this.config);this.stream=new MediaStream();
      this.peer.ontrack=event=>{this.stream!.addTrack(event.track);this.onStream(this.stream!);};
      this.peer.onicecandidate=event=>{if(event.candidate)this.socket?.send(JSON.stringify({type:'signal',viewerId:this.id,candidate:event.candidate.toJSON()}));};
      this.peer.onconnectionstatechange=()=>{const state=this.peer?.connectionState;this.onState(state==='connected'?'실시간':state==='failed'?'연결 실패 · 다시 연결해 주세요.':'연결 중');if(state==='failed')this.onEnd();};
    } else if(message.type==='signal'&&this.peer){
      if(message.description){await this.peer.setRemoteDescription(message.description);for(const c of this.candidates)await this.peer.addIceCandidate(c);this.candidates=[];await this.peer.setLocalDescription(await this.peer.createAnswer());this.socket?.send(JSON.stringify({type:'signal',viewerId:this.id,description:this.peer.localDescription?.toJSON()}));}
      if(message.candidate){if(this.peer.remoteDescription)await this.peer.addIceCandidate(message.candidate);else this.candidates.push(message.candidate);}
    }else if(message.type==='still-watching'){this.onAsk(message.seconds);
    }else if(message.type==='error'||message.type==='ended'){this.onAsk(null);this.peer?.close();for(const t of this.stream?.getTracks()||[])t.stop();this.stream=null;this.onStream(null);this.onState(message.message||message.reason);this.onEnd();}
  }
  async stop(){this.onAsk(null);if(this.pinger)clearInterval(this.pinger);this.pinger=null;if(this.socket)this.socket.onclose=null;this.socket?.close();this.socket=null;this.peer?.close();this.peer=null;for(const t of this.stream?.getTracks()||[])t.stop();this.stream=null;this.candidates=[];this.onStream(null);}
}

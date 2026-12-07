// 로그인한 동안 열어 두는 알림 소켓. 영상을 보지 않아도 AI 안전 알림을 바로 받는다.
// 서버 쪽 소켓은 hibernation이라 쉬는 동안 요금이 들지 않는다. 30초마다 ping으로 살려 둔다.
import { api, socketUrl } from '../api';
import type { Alert } from '../api';

export class AlertFeed {
  private socket: WebSocket | null = null;
  private pinger: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private on = false;
  onAlert: (alert: Alert) => void = () => {};
  async start() {
    this.on = true;
    if (this.socket) return;
    try {
      const ticket = await api('/rtc/ticket', 'POST', {});
      if (!this.on) return;
      const socket = new WebSocket(socketUrl(ticket.ticket));
      this.socket = socket;
      socket.onopen = () => { this.pinger = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send('ping'); }, 30000); };
      socket.onmessage = (event) => {
        if (event.data === 'pong') return;
        try { const message = JSON.parse(event.data); if (message.type === 'alert') this.onAlert(message.alert); } catch { /* 모르는 메시지 */ }
      };
      socket.onclose = () => { if (this.pinger) clearInterval(this.pinger); this.socket = null; if (this.on) this.retry = setTimeout(() => void this.start(), 5000); };
    } catch {
      if (this.on) this.retry = setTimeout(() => void this.start(), 10000);
    }
  }
  stop() {
    this.on = false;
    if (this.retry) clearTimeout(this.retry);
    if (this.pinger) clearInterval(this.pinger);
    if (this.socket) { this.socket.onclose = null; this.socket.close(); }
    this.socket = null;
  }
}

/** 급한 알림에 짧은 경고음. 소리를 낼 수 없으면 조용히 넘어간다. */
export function beep(level: Alert['level']) {
  try {
    const context = new AudioContext(), gain = context.createGain();
    gain.gain.value = 0.15; gain.connect(context.destination);
    const times = level === 'critical' ? [0, 0.25, 0.5] : [0];
    for (const at of times) { const o = context.createOscillator(); o.frequency.value = level === 'critical' ? 880 : 660; o.connect(gain); o.start(context.currentTime + at); o.stop(context.currentTime + at + 0.15); }
    setTimeout(() => void context.close(), 1200);
  } catch { /* 소리 없음 */ }
}

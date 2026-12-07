// 카메라 기기 안에서 도는 AI. 영상과 소리는 이 브라우저 밖으로 나가지 않는다.
//   - 포즈 추정(MediaPipe PoseLandmarker lite): 골반 높이와 몸통 기울기 → 낙상·야간 활동
//   - 물체 검출(EfficientDet-Lite0): 사람·개·고양이 위치 → 반려동물 행동
//   - 소리 분류(YAMNet, 521종): 비명·울음, 유리 깨짐, 짖음
//   - 프레임 차이: 화면 전체 움직임 → 장시간 무동작
// 모델과 wasm은 우리 서버(/ai/)에서 받는다. 판단 규칙은 rules.ts.
import { FilesetResolver, ObjectDetector, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { AudioClassifier, FilesetResolver as AudioFiles } from '@mediapipe/tasks-audio';
import { Rules, defaultAi } from './rules';
import type { AiSettings, Hit } from './rules';

export type Live = {
  phase: 'off' | 'loading' | 'running' | 'error';
  message: string;
  person: boolean;
  posture: '' | '서 있음' | '앉음·숙임' | '누움';
  pets: number;
  sound: string;
  motion: number;
  lastHit: (Hit & { time: number }) | null;
};
type Box = { x: number; y: number; w: number; h: number; label: string; score: number };

const SKELETON = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const KO: Record<string, string> = { person: '사람', dog: '개', cat: '고양이' };
const SOUND_KO: [string, string][] = [['scream', '비명'], ['crying', '울음'], ['shout', '고함'], ['yell', '고함'], ['glass', '유리'], ['shatter', '깨짐'], ['bark', '개 짖음'], ['howl', '하울링'], ['whimper', '낑낑'], ['meow', '고양이 울음'], ['speech', '말소리'], ['music', '음악'], ['silence', '조용함'], ['television', 'TV 소리']];

const overlap = (a: Box, b: Box) => {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / Math.min(a.w * a.h, b.w * b.h || 1);
};
const inside = (p: { x: number; y: number }, b: Box) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

export class SafetyAI {
  rules = new Rules(defaultAi);
  live: Live = { phase: 'off', message: '', person: false, posture: '', pets: 0, sound: '', motion: 0, lastHit: null };
  onChange: () => void = () => {};
  onHit: (hit: Hit, snapshot: string | null) => void = () => {};
  private pose: PoseLandmarker | null = null;
  private detector: ObjectDetector | null = null;
  private audio: AudioClassifier | null = null;
  private video: HTMLVideoElement | null = null;
  private overlay: HTMLCanvasElement | null = null;
  private small = document.createElement('canvas');
  private previous: Uint8ClampedArray | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private frame = 0;
  private boxes: Box[] = [];
  private mic: MediaStream | null = null;
  private context: AudioContext | null = null;
  private samples: Float32Array[] = [];

  get ai() { return this.rules.ai; }
  configure(ai: AiSettings) {
    const soundChanged = ai.sound !== this.rules.ai.sound || ai.enabled !== this.rules.ai.enabled;
    this.rules.setAi(ai);
    if (this.live.phase === 'running' && soundChanged) void (ai.enabled && ai.sound ? this.startSound() : this.stopSound());
    this.onChange();
  }

  async start(video: HTMLVideoElement, overlay: HTMLCanvasElement | null, audioStream: MediaStream | null) {
    this.video = video; this.overlay = overlay;
    if (!this.rules.ai.enabled) { this.set({ phase: 'off', message: 'AI 안전 감지가 꺼져 있어요.' }); return; }
    this.set({ phase: 'loading', message: 'AI 모델을 불러오는 중…' });
    try {
      const vision = await FilesetResolver.forVisionTasks('/ai/vision');
      const make = async (delegate: 'GPU' | 'CPU') => Promise.all([
        PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: '/ai/models/pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO', numPoses: 1 }),
        ObjectDetector.createFromOptions(vision, { baseOptions: { modelAssetPath: '/ai/models/efficientdet_lite0.tflite', delegate }, runningMode: 'VIDEO', scoreThreshold: 0.4, maxResults: 5, categoryAllowlist: ['person', 'dog', 'cat'] }),
      ]);
      try { [this.pose, this.detector] = await make('GPU'); } catch { [this.pose, this.detector] = await make('CPU'); }
      this.rules = new Rules(this.rules.ai);
      this.timer = setInterval(() => this.tick(), 250);
      this.set({ phase: 'running', message: '' });
      if (this.rules.ai.sound) await this.startSound(audioStream);
    } catch (e) {
      this.set({ phase: 'error', message: `AI 모델을 불러오지 못했어요. (${(e as Error).message})` });
    }
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.stopSound();
    this.pose?.close(); this.detector?.close(); this.pose = null; this.detector = null;
    this.previous = null; this.boxes = [];
    this.overlay?.getContext('2d')?.clearRect(0, 0, this.overlay.width, this.overlay.height);
    this.set({ phase: 'off', message: '', person: false, posture: '', pets: 0, sound: '' });
  }

  /** 감지 시험: 지금 장면으로 알림 하나를 보낸다. */
  test() { this.emit({ kind: 'test', confidence: 1, detail: '카메라 기기에서 보낸 감지 시험' }); }

  private set(part: Partial<Live>) { this.live = { ...this.live, ...part }; this.onChange(); }

  private emit(hit: Hit) {
    this.set({ lastHit: { ...hit, time: Date.now() } });
    this.onHit(hit, this.rules.ai.describe ? this.snapshot() : null);
  }

  private snapshot(): string | null {
    const v = this.video; if (!v || !v.videoWidth) return null;
    const c = document.createElement('canvas'), w = 512; c.width = w; c.height = Math.round((v.videoHeight / v.videoWidth) * w);
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7).split(',')[1] || null;
  }

  private motionOf(v: HTMLVideoElement) {
    const w = 64, h = 36; this.small.width = w; this.small.height = h;
    const g = this.small.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(v, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h).data, gray = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) gray[i] = (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10;
    let changed = 0;
    if (this.previous) for (let i = 0; i < gray.length; i++) if (Math.abs(gray[i] - this.previous[i]) > 25) changed++;
    this.previous = gray;
    return changed / gray.length;
  }

  private tick() {
    const v = this.video;
    if (!v || !this.pose || !this.detector || v.readyState < 2 || !v.videoWidth) return;
    const t = performance.now(), now = Date.now(), aspect = v.videoWidth / v.videoHeight;
    try {
      const motion = this.motionOf(v);
      const result = this.pose.detectForVideo(v, t);
      const lm = result.landmarks[0];
      let posture: Live['posture'] = '', pose: { hipY: number; angle: number } | undefined;
      if (lm && [11, 12, 23, 24].every((i) => (lm[i].visibility ?? 1) > 0.4)) {
        const sx = (lm[11].x + lm[12].x) / 2, sy = (lm[11].y + lm[12].y) / 2, hx = (lm[23].x + lm[24].x) / 2, hy = (lm[23].y + lm[24].y) / 2;
        const angle = (Math.atan2(Math.abs((sx - hx) * aspect), Math.abs(sy - hy)) * 180) / Math.PI;
        pose = { hipY: hy, angle };
        posture = angle >= 55 ? '누움' : angle >= 30 ? '앉음·숙임' : '서 있음';
      }
      if (++this.frame % 2 === 0) {
        const found = this.detector.detectForVideo(v, t + 1).detections;
        this.boxes = found.map((d) => {
          const b = d.boundingBox!; const label = d.categories[0]?.categoryName || '', score = d.categories[0]?.score || 0;
          return { x: b.originX / v.videoWidth, y: b.originY / v.videoHeight, w: b.width / v.videoWidth, h: b.height / v.videoHeight, label, score };
        });
        // 쓰러진 사람을 개·고양이로 잘못 보는 일이 있어, 사람과 겹치거나 점수가 낮은 반려동물은 버린다.
        const people = this.boxes.filter((b) => b.label === 'person');
        const hip = lm ? { x: (lm[23].x + lm[24].x) / 2, y: (lm[23].y + lm[24].y) / 2 } : null;
        this.boxes = this.boxes.filter((b) => b.label === 'person' || (b.score >= 0.5 && !people.some((p) => overlap(p, b) > 0.3) && !(hip && inside(hip, b))));
      }
      // 누운 사람은 포즈가 잘 안 잡힌다. 그때는 사람 상자의 가로세로 비와 높이로 자세를 어림한다.
      const body = this.boxes.filter((b) => b.label === 'person').sort((a, b) => b.w * b.h - a.w * a.h)[0];
      if (!pose && body) {
        const ratio = (body.w * v.videoWidth) / (body.h * v.videoHeight);
        const angle = ratio >= 1.3 ? 75 : ratio <= 0.8 ? 10 : 10 + ((ratio - 0.8) / 0.5) * 65;
        pose = { hipY: body.y + body.h * 0.6, angle };
        posture = angle >= 55 ? '누움' : angle >= 30 ? '앉음·숙임' : '서 있음';
      }
      const pets = this.boxes.filter((b) => b.label === 'dog' || b.label === 'cat').map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 }));
      const person = !!lm || this.boxes.some((b) => b.label === 'person');
      for (const hit of this.rules.scene({ t: now, hour: new Date(now).getHours(), motion, person, pose, pets })) this.emit(hit);
      this.draw(lm);
      if (this.frame % 4 === 0 || person !== this.live.person || posture !== this.live.posture || pets.length !== this.live.pets) this.set({ person, posture, pets: pets.length, motion });
    } catch { /* 한 장면을 놓쳐도 다음 장면에서 다시 본다 */ }
  }

  private draw(lm: NormalizedLandmark[] | undefined) {
    const c = this.overlay, v = this.video; if (!c || !v) return;
    const w = c.clientWidth, h = c.clientHeight; if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
    const g = c.getContext('2d')!; g.clearRect(0, 0, w, h);
    // 미리보기는 object-fit: contain 이라 같은 비율로 맞춘다.
    const scale = Math.min(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * scale, dh = v.videoHeight * scale, ox = (w - dw) / 2, oy = (h - dh) / 2;
    const P = (x: number, y: number) => [ox + x * dw, oy + y * dh] as const;
    g.lineWidth = 3; g.font = '700 14px MoaSans, sans-serif';
    for (const b of this.boxes) {
      const [x, y] = P(b.x, b.y); g.strokeStyle = b.label === 'person' ? '#FFD60A' : '#22C55E';
      g.strokeRect(x, y, b.w * dw, b.h * dh); g.fillStyle = g.strokeStyle; g.fillText(KO[b.label] || b.label, x + 4, y + 16);
    }
    if (lm) {
      g.strokeStyle = this.live.posture === '누움' ? '#E5322D' : '#FFFFFF';
      for (const [a, b] of SKELETON) { if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue; const p = P(lm[a].x, lm[a].y), q = P(lm[b].x, lm[b].y); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
    }
  }

  private async startSound(given: MediaStream | null = null) {
    if (this.context) return;
    try {
      if (!this.audio) {
        const files = await AudioFiles.forAudioTasks('/ai/audio');
        this.audio = await AudioClassifier.createFromOptions(files, { baseOptions: { modelAssetPath: '/ai/models/yamnet.tflite' }, maxResults: 6, scoreThreshold: 0.1 });
      }
      // 소리는 분류에만 쓰고 보내지 않는다. 영상에 마이크를 켜지 않았으면 분석용으로만 따로 연다.
      this.mic = given && given.getAudioTracks().length ? null : await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
      const stream = this.mic || given!;
      const context = new AudioContext(); this.context = context;
      const source = context.createMediaStreamSource(stream), node = context.createScriptProcessor(16384, 1, 1);
      node.onaudioprocess = (event) => {
        this.samples.push(new Float32Array(event.inputBuffer.getChannelData(0)));
        const total = this.samples.reduce((n, s) => n + s.length, 0);
        if (total < context.sampleRate) return;
        const data = new Float32Array(total); let o = 0; for (const s of this.samples) { data.set(s, o); o += s.length; } this.samples = [];
        const results = this.audio!.classify(data, context.sampleRate);
        const categories = results.flatMap((r) => r.classifications[0]?.categories || []).map((c) => ({ name: c.categoryName, score: c.score }));
        const top = categories.sort((a, b) => b.score - a.score)[0];
        const name = top ? (SOUND_KO.find(([k]) => top.name.toLowerCase().includes(k))?.[1] ?? '') : '';
        if (name !== this.live.sound) this.set({ sound: name });
        for (const hit of this.rules.sound({ t: Date.now(), categories })) this.emit(hit);
      };
      const mute = context.createGain(); mute.gain.value = 0;
      source.connect(node); node.connect(mute); mute.connect(context.destination);
    } catch (e) {
      this.set({ sound: '', message: `소리 감지를 켜지 못했어요. 마이크 권한을 확인해 주세요. (${(e as Error).message})` });
    }
  }
  private async stopSound() {
    await this.context?.close().catch(() => {}); this.context = null; this.samples = [];
    for (const t of this.mic?.getTracks() || []) t.stop(); this.mic = null;
  }
}

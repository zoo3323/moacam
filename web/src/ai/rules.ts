// AI 안전 감지의 판단 규칙. 모델(포즈·물체·소리)이 낸 값을 받아 '알림을 낼지'만 정한다.
// 모델과 떨어져 있어 가짜 값으로 시험할 수 있다. 임계값은 저장소 루트의 AI.md와 같다(Android도 같은 값).

export type AiSettings = {
  enabled: boolean; fall: boolean; inactivity: boolean; inactivityMin: number;
  night: boolean; nightStart: number; nightEnd: number; pet: boolean; sound: boolean; describe: boolean;
};
export const defaultAi: AiSettings = { enabled: true, fall: true, inactivity: true, inactivityMin: 30, night: true, nightStart: 0, nightEnd: 5, pet: true, sound: true, describe: true };

export type AlertKind = 'fall' | 'no-motion' | 'distress-sound' | 'impact-sound' | 'night' | 'pet-restless' | 'pet-barking' | 'pet-inactive' | 'test';
export type Hit = { kind: AlertKind; confidence: number; detail: string };

/** 한 장면의 분석 결과. 좌표는 화면 크기에 대한 비율(0~1). */
export type Scene = {
  t: number; // ms
  hour: number; // 0~23, 그 장면의 시각
  motion: number; // 화면에서 바뀐 픽셀 비율(0~1)
  person: boolean;
  pose?: { hipY: number; angle: number }; // 골반 중심 높이, 몸통이 세로에서 기운 각도(도)
  pets: { x: number; y: number }[];
};
export type Sound = { t: number; categories: { name: string; score: number }[] };

export const T = {
  motion: 0.012, // 이 비율 이상 바뀌면 '움직임 있음'
  fallDrop: 0.2, fallWindow: 1500, lyingAngle: 55, fallConfirm: 3000, fallLook: 4000,
  floorLying: 60000, floorAngle: 60, floorHip: 0.6,
  nightWindow: 5 * 60000, nightActive: 60000,
  petWindow: 3 * 60000, petPresent: 0.7, petPath: 6, petMove: 0.03,
  distress: 0.35, distressWindow: 5000, distressHits: 2,
  impact: 0.4, bark: 0.3, barkWindow: 30000, barkRatio: 0.5, barkMin: 12,
  cooldown: 3 * 60000,
};

const DISTRESS = ['scream', 'shout', 'yell', 'crying', 'sobbing', 'wail', 'groan', 'whimper'];
const IMPACT = ['glass', 'shatter', 'smash', 'breaking', 'thump', 'crash'];
const PET = ['bark', 'howl', 'whimper (dog)', 'yip', 'bow-wow', 'growling', 'meow', 'caterwaul'];
const match = (name: string, words: string[]) => { const n = name.toLowerCase(); return words.some((w) => n.includes(w)); };
const best = (s: Sound, words: string[], exclude: string[] = []) =>
  Math.max(0, ...s.categories.filter((c) => match(c.name, words) && !match(c.name, exclude)).map((c) => c.score));

export const inNight = (hour: number, start: number, end: number) => (start === end ? false : start < end ? hour >= start && hour < end : hour >= start || hour < end);

export class Rules {
  ai: AiSettings;
  private poses: { t: number; hipY: number; angle: number }[] = [];
  private fallFrom: { t: number; drop: number } | null = null;
  private lyingSince = 0;
  private floorSince = 0;
  private lastMotion: number;
  private nightActs: { t: number; dt: number }[] = [];
  private lastScene = 0;
  private petSamples: { t: number; present: boolean; x: number; y: number }[] = [];
  private petAnchor: { x: number; y: number; t: number } | null = null;
  private petSeen = 0;
  private sounds: { t: number; distress: number; pet: number }[] = [];
  private fired = new Map<AlertKind, number>();

  constructor(ai: AiSettings = defaultAi, start = Date.now()) { this.ai = ai; this.lastMotion = start; }
  setAi(ai: AiSettings) { this.ai = ai; }

  private fire(t: number, hit: Hit, out: Hit[]) {
    if (t - (this.fired.get(hit.kind) ?? -Infinity) < T.cooldown) return;
    this.fired.set(hit.kind, t); out.push({ ...hit, confidence: Math.round(Math.min(1, Math.max(0, hit.confidence)) * 100) / 100 });
  }

  scene(s: Scene): Hit[] {
    const out: Hit[] = [];
    const dt = this.lastScene ? Math.min(2000, s.t - this.lastScene) : 0; this.lastScene = s.t;
    if (!this.ai.enabled) return out;
    const night = this.ai.night && inNight(s.hour, this.ai.nightStart, this.ai.nightEnd);
    const moving = s.motion >= T.motion;
    if (moving) this.lastMotion = s.t;

    // 낙상: 짧은 시간에 골반이 크게 떨어지고, 누운 자세가 몇 초 이어진다.
    if (this.ai.fall) {
      if (s.pose) {
        this.poses.push({ t: s.t, ...s.pose });
        this.poses = this.poses.filter((p) => s.t - p.t <= T.fallWindow);
        const top = Math.min(...this.poses.map((p) => p.hipY));
        const drop = s.pose.hipY - top;
        if (drop >= T.fallDrop && (!this.fallFrom || drop > this.fallFrom.drop)) this.fallFrom = { t: s.t, drop };
        const lying = s.pose.angle >= T.lyingAngle;
        if (lying) { if (!this.lyingSince) this.lyingSince = s.t; } else this.lyingSince = 0;
        if (this.fallFrom && s.t - this.fallFrom.t > T.fallLook + T.fallConfirm) this.fallFrom = null;
        if (this.fallFrom && this.lyingSince && s.t - this.lyingSince >= T.fallConfirm) {
          const secs = ((s.t - this.lyingSince) / 1000).toFixed(1);
          this.fire(s.t, { kind: 'fall', confidence: Math.min(0.97, 0.6 + Math.min(0.25, this.fallFrom.drop * 0.6) + Math.min(0.12, (s.pose.angle - T.lyingAngle) / 200)),
            detail: `급격한 하강(화면 높이의 ${Math.round(this.fallFrom.drop * 100)}%) 뒤 누운 자세 ${secs}초 지속` }, out);
          this.fallFrom = null;
        }
        // 넘어지는 순간을 못 봤어도 바닥에 누운 채 오래 있으면 알린다.
        const floor = s.pose.angle >= T.floorAngle && s.pose.hipY >= T.floorHip;
        if (floor) { if (!this.floorSince) this.floorSince = s.t; } else this.floorSince = 0;
        if (this.floorSince && s.t - this.floorSince >= T.floorLying && !night)
          this.fire(s.t, { kind: 'fall', confidence: 0.6, detail: `바닥 가까이 누운 자세 ${Math.round((s.t - this.floorSince) / 60000)}분 이상 지속` }, out);
      } else { this.lyingSince = 0; this.floorSince = 0; }
    }

    // 장시간 움직임 없음(활동 미감지). 밤에는 잠이라 보고 세지 않는다.
    if (this.ai.inactivity) {
      if (night) this.lastMotion = s.t;
      const still = s.t - this.lastMotion;
      if (still >= this.ai.inactivityMin * 60000) {
        this.fire(s.t, { kind: 'no-motion', confidence: Math.min(0.95, 0.7 + still / (this.ai.inactivityMin * 60000) / 10),
          detail: `${Math.round(still / 60000)}분 동안 화면에 움직임이 없음 (활동 미감지)` }, out);
        this.lastMotion = s.t;
      }
    }

    // 야간 이상 활동(배회 의심): 밤 시간에 사람이 보이며 오래 움직인다.
    if (night && s.person && moving) this.nightActs.push({ t: s.t, dt });
    this.nightActs = this.nightActs.filter((a) => s.t - a.t <= T.nightWindow);
    const active = this.nightActs.reduce((sum, a) => sum + a.dt, 0);
    if (night && active >= T.nightActive) {
      this.fire(s.t, { kind: 'night', confidence: Math.min(0.9, 0.6 + active / T.nightWindow),
        detail: `${this.ai.nightStart}시~${this.ai.nightEnd}시 사이 사람 움직임 ${Math.round(active / 1000)}초 (최근 5분)` }, out);
      this.nightActs = [];
    }

    // 반려동물: 서성임(불안), 오래 움직이지 않음.
    if (this.ai.pet) {
      const pet = s.pets[0];
      this.petSamples.push({ t: s.t, present: !!pet, x: pet?.x ?? 0, y: pet?.y ?? 0 });
      this.petSamples = this.petSamples.filter((p) => s.t - p.t <= T.petWindow);
      const span = s.t - this.petSamples[0].t;
      const seen = this.petSamples.filter((p) => p.present);
      let path = 0;
      for (let i = 1; i < seen.length; i++) path += Math.hypot(seen[i].x - seen[i - 1].x, seen[i].y - seen[i - 1].y);
      if (span >= T.petWindow * 0.95 && seen.length / this.petSamples.length >= T.petPresent && path >= T.petPath) {
        this.fire(s.t, { kind: 'pet-restless', confidence: Math.min(0.9, 0.5 + path / 30), detail: `3분 동안 쉬지 않고 서성임 (이동 거리 화면 폭의 ${path.toFixed(1)}배)` }, out);
        this.petSamples = [];
      }
      if (pet) {
        this.petSeen = s.t;
        if (!this.petAnchor || Math.hypot(pet.x - this.petAnchor.x, pet.y - this.petAnchor.y) >= T.petMove) this.petAnchor = { x: pet.x, y: pet.y, t: s.t };
        const limit = Math.max(120, this.ai.inactivityMin * 4) * 60000;
        if (s.t - this.petAnchor.t >= limit) {
          this.fire(s.t, { kind: 'pet-inactive', confidence: 0.6, detail: `반려동물이 ${Math.round((s.t - this.petAnchor.t) / 60000)}분 동안 거의 움직이지 않음` }, out);
          this.petAnchor = { x: pet.x, y: pet.y, t: s.t };
        }
      } else if (s.t - this.petSeen > 10 * 60000) this.petAnchor = null;
    }
    return out;
  }

  sound(s: Sound): Hit[] {
    const out: Hit[] = [];
    if (!this.ai.enabled || !this.ai.sound) return out;
    const distress = best(s, DISTRESS, ['dog']), impact = best(s, IMPACT), pet = this.ai.pet ? best(s, PET) : 0;
    this.sounds.push({ t: s.t, distress, pet });
    this.sounds = this.sounds.filter((x) => s.t - x.t <= T.barkWindow);
    const recent = this.sounds.filter((x) => s.t - x.t <= T.distressWindow && x.distress >= T.distress);
    if (recent.length >= T.distressHits) {
      this.fire(s.t, { kind: 'distress-sound', confidence: Math.max(...recent.map((x) => x.distress)) + 0.1, detail: `비명·울음·고함으로 분류된 소리가 5초 안에 ${recent.length}번` }, out);
    }
    if (impact >= T.impact) this.fire(s.t, { kind: 'impact-sound', confidence: impact, detail: '유리 깨짐·충격음으로 분류된 소리' }, out);
    if (this.ai.pet && this.sounds.length >= T.barkMin) {
      const barking = this.sounds.filter((x) => x.pet >= T.bark).length;
      if (barking / this.sounds.length >= T.barkRatio)
        this.fire(s.t, { kind: 'pet-barking', confidence: Math.min(0.95, 0.4 + barking / this.sounds.length / 2), detail: `최근 30초 중 ${barking}초 동안 짖음·울음` }, out);
    }
    return out;
  }
}

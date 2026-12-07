import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rules, defaultAi } from '../src/ai/rules.ts';

const base = { hour: 14, motion: 0.05, person: true, pets: [] as { x: number; y: number }[] };
function run(r: Rules, frames: any[]) { return frames.flatMap((f) => r.scene({ ...base, ...f })); }

test('a sudden drop followed by lying for 3 seconds is a fall; sitting down slowly is not', () => {
  const r = new Rules(defaultAi, 0);
  const frames = [];
  for (let t = 0; t < 2000; t += 250) frames.push({ t, pose: { hipY: 0.45, angle: 5 } });
  frames.push({ t: 2250, pose: { hipY: 0.6, angle: 40 } }, { t: 2500, pose: { hipY: 0.8, angle: 75 } });
  for (let t = 2750; t <= 6000; t += 250) frames.push({ t, pose: { hipY: 0.82, angle: 80 }, motion: 0.001 });
  const hits = run(r, frames);
  assert.equal(hits.length, 1); assert.equal(hits[0].kind, 'fall'); assert.ok(hits[0].confidence > 0.7, String(hits[0].confidence));
  const slow = new Rules(defaultAi, 0);
  const sit = [];
  for (let i = 0; i <= 40; i++) sit.push({ t: i * 250, pose: { hipY: 0.45 + i * 0.006, angle: Math.min(80, i * 3) } });
  assert.equal(run(slow, sit).filter((h) => h.kind === 'fall').length, 0);
});

test('no motion for the configured minutes raises an inactivity alert, but not at night', () => {
  const ai = { ...defaultAi, inactivityMin: 2 };
  const r = new Rules(ai, 0);
  const hits = run(r, Array.from({ length: 30 }, (_, i) => ({ t: i * 5000, motion: 0, person: false })));
  assert.deepEqual(hits.map((h) => h.kind), ['no-motion']);
  const n = new Rules(ai, 0);
  assert.equal(run(n, Array.from({ length: 30 }, (_, i) => ({ t: i * 5000, motion: 0, person: false, hour: 2 }))).length, 0);
});

test('a person moving around at night for a minute is flagged as night activity', () => {
  const r = new Rules(defaultAi, 0);
  const hits = run(r, Array.from({ length: 300 }, (_, i) => ({ t: i * 250, hour: 3 })));
  assert.deepEqual(hits.map((h) => h.kind), ['night']);
});

test('a pet pacing for three minutes is restless; a sleeping pet is not', () => {
  const r = new Rules(defaultAi, 0);
  const pace = Array.from({ length: 721 }, (_, i) => ({ t: i * 250, person: false, pets: [{ x: 0.2 + 0.6 * Math.abs(Math.sin(i / 10)), y: 0.7 }] }));
  assert.deepEqual(run(r, pace).map((h) => h.kind), ['pet-restless']);
  const calm = new Rules(defaultAi, 0);
  assert.equal(run(calm, pace.map((f) => ({ ...f, pets: [{ x: 0.5, y: 0.7 }] }))).length, 0);
});

test('screams twice in five seconds, glass breaking and sustained barking are sound alerts', () => {
  const r = new Rules(defaultAi, 0);
  assert.equal(r.sound({ t: 0, categories: [{ name: 'Screaming', score: 0.6 }] }).length, 0);
  assert.deepEqual(r.sound({ t: 1000, categories: [{ name: 'Screaming', score: 0.5 }] }).map((h) => h.kind), ['distress-sound']);
  assert.deepEqual(r.sound({ t: 2000, categories: [{ name: 'Glass', score: 0.7 }] }).map((h) => h.kind), ['impact-sound']);
  const d = new Rules(defaultAi, 0); let kinds: string[] = [];
  for (let i = 0; i < 20; i++) kinds = kinds.concat(d.sound({ t: i * 1000, categories: [{ name: i % 3 ? 'Bark' : 'Silence', score: 0.8 }] }).map((h) => h.kind));
  assert.deepEqual(kinds, ['pet-barking']);
  const off = new Rules({ ...defaultAi, sound: false }, 0);
  assert.equal(off.sound({ t: 0, categories: [{ name: 'Screaming', score: 0.9 }] }).length + off.sound({ t: 500, categories: [{ name: 'Screaming', score: 0.9 }] }).length, 0);
});

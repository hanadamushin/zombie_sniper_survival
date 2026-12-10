// B3: 茨城 — 水戸の大納豆: a heap of glossy brown beans strung with pale threads, half inside a split
// straw bundle (藁苞) tied with three straw ropes and gathered into a tied tail at the back. The front
// of the bundle is closed by a hanging straw flap; lifted (pose 1 — data/bosses/natto.ts NATTO_FLAP)
// it bares the mother bean glowing amber in a dark hollow (the weak point). Threads hang from it to
// the ground; when it casts, a long thread shoots out of the hollow. Bones: body (the heap), flap,
// top (the bulge of beans), the two lobes that spill out at the sides, the thread.

import { NATTO_FLAP } from '../../../data/bosses/natto.ts';
import { aim, bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const STRAW = [0xb59a5c, 0xa48a4e, 0xc4aa6c] as const;
const ROPE = 0x7a6438;
const BEAN = [0x6e4a24, 0x7e5628, 0x5c3c1c] as const;
const MASS = 0x4a3018;
const HOLLOW = 0x21150a;
const THREAD = 0xd6ccae;
const CORE = 0xffb84a;

/** A fixed scatter (no Math.random: the shape is the same every time it is built). */
const hash = (i: number): number => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.0, 0]);
  r.bone('flap', 'body', NATTO_FLAP.pivot);
  r.bone('top', 'body', [0, 3.6, 0.4]);
  r.bone('lobeL', 'body', [-1.8, 1.4, 0.4]);
  r.bone('lobeR', 'body', [1.8, 1.4, 0.4]);
  r.bone('thread', 'body', [0, 1.9, -3.6], [0, 0, -1]);
  // The mass of beans inside the bundle.
  r.ball('body', [0, 2.1, 0], [2.05, 1.95, 3.3], MASS, { seg: 12 });
  // The straw: strands round the bundle, open along the top where the beans bulge out.
  let k = 0;
  for (const side of [-1, 1]) {
    for (let deg = 38; deg <= 180; deg += 11) {
      const a = (side * deg * Math.PI) / 180;
      const len = 6.4 + hash(k) * 0.5;
      r.box('body', [Math.sin(a) * 2.22, 2.1 + Math.cos(a) * 2.22, -0.15 + (hash(k + 7) - 0.5) * 0.3], [0.36, 0.14, len], STRAW[k++ % 3]!, { rz: -a });
    }
  }
  // Three ropes round the bundle.
  for (const z of [-2.3, 0.2, 2.5]) r.limb('body', [0, 2.1, z - 0.13], [0, 2.1, z + 0.13], 2.34, 2.34, ROPE, { seg: 14 });
  // The tied tail at the back: the straw gathered and bound.
  r.limb('body', [0, 2.1, 3.1], [0, 2.3, 4.6], 1.9, 0.45, STRAW[1], { seg: 10 });
  r.limb('body', [0, 2.3, 4.4], [0, 2.3, 4.75], 0.55, 0.55, ROPE, { seg: 8 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    r.cone('body', [Math.cos(a) * 0.25, 2.3 + Math.sin(a) * 0.25, 4.7], [Math.cos(a) * 0.9, 2.3 + Math.sin(a) * 0.9 - 0.2, 6.0], 0.16, STRAW[i % 3]!, { seg: 4 });
  }
  // The front: a dark hollow, the mother bean glowing in it, small beans round it.
  r.ball('body', [0, 2.0, -3.15], [1.5, 1.4, 0.55], HOLLOW, { seg: 10 });
  r.ball('body', [0, 1.9, -3.45], [0.7, 0.7, 0.55], CORE, { glow: true, seg: 12 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    r.ball('body', [Math.cos(a) * 1.0, 1.95 + Math.sin(a) * 0.95, -3.35], [0.3, 0.22, 0.22], BEAN[i % 3]!, { seg: 6, rz: a });
  }
  // The flap of straw hanging over the front, with a rope across it.
  for (let i = -4; i <= 4; i++) r.box('flap', [i * 0.38, 2.05, -3.98 - Math.abs(i) * 0.03], [0.4, 2.9, 0.16], STRAW[(i + 9) % 3]!, { rz: i * 0.015 });
  r.box('flap', [0, 2.6, -4.1], [3.5, 0.22, 0.12], ROPE);
  r.box('flap', [0, 0.75, -4.06], [3.3, 0.14, 0.1], ROPE);
  // Beans bulging out of the split along the top, strung together by threads.
  const tops: [number, number, number][] = [];
  for (let i = 0; i < 46; i++) {
    const u = hash(i * 3 + 1) * 2 - 1;
    const v = hash(i * 3 + 2) * 2 - 1;
    const x = u * 1.35;
    const z = v * 2.9;
    const y = 3.55 + Math.sqrt(Math.max(0, 1 - u * u * 0.8 - v * v * 0.6)) * 0.95 + hash(i * 3 + 3) * 0.15;
    tops.push([x, y, z]);
    r.ball('top', [x, y, z], [0.44, 0.31, 0.33], BEAN[i % 3]!, { seg: 6, ry: hash(i) * 3, rz: hash(i + 50) - 0.5 });
  }
  for (let i = 0; i < 22; i++) {
    const a = tops[i]!;
    const b = tops[(i * 7 + 5) % tops.length]!;
    r.limb('top', a, [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 0.5, (a[2] + b[2]) / 2], 0.035, 0.03, THREAD, { seg: 3 });
  }
  // Threads hanging from the bundle to the ground.
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -2.8 + (i / 11) * 5.8;
    r.limb('body', [side * 2.1, 2.6 + hash(i + 20) * 0.6, z], [side * (2.4 + hash(i + 30) * 0.8), 0.05, z + (hash(i + 40) - 0.5)], 0.03, 0.025, THREAD, { seg: 3 });
  }
  // The lobes of beans spilling from the sides along the ground.
  for (const [bone, sx] of [['lobeL', -1], ['lobeR', 1]] as const) {
    r.ball(bone, [sx * 2.2, 0.55, 0.4], [0.9, 0.55, 2.0], MASS, { seg: 8 });
    for (let i = 0; i < 9; i++) {
      const z = -1.2 + (i / 8) * 3.2;
      r.ball(bone, [sx * (2.15 + hash(i + sx * 9) * 0.6), 0.75 + hash(i + 70) * 0.35, z], [0.42, 0.3, 0.32], BEAN[(i + 1) % 3]!, { seg: 6, ry: hash(i + 80) * 3 });
    }
  }
  // The thread it casts: one long strand, folded away into the hollow at rest.
  r.limb('thread', [0, 1.9, -3.6], [0, 1.9, -4.6], 0.09, 0.06, THREAD, { seg: 4 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.2);
  const g = Math.min(1.4, gaitAmount(b, 1.6));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // It crawls: the heap heaves as it goes, and breathes standing still.
  let squash = Math.sin(ph * 2) * 0.06 * g + Math.sin(p.time * 1.3) * 0.02;
  let lobe = Math.sin(ph * 2 + 1) * 0.15 * g;
  let rear = Math.sin(ph) * 0.03 * g;
  let swell = 1;
  let reach = 0.001;
  if (p.anim === 'smother') {
    // Up, then flopped over everything round it.
    if (p.phase === 'windup') {
      squash = -0.2 * p.k;
      rear = 0.12 * p.k;
    } else if (p.phase === 'active' || p.phase === 'recover') {
      const d = p.phase === 'active' ? 1 : 1 - p.k;
      squash = 0.3 * d;
      lobe = 0.7 * d;
      rear = -0.05 * d;
    }
  } else if (p.anim === 'spatter') {
    // The bulge of beans swells, then bursts.
    swell = p.phase === 'windup' ? 1 + 0.25 * p.k : p.phase === 'active' ? 1.25 - 0.3 * p.k : 1;
  } else if (p.anim === 'thread') {
    rear = 0.08 * k;
    if (p.phase === 'active') reach = 40 * bump(Math.min(1, p.k * 1.5));
  }
  const body = rig.bones.body!;
  body.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.3);
  turn(rig, 'body', rear);
  turn(rig, 'flap', NATTO_FLAP.angle * b.pose + Math.sin(p.time * 2.1) * 0.03 * (1 - b.pose));
  rig.bones.top!.scale.setScalar(swell);
  turn(rig, 'lobeL', 0, 0, -lobe);
  turn(rig, 'lobeR', 0, 0, lobe);
  aim(rig, 'thread', [0, -0.04, -1], reach);
}

export const NATTO_SHAPE: BossShape = { build, pose, glow: CORE, shot: 0x6e4a24 };

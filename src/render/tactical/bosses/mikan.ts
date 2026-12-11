// B6: 愛媛 — 伊予の大蜜柑樹: a mikan tree ten metres tall walking on four great roots: a gnarled grey
// trunk, a dense round crown of dark glossy leaves in two halves and a top, hung with orange fruit.
// In pose 1 (data/bosses/mikan.ts MIKAN_OPEN_L / _R) the two halves of the crown swing apart and the
// first fruit inside, golden and the size of a man, glows (the weak point). Bones: trunk, the two
// halves and the top of the crown, the first fruit, four roots.

import { MIKAN_OPEN_L, MIKAN_OPEN_R } from '../../../data/bosses/mikan.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const BARK = 0x6a5e4e;
const BARK2 = 0x52483c;
const LEAF = 0x2a4a22;
const LEAF2 = 0x35582a;
const FRUIT = 0xf08a1a;
const FRUIT2 = 0xe0761a;
const GOLD = 0xffb030;

/** Fruit on a crown ball of centre c and radii rr (directions on its surface). */
function fruit(r: RigBuilder, bone: string, c: readonly [number, number, number], rr: number, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + seed;
    const y = Math.sin(i * 2.3 + seed) * 0.6;
    const k = Math.sqrt(1 - y * y);
    r.ball(bone, [c[0] + Math.cos(a) * k * rr, c[1] + y * rr, c[2] + Math.sin(a) * k * rr], [0.3, 0.28, 0.3], i % 3 ? FRUIT : FRUIT2, { seg: 5 });
  }
}

function build(r: RigBuilder): void {
  r.bone('trunk', null, [0, 0.8, 0]);
  r.bone('crownL', 'trunk', MIKAN_OPEN_L.pivot);
  r.bone('crownR', 'trunk', MIKAN_OPEN_R.pivot);
  r.bone('top', 'trunk', [0, 6.0, 0.3]);
  r.bone('heart', 'trunk', [0, 6.6, -0.6]);
  for (const [n, x, z] of [['rootFL', -0.7, -0.7], ['rootFR', 0.7, -0.7], ['rootBL', -0.7, 0.7], ['rootBR', 0.7, 0.7]] as const) r.bone(n, null, [x, 1.2, z]);
  // The trunk, twisted, and its main branches.
  r.limb('trunk', [0, 0.7, 0], [0, 3.2, 0.1], 0.95, 0.75, BARK, { seg: 8 });
  r.limb('trunk', [0, 3.2, 0.1], [0, 5.6, -0.1], 0.75, 0.55, BARK2, { seg: 8 });
  r.ball('trunk', [0.4, 2.4, -0.6], [0.35, 0.5, 0.3], BARK2, { seg: 5 });
  // The first fruit, deep in the crown (the weak point).
  r.ball('heart', [0, 6.6, -0.6], [0.72, 0.7, 0.72], GOLD, { glow: true, seg: 10 });
  r.cone('heart', [0, 7.25, -0.6], [0, 7.6, -0.6], 0.12, LEAF2, { seg: 4 });
  // The two halves of the crown, the top; fruit all over.
  for (const [bone, sx] of [['crownL', -1], ['crownR', 1]] as const) {
    r.limb(bone, [sx * 0.3, 5.2, 0], [sx * 1.5, 6.9, -0.2], 0.35, 0.22, BARK2, { seg: 5 });
    r.ball(bone, [sx * 1.6, 7.2, -0.3], [2.25, 2.1, 2.2], LEAF, { seg: 10 });
    r.ball(bone, [sx * 2.4, 6.4, 0.6], [1.3, 1.2, 1.3], LEAF2, { seg: 7 });
    r.ball(bone, [sx * 1.1, 6.2, -1.6], [1.1, 1.0, 0.9], LEAF2, { seg: 7 });
    fruit(r, bone, [sx * 1.6, 7.2, -0.3], 2.2, 9, sx);
  }
  r.limb('top', [0, 5.6, 0], [0, 8.0, 0.3], 0.3, 0.2, BARK2, { seg: 5 });
  r.ball('top', [0, 9.0, 0.3], [1.95, 1.6, 1.95], LEAF2, { seg: 10 });
  fruit(r, 'top', [0, 9.0, 0.3], 1.85, 7, 0.4);
  // Roots for legs, splayed, their tips dug in.
  for (const [n, sx, sz] of [['rootFL', -1, -1], ['rootFR', 1, -1], ['rootBL', -1, 1], ['rootBR', 1, 1]] as const) {
    r.limb(n, [sx * 0.5, 1.4, sz * 0.5], [sx * 1.7, 0.9, sz * 1.7], 0.55, 0.4, BARK, { seg: 6 });
    r.limb(n, [sx * 1.7, 0.9, sz * 1.7], [sx * 2.6, 0.25, sz * 2.6], 0.4, 0.25, BARK2, { seg: 6 });
    r.cone(n, [sx * 2.6, 0.25, sz * 2.6], [sx * 3.1, 0.05, sz * 3.2], 0.22, BARK2, { seg: 4 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.heart!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 3);
  const g = Math.min(1.5, gaitAmount(b, 1.5));
  const open = b.pose;
  let lean = Math.sin(p.time * 0.5) * 0.02;
  let shake = 0;
  let dig = 0;
  let swipe = 0;
  if (p.anim === 'volley' && p.phase === 'active') lean = -0.12 * bump(p.k);
  else if (p.anim === 'roots') dig = p.phase === 'windup' ? 0.5 * p.k : p.phase === 'active' ? 0.5 * (1 - p.k) : 0;
  else if (p.anim === 'branch') swipe = p.phase === 'windup' ? 0.8 * p.k : p.phase === 'active' ? 0.8 - 1.8 * p.k : p.phase === 'recover' ? -1.0 * (1 - p.k) : 0;
  else if (p.anim === 'shake' && p.phase === 'active') shake = Math.sin(p.k * Math.PI * 10) * 0.25;
  shift(rig, 'trunk', 0, Math.abs(Math.sin(ph)) * 0.15 * g - dig * 0.5, 0);
  turn(rig, 'trunk', lean, swipe * 0.3 + Math.sin(ph) * 0.05 * g, shake * 0.3);
  turn(rig, 'crownL', 0, swipe * 0.5, MIKAN_OPEN_L.roll! * open + shake);
  turn(rig, 'crownR', 0, swipe * 0.5, MIKAN_OPEN_R.roll! * open - shake);
  turn(rig, 'top', shake * 0.5);
  const step = Math.sin(ph) * 0.35 * g;
  turn(rig, 'rootFL', step - dig, 0, 0);
  turn(rig, 'rootBR', step - dig, 0, 0);
  turn(rig, 'rootFR', -step - dig, 0, 0);
  turn(rig, 'rootBL', -step - dig, 0, 0);
}

export const MIKAN_SHAPE: BossShape = { build, pose, glow: GOLD, shot: FRUIT };

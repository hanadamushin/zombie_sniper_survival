// B3: 千葉 — 落花生の殻鎧: a giant whose every plate is a peanut pod — two lobes and a pinched waist,
// netted with ridges, the tan of a roasted shell — the chest a great pod, the belly another, the
// arms and legs pods jointed end to end, the fists and the head pods too (slits for eyes). Over the
// chest two halves of shell close over the kernel; at half its health they split and swing open
// (the data's `inPhase`: the shell part goes, the kernel part comes) and the kernel shows, its skin
// a dull red glow (the weak point). Bones: torso, head, the two halves of the chest shell, arms
// (aimed), legs.

import type { BossBody } from '../../../core/types.ts';
import { RAKKASEI_HAND_L, RAKKASEI_HAND_R, RAKKASEI_SH_L, RAKKASEI_SH_R } from '../../../data/bosses/rakkasei.ts';
import { aim, bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder, type V3 } from './rig.ts';
import type { BossShape } from './index.ts';

const SHELL = 0xc6a472;
const SHELL2 = 0xb08e5c;
const RIDGE = 0x8e6e44;
const INNER = 0xe0d0ae;
const DARK = 0x2a2018;
const KERNEL = 0xc0563c;

const hash = (i: number): number => {
  const s = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return s - Math.floor(s);
};
const lerp = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const dirOf = (a: V3, b: V3): V3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];

let seed = 0;
/** Pits of the net on a lobe (a sphere at c, radius r): small dark dents over its surface. */
function net(r: RigBuilder, bone: string, c: V3, rad: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const u = hash(seed++) * 2 - 1;
    const a = hash(seed++) * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    r.ball(bone, [c[0] + s * Math.cos(a) * rad, c[1] + u * rad, c[2] + s * Math.sin(a) * rad], [0.11, 0.11, 0.11], RIDGE, { seg: 4 });
  }
}

/** A pod from a to b: two lobes and a pinched waist, netted. */
function pod(r: RigBuilder, bone: string, a: V3, b: V3, rad: number, colour = SHELL): void {
  const l0 = lerp(a, b, 0.27);
  const l1 = lerp(a, b, 0.73);
  r.ball(bone, l0, [rad, rad, rad], colour, { seg: 10 });
  r.ball(bone, l1, [rad * 0.94, rad * 0.94, rad * 0.94], colour, { seg: 10 });
  r.limb(bone, l0, l1, rad * 0.78, rad * 0.74, SHELL2, { seg: 8 });
  net(r, bone, l0, rad, 5);
  net(r, bone, l1, rad * 0.94, 5);
}

function build(r: RigBuilder): void {
  seed = 0;
  r.bone('torso', null, [0, 3.8, 0]);
  r.bone('head', 'torso', [0, 7.0, -0.05]);
  r.bone('shellL', 'torso', [-1.25, 5.5, -1.05]);
  r.bone('shellR', 'torso', [1.25, 5.5, -1.05]);
  r.bone('armL', 'torso', RAKKASEI_SH_L, dirOf(RAKKASEI_SH_L, RAKKASEI_HAND_L));
  r.bone('armR', 'torso', RAKKASEI_SH_R, dirOf(RAKKASEI_SH_R, RAKKASEI_HAND_R));
  r.bone('legL', null, [-0.9, 3.8, 0]);
  r.bone('legR', null, [0.9, 3.8, 0]);
  // The torso: a great pod for the chest, another for the belly, pinched between.
  r.ball('torso', [0, 5.6, 0.05], [1.7, 1.35, 1.35], SHELL, { seg: 14 });
  r.ball('torso', [0, 3.85, 0.05], [1.45, 1.15, 1.25], SHELL, { seg: 12 });
  r.limb('torso', [0, 4.4, 0.05], [0, 5.0, 0.05], 1.15, 1.25, SHELL2, { seg: 10 });
  net(r, 'torso', [0, 5.6, 0.25], 1.35, 12);
  net(r, 'torso', [0, 3.85, 0.15], 1.18, 8);
  // The kernel inside, behind the shell over the chest.
  r.ball('torso', [0, 5.5, -1.0], [0.85, 1.05, 0.55], KERNEL, { glow: true, seg: 12 });
  r.box('torso', [0, 5.5, -1.5], [0.05, 1.7, 0.05], DARK);
  // The two halves of the chest shell (they split and swing open at half health).
  for (const [bone, sx] of [['shellL', -1], ['shellR', 1]] as const) {
    r.ball(bone, [sx * 0.6, 5.5, -1.2], [0.72, 1.25, 0.45], SHELL, { seg: 10 });
    r.ball(bone, [sx * 0.58, 5.5, -1.08], [0.62, 1.12, 0.35], INNER, { seg: 8 });
    for (const dy of [-0.6, 0, 0.6]) r.box(bone, [sx * 0.65, 5.5 + dy, -1.6], [0.9, 0.07, 0.06], RIDGE);
    r.box(bone, [sx * 0.7, 5.5, -1.62], [0.07, 1.8, 0.06], RIDGE);
  }
  // Shoulders: a pod laid across each.
  for (const sx of [-1, 1]) r.ball('torso', [sx * 1.85, 6.55, 0], [0.95, 0.7, 0.85], SHELL2, { seg: 10 });
  r.limb('torso', [0, 6.7, 0], [0, 7.1, 0], 0.42, 0.38, INNER, { seg: 8 });
  // The head: a small pod standing upright, two slits.
  pod(r, 'head', [0, 7.0, -0.05], [0, 8.5, -0.05], 0.62);
  for (const sx of [-1, 1]) r.box('head', [sx * 0.22, 7.45, -0.64], [0.32, 0.07, 0.06], DARK);
  // Arms: two pods jointed, a pod for a fist.
  for (const [bone, sh, hand] of [['armL', RAKKASEI_SH_L, RAKKASEI_HAND_L], ['armR', RAKKASEI_SH_R, RAKKASEI_HAND_R]] as const) {
    const elbow = lerp(sh, hand, 0.5);
    pod(r, bone, sh, elbow, 0.55);
    pod(r, bone, elbow, hand, 0.5, SHELL2);
    r.ball(bone, hand, [0.6, 0.6, 0.6], SHELL, { seg: 10 });
    net(r, bone, hand, 0.6, 4);
  }
  // Legs: two pods each, a flat pod for a foot.
  for (const [bone, x] of [['legL', -0.9], ['legR', 0.9]] as const) {
    pod(r, bone, [x, 3.6, 0], [x, 2.0, 0], 0.7);
    pod(r, bone, [x, 2.0, 0], [x, 0.4, 0], 0.62, SHELL2);
    r.ball(bone, [x, 0.25, -0.3], [0.6, 0.3, 0.95], SHELL, { seg: 10 });
  }
}

/** When each body was first seen in its second phase (the shell swings open over 0.6 s from then). */
const opened = new WeakMap<BossBody, number>();

/** The rest direction of an arm swung `a` radians forward (about x) and `out` outwards. */
function swing(rest: V3, a: number, out: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [rest[0] + out, rest[1] * c - rest[2] * s, rest[1] * s + rest[2] * c];
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4.2);
  const g = Math.min(1.4, gaitAmount(b, 2));
  const step = Math.sin(ph) * 0.4 * g;
  const restL = dirOf(RAKKASEI_SH_L, RAKKASEI_HAND_L);
  const restR = dirOf(RAKKASEI_SH_R, RAKKASEI_HAND_R);
  let armL = swing(restL, -step * 0.6, 0);
  let armR = swing(restR, step * 0.6, 0);
  let lean = Math.sin(ph * 2) * 0.02 * g;
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  if (p.anim === 'flail') {
    // Both arms drawn back and up, then flung across the front.
    const a = p.phase === 'windup' ? -1.4 * p.k : p.phase === 'active' ? -1.4 + 3.0 * p.k : p.phase === 'recover' ? 1.6 * (1 - p.k) : 0;
    armL = swing(restL, a, 0.6 * Math.max(0, -a));
    armR = swing(restR, a * 0.8, -0.6 * Math.max(0, -a));
  } else if (p.anim === 'pods') {
    // The right arm up and back with a pod, then over.
    armR = p.phase === 'active' ? lerp([0.3, 1, 0.6], [0.2, 0.2, -1], bump(p.k)) : lerp(restR, [0.3, 1, 0.6], k);
  } else if (p.anim === 'shoulder') {
    lean = -0.35 * k;
    armL = swing(restL, -0.6 * k, 0);
    armR = swing(restR, -0.6 * k, 0);
  } else if (p.anim === 'kernels') {
    lean = 0.18 * k * (p.phase === 'active' ? 1 + Math.sin(p.time * 20) * 0.2 : 1);
    armL = swing(restL, 0, -1.2 * k);
    armR = swing(restR, 0, 1.2 * k);
  }
  // The shell over the chest: closed in the first phase, split and hanging open in the second.
  let open = 0;
  if (b.phase >= 1) {
    let t0 = opened.get(b);
    if (t0 === undefined) opened.set(b, (t0 = p.time));
    open = Math.min(1, (p.time - t0) / 0.6);
  } else opened.delete(b);
  turn(rig, 'shellL', 0.35 * open, 1.9 * open, -0.3 * open);
  turn(rig, 'shellR', 0.35 * open, -1.9 * open, 0.3 * open);
  turn(rig, 'torso', lean, 0, Math.sin(ph) * 0.03 * g);
  turn(rig, 'head', Math.sin(p.time * 0.6) * 0.04, Math.sin(p.time * 0.4) * 0.12);
  turn(rig, 'legL', step);
  turn(rig, 'legR', -step);
  aim(rig, 'armL', armL);
  aim(rig, 'armR', armR);
}

export const RAKKASEI_SHAPE: BossShape = { build, pose, glow: KERNEL, shot: 0xc6a472 };

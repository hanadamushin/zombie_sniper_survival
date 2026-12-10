// B3: 東京 — 新宿の群体巨人: a giant thirteen metres tall made of the crowd that filled the crossings on
// the last day — a core of fused grey flesh under dozens of bodies in office suits, coats, shirts,
// clinging, sprawled, jutting out at every angle, the head a knot of heads. Three knots glow through
// the bodies where the crowd is fused hardest — the middle of the chest and both shoulders (the weak
// points). No face of anyone in particular: small figures, no features. Bones: torso, head, arms
// (aimed), legs.

import { GUNSHU_HAND_L, GUNSHU_HAND_R, GUNSHU_SH_L, GUNSHU_SH_R } from '../../../data/bosses/gunshu.ts';
import { aim, bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder, type V3 } from './rig.ts';
import type { BossShape } from './index.ts';

const MASS = 0x3c3532;
const MASS2 = 0x2e2826;
const CLOTHES = [0x24262c, 0x55565a, 0x7a6a52, 0x283244, 0xa8a49a, 0x3e3a36, 0x5a4e44] as const;
const SKIN = [0x8e8070, 0x7a6c5c, 0x9a8c7a] as const;
const HAIR = 0x1a1816;
const BLOOD = 0x3e1a16;
const KNOT = 0xd0583a;

const KNOTS: readonly V3[] = [[0, 8.4, -2.0], [-1.9, 10.1, -1.05], [1.9, 10.1, -1.05]];

const hash = (i: number): number => {
  const s = Math.sin(i * 12.9898 + 21.17) * 43758.5453;
  return s - Math.floor(s);
};
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const dirOf = (a: V3, b: V3): V3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];

let n = 0;
/**
 * One of the crowd: lying on the surface at `at` (outward normal `out`), head towards `up` (made
 * tangent here), limbs thrown about. Torso, head, two arms, two legs.
 */
function person(r: RigBuilder, bone: string, at: V3, out: V3, upHint: V3, s: number): void {
  const i = n++;
  const o = norm(out);
  const side = norm(cross(upHint, o));
  const up = norm(cross(o, side));
  const c = add(at, o, 0.18 * s);
  const hip = add(c, up, -0.4 * s);
  const neck = add(c, up, 0.38 * s);
  const cloth = CLOTHES[i % CLOTHES.length]!;
  const skin = SKIN[i % SKIN.length]!;
  r.limb(bone, hip, neck, 0.22 * s, 0.25 * s, cloth, { seg: 5 });
  const head = add(add(neck, up, 0.2 * s), o, 0.05 * s);
  r.ball(bone, head, [0.16 * s, 0.17 * s, 0.16 * s], hash(i * 5) < 0.6 ? HAIR : skin, { seg: 5 });
  // Arms: out, up, clutching at the mass; legs: trailing, bent.
  for (const sd of [-1, 1]) {
    const sh = add(neck, side, sd * 0.24 * s);
    const ang = (hash(i * 5 + sd + 2) - 0.3) * 2.4;
    const handDir = norm(add(add([side[0] * sd, side[1] * sd, side[2] * sd], up, Math.sin(ang) * 1.4), o, (hash(i * 7 + sd) - 0.3) * 1.2));
    r.limb(bone, sh, add(sh, handDir, 0.62 * s), 0.07 * s, 0.06 * s, hash(i * 3 + sd) < 0.5 ? cloth : skin, { seg: 4 });
    const hp = add(hip, side, sd * 0.13 * s);
    const legDir = norm(add(add(up, side, sd * (hash(i * 11 + sd) - 0.2)), o, hash(i * 13 + sd) * 0.8 - 0.2));
    r.limb(bone, hp, add(hp, legDir, -0.8 * s), 0.1 * s, 0.07 * s, CLOTHES[(i + 3) % CLOTHES.length]!, { seg: 4 });
  }
}

const nearKnot = (p: V3, d: number): boolean => KNOTS.some((k) => Math.hypot(p[0] - k[0], p[1] - k[1], p[2] - k[2]) < d);

function build(r: RigBuilder): void {
  n = 0;
  r.bone('torso', null, [0, 6.8, 0]);
  r.bone('head', 'torso', [0, 10.9, -0.1]);
  r.bone('armL', 'torso', GUNSHU_SH_L, dirOf(GUNSHU_SH_L, GUNSHU_HAND_L));
  r.bone('armR', 'torso', GUNSHU_SH_R, dirOf(GUNSHU_SH_R, GUNSHU_HAND_R));
  r.bone('legL', null, [-1.2, 6.6, 0]);
  r.bone('legR', null, [1.2, 6.6, 0]);
  // The fused mass under the bodies.
  r.limb('torso', [0, 6.3, 0], [0, 10.3, 0], 2.0, 2.3, MASS, { seg: 10 });
  r.ball('torso', [0, 10.2, 0], [2.6, 1.0, 1.8], MASS2, { seg: 10 });
  r.ball('torso', [0, 6.4, 0.1], [1.9, 1.0, 1.6], MASS2, { seg: 10 });
  // The three knots, glowing through, the flesh dark round them.
  KNOTS.forEach((k, i) => {
    const rad = i === 0 ? 0.62 : 0.5;
    r.ball('torso', add(k, [0, 0, 0.2]), [rad * 1.5, rad * 1.5, rad * 0.8], BLOOD, { seg: 8 });
    r.ball('torso', k, [rad, rad, rad * 0.7], KNOT, { glow: true, seg: 10 });
  });
  // The crowd over the torso: rings of bodies round it, heads every way.
  for (let ring = 0; ring < 4; ring++) {
    const y = 6.7 + ring * 1.08;
    const count = 7;
    for (let j = 0; j < count; j++) {
      const a = ((j + (ring % 2) * 0.5) / count) * Math.PI * 2 + hash(ring * 10 + j) * 0.4;
      const out: V3 = [Math.sin(a), 0, -Math.cos(a)];
      const at: V3 = [out[0] * 2.15, y + hash(ring * 20 + j) * 0.3, out[2] * 2.15];
      if (nearKnot(at, 1.25)) continue;
      const tilt = (hash(ring * 30 + j) - 0.5) * 3;
      person(r, 'torso', at, out, [Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)], 1.1);
    }
  }
  // The head: a knot of heads on a short neck of bodies.
  r.ball('head', [0, 11.7, -0.2], [1.05, 1.0, 1.0], MASS, { seg: 10 });
  for (let i = 0; i < 9; i++) {
    const u = hash(i + 300) * 1.6 - 0.6;
    const a = hash(i + 310) * Math.PI * 2;
    const s = Math.sqrt(1 - Math.min(1, u * u));
    r.ball('head', [Math.cos(a) * s * 1.0, 11.7 + u * 0.95, -0.2 + Math.sin(a) * s * 0.95], [0.34, 0.36, 0.34], i % 3 ? SKIN[i % 3]! : HAIR, { seg: 6 });
  }
  person(r, 'head', [0.3, 12.5, -0.6], [0.2, 1, -0.4], [1, 0, 0], 1.1);
  // Arms: a rope of bodies on a core of flesh, a clump for a hand.
  for (const [bone, sh, hand] of [['armL', GUNSHU_SH_L, GUNSHU_HAND_L], ['armR', GUNSHU_SH_R, GUNSHU_HAND_R]] as const) {
    r.limb(bone, sh, hand, 0.85, 0.6, MASS, { seg: 8 });
    r.ball(bone, hand, [0.9, 0.9, 0.9], MASS2, { seg: 8 });
    const d = norm(dirOf(sh, hand));
    for (let j = 0; j < 4; j++) {
      const a = j * 1.9 + hand[0];
      const ax = norm(cross(d, [0, 0, 1]));
      const ay = cross(d, ax);
      const out = norm(add([ax[0] * Math.cos(a), ax[1] * Math.cos(a), ax[2] * Math.cos(a)], ay, Math.sin(a)));
      person(r, bone, add(lerp(sh, hand, 0.2 + j * 0.22), out, 0.7), out, d, 1.0);
    }
    for (let j = 0; j < 3; j++) person(r, bone, add(hand, [Math.cos(j * 2.1), -0.3, Math.sin(j * 2.1)], 0.8), [Math.cos(j * 2.1), -0.3, Math.sin(j * 2.1)], [0, -1, 0], 0.9);
  }
  // Legs: columns of bodies.
  for (const [bone, x] of [['legL', -1.2], ['legR', 1.2]] as const) {
    r.limb(bone, [x, 6.6, 0], [x, 0.4, 0], 1.05, 0.9, MASS, { seg: 8 });
    r.ball(bone, [x, 0.35, -0.3], [1.1, 0.45, 1.4], MASS2, { seg: 8 });
    for (let j = 0; j < 6; j++) {
      const a = j * 2.4 + x;
      const out: V3 = [Math.sin(a), 0, -Math.cos(a)];
      person(r, bone, [x + out[0] * 0.95, 1.2 + j * 0.9, out[2] * 0.95], out, [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5], 1.0);
    }
  }
}

/** The rest direction of an arm swung `a` radians forward (about x) and `out` outwards. */
function swing(rest: V3, a: number, out: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [rest[0] + out, rest[1] * c - rest[2] * s, rest[1] * s + rest[2] * c];
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.3, gaitAmount(b, 1.6));
  const step = Math.sin(ph) * 0.3 * g;
  const restL = dirOf(GUNSHU_SH_L, GUNSHU_HAND_L);
  const restR = dirOf(GUNSHU_SH_R, GUNSHU_HAND_R);
  let armL = swing(restL, -step * 0.8, 0);
  let armR = swing(restR, step * 0.8, 0);
  // A lurch: it rolls from side to side as it goes and never stands quite still.
  let lean = Math.sin(p.time * 0.7) * 0.03;
  let roll = Math.sin(ph) * 0.06 * g + Math.sin(p.time * 0.5) * 0.02;
  let shudder = 0;
  let fall = 0;
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  if (p.anim === 'shed') {
    // Arms spread, the mass shudders and bodies tear loose.
    shudder = k;
    armL = swing(restL, 0.2 * k, -1.4 * k);
    armR = swing(restR, 0.2 * k, 1.4 * k);
  } else if (p.anim === 'hurl') {
    armR = p.phase === 'active' ? lerp([0.4, 1, 0.5], [0.1, 0.1, -1], bump(p.k)) : lerp(restR, [0.4, 1, 0.5], k);
  } else if (p.anim === 'sweep') {
    const a = p.phase === 'windup' ? 1.3 * p.k : p.phase === 'active' ? 1.3 - 2.6 * p.k : p.phase === 'recover' ? -1.3 * (1 - p.k) : 0;
    armR = [Math.sin(a) * 1.2, -0.3, -Math.cos(a)];
  } else if (p.anim === 'collapse') {
    // Down on its face onto its prey, and slowly up again.
    fall = p.phase === 'windup' ? -0.15 * p.k : p.phase === 'active' ? p.k : p.phase === 'recover' ? Math.min(1, (1 - p.k) * 1.6) : 0;
    armL = swing(restL, -1.4 * Math.max(0, fall), 0);
    armR = swing(restR, -1.4 * Math.max(0, fall), 0);
  }
  // (a little back in the windup, then over.)
  lean += fall >= 0 ? -1.25 * fall : -fall;
  roll += Math.sin(p.time * 23) * 0.05 * shudder;
  turn(rig, 'torso', lean, 0, roll);
  turn(rig, 'head', Math.sin(p.time * 0.45) * 0.08 + Math.sin(p.time * 19) * 0.1 * shudder, Math.sin(p.time * 0.3) * 0.25);
  turn(rig, 'legL', step);
  turn(rig, 'legR', -step);
  aim(rig, 'armL', armL);
  aim(rig, 'armR', armR);
}

export const GUNSHU_SHAPE: BossShape = { build, pose, glow: KNOT, shot: 0x4a423c };

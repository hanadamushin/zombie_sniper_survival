// B5: 兵庫 — 神戸港の鉄骨巨人: a giant eleven metres tall put together out of the port — lattice legs
// of crane girders painted red and white, a girder frame for hips, a blue shipping container for a
// chest with a rusty one carried on its back, a crane cab for a head with its dark window, a girder
// left arm ending in a clamp, and for its right arm a crane boom with the hook hanging on its cable.
// Boom raised (pose 1 — data/bosses/tekkotsu.ts TEKKOTSU_BOOM) the slewing ring at its root glows
// red-hot (the weak point). Bones: body, boom, hook, ring, cargo, armL, two legs.

import { TEKKOTSU_BOOM } from '../../../data/bosses/tekkotsu.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder, type V3 } from './rig.ts';
import type { BossShape } from './index.ts';

const RED = 0x9a3422;
const WHITE = 0xc8c4b8;
const STEEL = 0x4a4a4c;
const BLUE = 0x2c4a6a;
const BLUE2 = 0x223a54;
const RUST = 0x7a4228;
const CAB = 0xc8b884;
const GLASS = 0x1a2026;
const HOT = 0xff8a2a;

/** A square lattice tower from a to b (`w` across): four posts and a zig-zag of braces on each face. */
function lattice(r: RigBuilder, bone: string, a: V3, b: V3, w: number, colour: number, n: number): void {
  const h = w / 2;
  const corners: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (const [cx, cz] of corners) r.limb(bone, [a[0] + cx, a[1], a[2] + cz], [b[0] + cx, b[1], b[2] + cz], 0.1, 0.1, colour, { seg: 4 });
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const p = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const [x0, y0, z0] = p(t0);
    const [x1, y1, z1] = p(t1);
    const s = i % 2 ? 1 : -1;
    r.limb(bone, [x0 - h * s, y0, z0 - h], [x1 + h * s, y1, z1 - h], 0.06, 0.06, i % 2 ? WHITE : colour, { seg: 3 });
    r.limb(bone, [x0 - h, y0, z0 + h * s], [x1 - h, y1, z1 - h * s], 0.06, 0.06, colour, { seg: 3 });
    r.limb(bone, [x0 + h, y0, z0 - h * s], [x1 + h, y1, z1 + h * s], 0.06, 0.06, colour, { seg: 3 });
  }
}

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 5.0, 0]);
  r.bone('boom', 'body', TEKKOTSU_BOOM.pivot);
  r.bone('hook', 'boom', [2.4, 4.4, -9.0]);
  r.bone('ring', 'body', [1.9, 8.6, -1.3]);
  r.bone('cargo', 'body', [0, 8.6, 1.8]);
  r.bone('armL', 'body', [-2.3, 8.4, 0]);
  r.bone('legL', null, [-1.2, 5.0, 0]);
  r.bone('legR', null, [1.2, 5.0, 0]);
  // Lattice legs on broad feet.
  for (const [bone, x] of [['legL', -1.2], ['legR', 1.2]] as const) {
    lattice(r, bone, [x, 0.4, 0], [x, 5.0, 0], 1.1, RED, 4);
    r.box(bone, [x, 0.2, -0.2], [1.6, 0.4, 2.2], STEEL);
  }
  // Hips: a girder frame; the container chest, ribbed; the rusty container on its back.
  r.box('body', [0, 5.7, 0], [3.2, 1.0, 1.4], RED);
  r.box('body', [0, 6.4, 0], [1.4, 1.2, 1.0], STEEL);
  r.box('body', [0, 6.3, 0], [3.0, 0.14, 1.5], WHITE);
  r.box('body', [0, 8.0, 0], [4.6, 2.6, 2.4], BLUE);
  for (let i = 0; i < 7; i++) r.box('body', [-1.95 + i * 0.65, 8.0, -1.22], [0.14, 2.4, 0.06], BLUE2);
  r.box('body', [0, 9.35, 0], [4.7, 0.12, 2.5], STEEL);
  r.box('cargo', [0, 8.4, 1.9], [3.8, 1.6, 1.4], RUST);
  for (let i = 0; i < 5; i++) r.box('cargo', [-1.5 + i * 0.75, 8.4, 2.62], [0.12, 1.5, 0.05], 0x5a2e1a);
  // The cab: window dark, a lamp on its roof.
  r.box('body', [0, 10.3, -0.3], [1.7, 1.4, 1.7], CAB);
  r.box('body', [0, 10.45, -1.16], [1.4, 0.7, 0.05], GLASS);
  r.box('body', [0.95, 10.4, -0.3], [0.05, 0.6, 1.2], GLASS);
  r.box('body', [-0.95, 10.4, -0.3], [0.05, 0.6, 1.2], GLASS);
  r.limb('body', [0.5, 11.0, 0.1], [0.5, 11.6, 0.1], 0.05, 0.05, STEEL, { seg: 3 });
  // The left arm: a girder ending in a clamp.
  lattice(r, 'armL', [-2.4, 8.4, 0], [-2.6, 4.9, -1.4], 0.7, RED, 3);
  r.box('armL', [-2.6, 4.5, -1.6], [0.9, 0.8, 0.5], STEEL);
  r.box('armL', [-2.6, 3.9, -1.4], [0.15, 0.8, 0.4], STEEL);
  r.box('armL', [-2.6, 3.9, -1.9], [0.15, 0.8, 0.4], STEEL);
  // The boom: housing at the shoulder, a lattice beam, the sheave at the tip.
  r.box('boom', [2.4, 8.6, 0], [1.2, 1.4, 1.6], RED);
  const tip: V3 = [2.4, 4.4, -9.0];
  const root: V3 = [2.1, 8.4, -0.9];
  for (const [ox, oy] of [[-0.35, 0.3], [0.35, 0.3], [-0.35, -0.3], [0.35, -0.3]] as const) r.limb('boom', [root[0] + ox, root[1] + oy, root[2]], [tip[0] + ox * 0.5, tip[1] + oy * 0.5, tip[2]], 0.08, 0.06, ox < 0 ? WHITE : RED, { seg: 3 });
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6;
    const t1 = (i + 1) / 6;
    const at = (t: number, ox: number, oy: number): [number, number, number] => [root[0] + (tip[0] - root[0]) * t + ox * (1 - t * 0.5), root[1] + (tip[1] - root[1]) * t + oy * (1 - t * 0.5), root[2] + (tip[2] - root[2]) * t];
    r.limb('boom', at(t0, -0.35, 0.3), at(t1, 0.35, 0.3), 0.05, 0.05, RED, { seg: 3 });
    r.limb('boom', at(t0, -0.35, -0.3), at(t1, 0.35, -0.3), 0.05, 0.05, RED, { seg: 3 });
  }
  r.limb('boom', [2.15, 4.4, -9.0], [2.65, 4.4, -9.0], 0.35, 0.35, STEEL, { seg: 8 });
  // The hook on its cable (kept hanging straight down as the boom turns).
  r.limb('hook', [2.4, 4.4, -9.0], [2.4, 1.6, -9.0], 0.04, 0.04, STEEL, { seg: 3 });
  r.box('hook', [2.4, 1.4, -9.0], [0.5, 0.5, 0.35], 0xb89a2a);
  r.cone('hook', [2.4, 1.1, -9.0], [2.4, 0.5, -9.3], 0.2, STEEL, { seg: 4 });
  // The slewing ring at the root of the boom (the weak point): red-hot.
  r.limb('ring', [1.9, 8.6, -1.2], [1.9, 8.6, -1.45], 0.62, 0.62, HOT, { glow: true, seg: 10 });
  r.limb('ring', [1.9, 8.6, -1.4], [1.9, 8.6, -1.5], 0.3, 0.3, 0x3a1a0a, { seg: 8 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.ring!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 4.5);
  const g = Math.min(1.4, gaitAmount(b, 1.6));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let boomYaw = 0;
  let boomDrop = 0;
  let cargoUp = 0;
  let cargoFwd = 0;
  let shake = 0;
  let lean = 0;
  let hookDrop = 1;
  if (p.anim === 'swing') {
    boomYaw = p.phase === 'windup' ? -0.9 * p.k : p.phase === 'active' ? -0.9 + 1.8 * p.k : p.phase === 'recover' ? 0.9 * (1 - p.k) : 0;
  } else if (p.anim === 'drop') {
    // The container comes off its back, up over its head, and down in front.
    cargoUp = p.phase === 'windup' ? 3.0 * p.k : p.phase === 'active' ? 3.0 - 9.0 * p.k : p.phase === 'recover' ? -6 * (1 - p.k) : 0;
    cargoFwd = p.phase === 'windup' ? -3 * p.k : p.phase === 'active' ? -3 - 9 * p.k : p.phase === 'recover' ? -12 * (1 - p.k) : 0;
    if (p.phase === 'active') boomDrop = -0.9 * p.k;
    else if (p.phase === 'recover') boomDrop = -0.9 * (1 - p.k);
  } else if (p.anim === 'rivets' && p.phase === 'active') {
    shake = Math.sin(p.time * 40) * 0.03;
  } else if (p.anim === 'hook') {
    hookDrop = 1 + 3 * bump(p.phase === 'active' ? p.k : 0);
    lean = 0.1 * k;
  }
  const boom = TEKKOTSU_BOOM.angle * b.pose + boomDrop;
  turn(rig, 'body', lean + shake, 0, Math.sin(ph) * 0.04 * g);
  shift(rig, 'body', 0, Math.abs(Math.sin(ph)) * 0.15 * g, 0);
  turn(rig, 'boom', boom, boomYaw);
  turn(rig, 'hook', -boom);
  rig.bones.hook!.scale.set(1, hookDrop, 1);
  shift(rig, 'cargo', 0, cargoUp, cargoFwd);
  turn(rig, 'armL', Math.sin(p.time * 0.7) * 0.03);
  const swing = Math.sin(ph) * 0.3 * g;
  turn(rig, 'legL', swing);
  turn(rig, 'legR', -swing);
}

export const TEKKOTSU_SHAPE: BossShape = { build, pose, glow: HOT, shot: 0xff9a3a };

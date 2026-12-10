// B2: 北海道 — 雪まつりの大雪像, a giant of packed snow carved in blocks, as the festival's sculptures are:
// a broad chest of slabs with carved seams, block shoulders, pillar legs on flat feet, a square head
// under a heavy brow with shadowed slits for eyes and a crown of icicles. Its heart is a core of
// blue ice (glowing, the weak point) behind two great mitts held crossed before the chest; it lifts
// both over its head to throw, and the core shows. Bones: torso, head, two arms (`axis` bones that
// aim — the same directions as data/bosses/setsuzo.ts), two legs.

import {
  SETSUZO_HAND_L, SETSUZO_HAND_R, SETSUZO_SH_L, SETSUZO_SH_R, SETSUZO_UP_L, SETSUZO_UP_R,
} from '../../../data/bosses/setsuzo.ts';
import { aim, bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder, type V3 } from './rig.ts';
import type { BossShape } from './index.ts';

const SNOW = 0xe4e9ec;
const SNOW2 = 0xd0d8de;
const SNOW3 = 0xbcc6ce;
const CARVE = 0x8f9ca7;
const SHADOW = 0x4f6676;
const ICE = 0x9fcbe2;
const CORE = 0xbff2ff;

const dirOf = (a: V3, b: V3): V3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
const REST_L = dirOf(SETSUZO_SH_L, SETSUZO_HAND_L);
const REST_R = dirOf(SETSUZO_SH_R, SETSUZO_HAND_R);

function build(r: RigBuilder): void {
  r.bone('torso', null, [0, 3.4, 0]);
  r.bone('head', 'torso', [0, 7.4, -0.1]);
  r.bone('armL', 'torso', SETSUZO_SH_L, REST_L);
  r.bone('armR', 'torso', SETSUZO_SH_R, REST_R);
  r.bone('legL', null, [-1.1, 3.4, 0]);
  r.bone('legR', null, [1.1, 3.4, 0]);
  // Chest and belly: blocks of packed snow, carved plates on the chest, seams between the blocks.
  r.box('torso', [0, 5.6, 0], [3.8, 3.2, 2.4], SNOW);
  r.box('torso', [0, 3.9, 0.05], [3.1, 1.5, 2.2], SNOW2);
  r.box('torso', [0, 4.62, 0], [3.5, 0.14, 2.5], CARVE);
  for (const sx of [-1, 1]) {
    r.box('torso', [sx * 1.15, 6.0, -1.22], [1.2, 1.7, 0.16], SNOW3, { rz: sx * 0.06 });
    r.box('torso', [sx * 1.9, 6.95, -0.1], [1.0, 0.9, 1.9], SNOW2);
    r.box('torso', [sx * 1.4, 4.0, -1.0], [0.6, 1.2, 0.3], SNOW3);
  }
  r.box('torso', [0, 5.6, 1.22], [3.2, 2.6, 0.14], SNOW3);
  // The ice core (weak point) and the cracks it has opened in the snow.
  r.ball('torso', [0, 5.6, -1.25], [0.55, 0.55, 0.35], CORE, { glow: true, seg: 10 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    r.box('torso', [Math.cos(a) * 0.75, 5.6 + Math.sin(a) * 0.75, -1.23], [0.55, 0.07, 0.05], CORE, { rz: a, glow: true });
  }
  // Head: a square block under a heavy brow, slits of shadow for eyes, a jaw, icicles for a crown.
  r.box('head', [0, 8.0, -0.1], [1.7, 1.6, 1.6], SNOW);
  r.box('head', [0, 8.45, -0.92], [1.8, 0.32, 0.3], SNOW2);
  r.box('head', [0, 7.42, -0.75], [1.25, 0.45, 0.4], SNOW2);
  for (const sx of [-1, 1]) r.box('head', [sx * 0.42, 8.1, -0.92], [0.45, 0.12, 0.06], SHADOW);
  for (let i = -2; i <= 2; i++) r.cone('head', [i * 0.35, 8.78, -0.1 + Math.abs(i) * 0.15], [i * 0.42, 9.5 - Math.abs(i) * 0.18, -0.1 + Math.abs(i) * 0.2], 0.16, ICE, { seg: 5 });
  // Arms: thick snow, a great mitt at the end.
  for (const [bone, sh, hand] of [['armL', SETSUZO_SH_L, SETSUZO_HAND_L], ['armR', SETSUZO_SH_R, SETSUZO_HAND_R]] as const) {
    r.limb(bone, sh, hand, 0.72, 0.62, SNOW2, { seg: 8 });
    r.box(bone, hand, [1.2, 1.3, 0.9], SNOW);
    r.box(bone, [hand[0], hand[1] - 0.45, hand[2] - 0.46], [1.0, 0.25, 0.06], CARVE);
  }
  // Pillar legs, flat block feet.
  for (const [bone, x] of [['legL', -1.1], ['legR', 1.1]] as const) {
    r.limb(bone, [x, 3.4, 0], [x, 0.6, 0], 0.95, 0.85, SNOW2, { seg: 8 });
    r.box(bone, [x, 0.3, -0.3], [1.6, 0.6, 2.2], SNOW3);
  }
}

const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4.5);
  const g = Math.min(1.2, gaitAmount(b, 2.2));
  const legL = Math.sin(ph) * 0.35 * g;
  let legR = -Math.sin(ph) * 0.35 * g;
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // The arms follow the pose (the sim's): crossed before the core at 0, up over the head at 1.
  let l = mix(REST_L, SETSUZO_UP_L, b.pose);
  let rr = mix(REST_R, SETSUZO_UP_R, b.pose);
  let head = Math.sin(p.time * 0.7) * 0.04;
  if (p.anim === 'sweep') {
    // The right arm drawn out to the side, then swung across the front.
    const a = p.phase === 'windup' ? 1.3 * p.k : p.phase === 'active' ? 1.3 - 2.6 * p.k : p.phase === 'recover' ? -1.3 * (1 - p.k) : 0;
    rr = [Math.sin(a) * 1.2, -0.35, -Math.cos(a)];
  } else if (p.anim === 'stomp') {
    // The right foot lifted high, then brought down.
    legR = p.phase === 'windup' ? 0.9 * p.k : p.phase === 'active' ? 0.9 * (1 - p.k * 3) : 0;
  } else if (p.anim === 'heave' && p.phase === 'active') {
    // The throw: the arms come forward as the snowball leaves.
    l = mix(SETSUZO_UP_L, [0.2, 0.3, -1], bump(p.k));
    rr = mix(SETSUZO_UP_R, [-0.2, 0.3, -1], bump(p.k));
  } else if (p.anim === 'blizzard') {
    // Arms up, the hands churning.
    const w = Math.sin(p.time * 9) * 0.35 * k;
    l = [SETSUZO_UP_L[0] + w, SETSUZO_UP_L[1], SETSUZO_UP_L[2] - w];
    rr = [SETSUZO_UP_R[0] + w, SETSUZO_UP_R[1], SETSUZO_UP_R[2] + w];
    head = Math.sin(p.time * 5) * 0.08 * k;
  }
  turn(rig, 'torso', Math.sin(ph * 2) * 0.02 * g);
  turn(rig, 'head', head, Math.sin(p.time * 0.4) * 0.15);
  turn(rig, 'legL', legL);
  turn(rig, 'legR', legR);
  aim(rig, 'armL', l);
  aim(rig, 'armR', rr);
}

export const SETSUZO_SHAPE: BossShape = { build, pose, glow: CORE, shot: 0xf2f6f8 };

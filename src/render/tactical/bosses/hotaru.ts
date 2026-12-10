// B4: 富山 — 富山湾の大蛍烏賊: a squid nine metres tall standing on its arms, its mantle up over its
// head with the two fins at the tip, the skin a dark reddish purple set all over with points of blue
// light, big black eyes ringed with light, six arms on the street like legs, two long tentacles
// trailing, and the two front arms tipped with three bright lights each (the firefly squid's lamps).
// When it lifts the front arms (pose 1 — data/bosses/hotaru.ts HOTARU_ARM_L / _R) the beak at the
// centre of the arms shows, pale and glowing (the weak point). Bones: body, mantle, two front arms,
// six walking arms.

import { HOTARU_ARM_L, HOTARU_ARM_R } from '../../../data/bosses/hotaru.ts';
import { gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const SKIN = 0x5a3042;
const SKIN2 = 0x48263a;
const DARK = 0x140c14;
const LAMP = 0x3e8cff;
const LAMP2 = 0x8ad0ff;
const BEAK = 0xc8ecff;

/** The six walking arms: [bone, x0, z0, x1, z1] (from the crown to the tip on the street). */
const ARMS = [
  ['w0', -1.0, -0.2, -3.4, -1.2],
  ['w1', 1.0, -0.2, 3.4, -1.2],
  ['w2', -1.15, 0.5, -3.6, 1.2],
  ['w3', 1.15, 0.5, 3.6, 1.2],
  ['w4', -0.7, 1.1, -2.2, 3.2],
  ['w5', 0.7, 1.1, 2.2, 3.2],
] as const;

/** Blue lights dotted along a limb from a to b. */
function dots(r: RigBuilder, bone: string, a: readonly number[], b: readonly number[], n: number, size: number): void {
  for (let i = 1; i <= n; i++) {
    const k = i / (n + 1);
    r.box(bone, [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k + size * 0.8, a[2]! + (b[2]! - a[2]!) * k], [size, size, size], LAMP, { glow: true });
  }
}

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.4, 0]);
  r.bone('mantle', 'body', [0, 4.2, 0.25]);
  r.bone('armL', 'body', HOTARU_ARM_L.pivot);
  r.bone('armR', 'body', HOTARU_ARM_R.pivot);
  for (const [name, x0, z0] of ARMS) r.bone(name, 'body', [x0, 2.2, z0]);
  r.bone('beak', 'body', [0, 2.4, -0.75]);
  // The head: big black eyes ringed with light.
  r.ball('body', [0, 3.4, 0], [1.0, 0.95, 1.0], SKIN, { seg: 12 });
  for (const sx of [-1, 1]) {
    r.ball('body', [sx * 0.82, 3.6, -0.3], [0.4, 0.44, 0.44], DARK, { seg: 8 });
    r.limb('body', [sx * 1.02, 3.6, -0.3], [sx * 1.06, 3.6, -0.3], 0.46, 0.46, LAMP2, { glow: true, seg: 10 });
  }
  // The crown of the arms, the beak at its centre (the weak point).
  r.ball('body', [0, 1.7, 0.3], [1.3, 0.85, 1.3], SKIN2, { seg: 10 });
  r.ball('beak', [0, 2.4, -0.75], [0.42, 0.42, 0.42], BEAK, { glow: true, seg: 8 });
  r.limb('body', [0, 2.4, -0.55], [0, 2.4, -0.85], 0.56, 0.5, DARK, { seg: 10 });
  // The mantle standing up over the head, the fins at its tip, rows of lights.
  r.limb('mantle', [0, 4.2, 0.25], [0, 8.0, 0.85], 1.2, 0.75, SKIN, { seg: 10 });
  r.cone('mantle', [0, 8.0, 0.85], [0, 9.3, 1.05], 0.75, SKIN2, { seg: 10 });
  for (const sx of [-1, 1]) r.ball('mantle', [sx * 0.8, 8.4, 0.95], [0.85, 0.75, 0.1], SKIN2, { seg: 6, rz: sx * 0.35 });
  for (let row = 0; row < 6; row++) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + row * 0.5;
      const y = 4.8 + row * 0.6;
      const rr = 1.17 - row * 0.07;
      r.box('mantle', [Math.cos(a) * rr, y, 0.25 + (y - 4.2) * 0.16 + Math.sin(a) * rr], [0.13, 0.13, 0.13], LAMP, { glow: true });
    }
  }
  // Six arms walking on the street, lights along each.
  for (const [name, x0, z0, x1, z1] of ARMS) {
    r.limb(name, [x0, 2.2, z0], [x1, 0.15, z1], 0.36, 0.12, SKIN, { seg: 6 });
    dots(r, name, [x0, 2.2, z0], [x1, 0.15, z1], 4, 0.12);
  }
  // Two long tentacles trailing behind.
  for (const sx of [-1, 1]) r.limb('body', [sx * 0.4, 1.6, 0.9], [sx * 1.3, 0.12, 5.2], 0.2, 0.08, SKIN2, { seg: 5 });
  // The two front arms, each tipped with three bright lamps.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 0.6, 2.6, -0.7], [sx * 1.6, 0.3, -3.2], 0.4, 0.15, SKIN, { seg: 6 });
    dots(r, bone, [sx * 0.6, 2.6, -0.7], [sx * 1.6, 0.3, -3.2], 3, 0.13);
    for (let i = 0; i < 3; i++) r.box(bone, [sx * (1.45 + i * 0.05), 0.65 - i * 0.18, -2.85 - i * 0.16], [0.24, 0.24, 0.24], LAMP2, { glow: true });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4);
  const g = Math.min(1.4, gaitAmount(b, 2.4));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // The beak shows only while it can be hit (the data's `exposed`: pose 0.5 and over); folded into its sheath otherwise.
  rig.bones.beak!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  // It breathes: the mantle swells and sways; it walks on its arms.
  let lean = 0;
  let mantle = Math.sin(p.time * 1.1) * 0.06;
  let swell = 1 + Math.sin(p.time * 2.2) * 0.03;
  let spread = 0;
  let armL = HOTARU_ARM_L.angle * b.pose;
  let armR = HOTARU_ARM_R.angle * b.pose;
  let drop = 0;
  if (p.anim === 'lash' && p.phase === 'active') {
    // The lifted arms come down across the street.
    armL = HOTARU_ARM_L.angle * (1 - p.k) - 0.4 * p.k;
    armR = HOTARU_ARM_R.angle * (1 - p.k) - 0.4 * p.k;
  } else if (p.anim === 'ink') {
    swell = 1 - 0.12 * k;
  } else if (p.anim === 'jet') {
    lean = -0.5 * k;
    mantle = 0.4 * k;
    spread = -0.3 * k;
  } else if (p.anim === 'flare') {
    spread = p.phase === 'windup' ? 0.6 * p.k : p.phase === 'active' ? 0.6 - 0.9 * p.k : p.phase === 'recover' ? -0.3 * (1 - p.k) : 0;
    drop = p.phase === 'active' ? -0.4 * p.k : 0;
  }
  shift(rig, 'body', 0, drop + Math.abs(Math.sin(ph)) * 0.12 * g, 0);
  turn(rig, 'body', lean);
  turn(rig, 'mantle', mantle, 0, Math.sin(p.time * 0.8) * 0.05);
  rig.bones.mantle?.scale.set(swell, 1, swell);
  turn(rig, 'armL', armL);
  turn(rig, 'armR', armR);
  ARMS.forEach(([name, x0], i) => {
    const s = Math.sin(ph + i * 1.3) * 0.25 * g;
    turn(rig, name, s, 0, Math.sign(x0) * spread);
  });
}

export const HOTARU_SHAPE: BossShape = { build, pose, glow: BEAK, shot: 0x141018 };

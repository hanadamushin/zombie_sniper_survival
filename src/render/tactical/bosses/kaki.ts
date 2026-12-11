// B6: 広島 — 牡蠣殻の巨人: a hunched giant of the oyster beds, eight metres tall, long arms hanging to
// the ground, dark slate hide crusted with grey-white oyster shells and barnacles, weed hanging from
// it, the bamboo frame of an oyster raft caught on its back with ropes of shells hanging from it, and
// a rope of shells in its right fist. On its chest one great oyster: in pose 1 (data/bosses/kaki.ts
// KAKI_LID) the upper shell lifts and the pearl inside glows (the weak point). Below KAKI_CRUST of
// its health the crust is gone (the data's `hpAbove`) and the bare hide shows. A creature of the sea:
// nothing in its look recalls the city's war. Bones: body, crust, lid, pearl, head, two arms, the
// flail, two legs.

import { KAKI_CRUST, KAKI_LID } from '../../../data/bosses/kaki.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const HIDE = 0x3a3e40;
const HIDE2 = 0x2c3032;
const SHELL = 0xb8b4a8;
const SHELL2 = 0x8e8a80;
const SHELL3 = 0xd2cec2;
const INNER = 0xcfc8b8;
const PEARL = 0xfff0e4;
const BAMBOO = 0x9a8a5a;
const ROPE = 0x6a5e44;
const WEED = 0x3a4a2a;
const EYE = 0x9ab0a8;

/** Shells of the crust on the trunk (x, y, z on its surface, and a tilt). */
const CRUST: readonly (readonly [number, number, number, number])[] = [
  [-1.4, 5.6, 0.2, 0.6], [1.4, 5.7, 0.3, -0.5], [-1.7, 4.6, 0.6, 0.9], [1.7, 4.4, 0.7, -0.8], [-1.2, 3.6, 1.6, 0.3],
  [1.2, 3.8, 1.7, -0.3], [0, 6.0, 1.6, 0], [-0.8, 5.3, 2.2, 0.4], [0.8, 5.1, 2.3, -0.4], [0, 4.2, 2.4, 0.1],
  [-1.6, 3.4, -0.5, 1.1], [1.6, 3.3, -0.4, -1.0], [-0.9, 6.4, -0.2, 0.2], [0.9, 6.4, -0.2, -0.2], [-1.1, 2.9, 0.4, 0.7],
  [1.1, 2.9, 0.5, -0.7], [-0.4, 3.0, 2.0, 0.2], [0.5, 6.7, 0.8, 0.1],
];

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 3.4, 0.6]);
  r.bone('crust', 'body', [0, 4.5, 0.7]);
  r.bone('lid', 'body', KAKI_LID.pivot);
  r.bone('pearl', 'body', [0, 4.75, -1.95]);
  r.bone('head', 'body', [0, 6.0, -0.4]);
  r.bone('armL', 'body', [-2.1, 6.0, 0.2]);
  r.bone('armR', 'body', [2.1, 6.0, 0.2]);
  r.bone('flail', 'armR', [2.6, 0.9, -1.0]);
  r.bone('legL', null, [-1.0, 2.8, 0.7]);
  r.bone('legR', null, [1.0, 2.8, 0.7]);
  // The trunk, hunched forward; weed hanging off it.
  r.ball('body', [0, 4.5, 0.8], [1.85, 2.2, 1.7], HIDE, { seg: 10, rx: 0.3 });
  r.ball('body', [0, 6.1, 0.2], [1.9, 0.9, 1.3], HIDE2, { seg: 7 });
  for (const [x, z] of [[-1.3, -0.6], [1.2, -0.7], [-0.6, 2.2], [0.9, 2.0]] as const) r.cone('body', [x, 5.2, z], [x * 1.05, 2.6, z * 1.1], 0.18, WEED, { seg: 4 });
  // The oyster on its chest: the lower shell, the pale flesh; the pearl (only while the upper shell is lifted).
  r.ball('body', [0, 4.45, -1.75], [1.05, 0.75, 0.38], SHELL2, { seg: 8 });
  r.ball('body', [0, 4.75, -1.8], [0.85, 0.5, 0.3], INNER, { seg: 7 });
  r.ball('pearl', [0, 4.75, -1.95], [0.42, 0.42, 0.42], PEARL, { glow: true, seg: 8 });
  r.ball('lid', [0, 4.9, -2.05], [1.05, 0.8, 0.3], SHELL, { seg: 8 });
  for (const dy of [-0.35, 0, 0.35]) r.stroke('lid', -0.8, 4.9 + dy, 0.8, 4.9 + dy * 1.2, -2.33, 0.08, SHELL2, { d: 0.08 });
  // The crust: shells and barnacles all over the trunk.
  for (const [x, y, z, t] of CRUST) {
    r.ball('crust', [x, y, z], [0.55, 0.16, 0.38], [SHELL, SHELL2, SHELL3][Math.abs(Math.round(x * 3 + y)) % 3]!, { seg: 5, rz: t, rx: 0.4 });
  }
  for (const [x, y, z] of [[-1.5, 5.0, -0.2], [1.5, 5.1, -0.1], [0, 5.6, 2.0], [-1.0, 4.0, 1.9], [1.0, 3.7, -0.9]] as const) {
    r.cone('crust', [x, y, z], [x * 1.12, y + 0.1, z * 1.12 + (z < 0 ? -0.15 : 0.15)], 0.2, SHELL3, { seg: 5 });
  }
  // The raft frame on its back, ropes of shells hanging from it.
  for (const x of [-1.8, -0.6, 0.6, 1.8]) r.limb('body', [x, 3.4, 2.6], [x, 8.0, 1.9], 0.08, 0.08, BAMBOO, { seg: 4 });
  for (const y of [4.3, 6.0, 7.6]) r.limb('body', [-2.4, y, 2.55 - (y - 3.4) * 0.15], [2.4, y, 2.55 - (y - 3.4) * 0.15], 0.08, 0.08, BAMBOO, { seg: 4 });
  for (const x of [-2.2, 2.2]) {
    r.limb('body', [x, 7.6, 1.95], [x, 3.6, 2.4], 0.05, 0.05, ROPE, { seg: 3 });
    for (const y of [6.8, 5.6, 4.4]) r.ball('body', [x, y, 2.1 + (7.6 - y) * 0.08], [0.28, 0.22, 0.2], SHELL2, { seg: 5 });
  }
  // The head, low between the shoulders, under a hood of shells; small pale eyes.
  r.ball('head', [0, 6.55, -0.95], [0.7, 0.62, 0.72], HIDE2, { seg: 7 });
  r.ball('head', [0, 6.95, -0.75], [0.85, 0.45, 0.75], SHELL2, { seg: 6 });
  for (const sx of [-1, 1]) r.ball('head', [sx * 0.25, 6.55, -1.6], [0.09, 0.07, 0.05], EYE, { seg: 4 });
  // Long arms hanging to the ground, fists heavy with shells.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 2.1, 6.0, 0.2], [sx * 2.4, 3.5, -0.4], 0.72, 0.6, HIDE, { seg: 6 });
    r.limb(bone, [sx * 2.4, 3.5, -0.4], [sx * 2.6, 1.3, -0.95], 0.6, 0.55, HIDE2, { seg: 6 });
    r.ball(bone, [sx * 2.6, 0.95, -1.0], [0.8, 0.7, 0.8], SHELL2, { seg: 6 });
    r.ball(bone, [sx * 2.3, 5.0, -0.3], [0.5, 0.18, 0.4], SHELL, { seg: 5, rz: sx * 0.8 });
  }
  // The flail: a rope of shells off the raft, held in the right fist.
  r.limb('flail', [2.6, 0.9, -1.0], [2.7, 0.9, 3.8], 0.07, 0.07, ROPE, { seg: 3 });
  for (const t of [0.3, 0.55, 0.8, 1.0]) r.ball('flail', [2.62 + 0.1 * t, 0.9, -1.0 + 4.8 * t], [0.32, 0.26, 0.28], t === 1 ? SHELL3 : SHELL, { seg: 5 });
  // Short thick legs.
  for (const [bone, x] of [['legL', -1.0], ['legR', 1.0]] as const) {
    r.limb(bone, [x, 2.9, 0.7], [x, 0.4, 0.7], 0.7, 0.6, HIDE2, { seg: 6 });
    r.box(bone, [x, 0.2, 0.45], [0.95, 0.4, 1.3], HIDE2);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const share = b.maxHp > 0 ? b.hp / b.maxHp : 1;
  if (share <= KAKI_CRUST) rig.bones.crust!.scale.setScalar(0.001);
  rig.bones.pearl!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 4.5);
  const g = Math.min(1.4, gaitAmount(b, 1.9));
  let armL = 0;
  let armR = 0;
  let flailYaw = 0;
  let flailLift = 0;
  let hunch = Math.sin(p.time * 0.5) * 0.02;
  let drop = 0;
  if (p.anim === 'rope') {
    flailLift = p.phase === 'windup' ? -1.2 * p.k : p.phase === 'active' ? -1.2 + 1.2 * p.k : 0;
    flailYaw = p.phase === 'windup' ? 1.0 * p.k : p.phase === 'active' ? 1.0 - 3.0 * p.k : p.phase === 'recover' ? -2.0 * (1 - p.k) : 0;
    armR = -0.6 * (p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 - p.k : 0);
  } else if (p.anim === 'pound') {
    const up = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 - p.k : 0;
    armL = -1.6 * up;
    armR = -1.6 * up;
    hunch = -0.15 * up + (p.phase === 'active' ? 0.35 * bump(p.k) : 0);
    drop = p.phase === 'active' ? -0.4 * bump(p.k) : 0;
  } else if ((p.anim === 'shards' || p.anim === 'jet') && p.phase === 'active') {
    hunch = -0.08 * bump(p.k);
  }
  shift(rig, 'body', 0, drop + Math.abs(Math.sin(ph)) * 0.12 * g, 0);
  turn(rig, 'body', hunch, Math.sin(ph) * 0.06 * g);
  turn(rig, 'lid', KAKI_LID.angle * b.pose);
  turn(rig, 'head', Math.sin(p.time * 0.4) * 0.04);
  const swing = Math.sin(ph) * 0.3 * g;
  turn(rig, 'armL', armL + swing);
  turn(rig, 'armR', armR - swing);
  turn(rig, 'flail', flailLift, flailYaw + Math.sin(p.time * 1.3) * 0.08);
  turn(rig, 'legL', -swing * 1.3);
  turn(rig, 'legR', swing * 1.3);
}

export const KAKI_SHAPE: BossShape = { build, pose, glow: PEARL, shot: 0xc8c4b8 };

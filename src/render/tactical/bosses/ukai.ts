// B4: 岐阜 — 長良川の大鵜: a cormorant six metres tall standing upright, glossy black with a dark green
// sheen and bronze wing coverts, a long neck, a hooked grey bill, a patch of yellow skin at the
// throat, a small green eye; a straw ring tied round its neck and from it a leash running back to a
// broken bow pole on its back, where the iron fire basket of a fishing boat still burns. Head thrown
// back (pose 1 — data/bosses/ukai.ts UKAI_NECK) the swollen throat under the ring shows, full of
// fish and glowing (the weak point). Bones: body, neck (with the head), two wings, two legs.

import { UKAI_NECK } from '../../../data/bosses/ukai.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const BLACK = 0x15171a;
const SHEEN = 0x1c2824;
const BRONZE = 0x2e2a22;
const BILL = 0x5a5650;
const SKIN = 0xc8a038;
const EYE = 0x2e9a78;
const STRAW = 0xb49a5a;
const WOOD = 0x4a3420;
const IRON = 0x2a2624;
const FIRE = 0xff8a2a;
const FIRE2 = 0xffc050;
const POUCH = 0xffd060;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.2, 0]);
  r.bone('neck', 'body', UKAI_NECK.pivot);
  r.bone('pouch', 'neck', [0, 4.9, -1.68]);
  r.bone('wingL', 'body', [-1.2, 3.7, -0.1]);
  r.bone('wingR', 'body', [1.2, 3.7, -0.1]);
  r.bone('legL', null, [-0.5, 1.1, 0]);
  r.bone('legR', null, [0.5, 1.1, 0]);
  // The body, leaning forward; the tail feathers pointing down behind.
  r.ball('body', [0, 2.7, 0.1], [1.3, 1.65, 1.45], BLACK, { seg: 12, rx: -0.35 });
  r.ball('body', [0, 3.6, -0.4], [0.9, 0.8, 0.8], SHEEN, { seg: 8 });
  r.box('body', [0, 1.3, 1.9], [0.9, 0.12, 1.9], BLACK, { rx: 0.65 });
  // The broken bow pole on its back, the iron fire basket burning on it.
  r.limb('body', [-0.3, 3.4, 1.2], [0.5, 6.2, 1.9], 0.1, 0.08, WOOD, { seg: 5 });
  r.limb('body', [0, 4.0, 1.5], [0, 4.75, 1.5], 0.42, 0.55, IRON, { seg: 6 });
  r.cone('body', [0, 4.6, 1.5], [0, 5.7, 1.5], 0.42, FIRE, { glow: true, seg: 6 });
  r.cone('body', [0.25, 4.6, 1.35], [0.35, 5.25, 1.3], 0.2, FIRE2, { glow: true, seg: 5 });
  r.cone('body', [-0.25, 4.6, 1.65], [-0.3, 5.15, 1.75], 0.2, FIRE2, { glow: true, seg: 5 });
  // The neck: the straw ring, the leash back to the pole, the swollen throat (the weak point).
  r.limb('neck', [0, 3.8, -0.55], [0, 5.4, -1.6], 0.5, 0.36, BLACK, { seg: 8 });
  r.limb('neck', [0, 4.5, -0.95], [0, 4.68, -1.1], 0.52, 0.5, STRAW, { seg: 8 });
  r.limb('neck', [0, 4.75, -0.75], [0.1, 4.55, 1.35], 0.04, 0.04, STRAW, { seg: 3 });
  r.ball('pouch', [0, 4.9, -1.68], [0.42, 0.46, 0.4], POUCH, { glow: true, seg: 8 });
  // The head: the yellow throat skin, the green eye, the long hooked bill.
  r.ball('neck', [0, 5.7, -1.95], [0.44, 0.45, 0.58], BLACK, { seg: 10 });
  r.ball('neck', [0, 5.42, -2.15], [0.3, 0.24, 0.36], SKIN, { seg: 6 });
  for (const sx of [-1, 1]) r.ball('neck', [sx * 0.36, 5.82, -2.1], [0.08, 0.08, 0.08], EYE, { seg: 5 });
  r.limb('neck', [0, 5.65, -2.4], [0, 5.42, -3.45], 0.15, 0.08, BILL, { seg: 6 });
  r.cone('neck', [0, 5.44, -3.4], [0, 5.18, -3.58], 0.08, BILL, { seg: 4 });
  // Wings, folded: bronze coverts edged black, long black flight feathers.
  for (const [bone, sx] of [['wingL', -1], ['wingR', 1]] as const) {
    r.ball(bone, [sx * 1.2, 2.9, 0.35], [0.32, 1.2, 1.35], BRONZE, { seg: 8, rx: -0.3 });
    for (let i = 0; i < 4; i++) r.box(bone, [sx * 1.32, 2.4 - i * 0.12, 0.6 + i * 0.4], [0.08, 1.6, 0.36], BLACK, { rx: -0.35 });
  }
  // Short black legs, broad webbed feet.
  for (const [bone, x] of [['legL', -0.5], ['legR', 0.5]] as const) {
    r.limb(bone, [x, 1.2, 0], [x, 0.15, -0.1], 0.26, 0.18, BLACK, { seg: 6 });
    r.box(bone, [x, 0.08, -0.5], [0.9, 0.12, 1.0], BLACK);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.5);
  // The throat swells into view only while it can be hit (the data's `exposed`: pose 0.5 and over).
  rig.bones.pouch!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const g = Math.min(1.4, gaitAmount(b, 2.4));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // A waddle: rocking side to side, the neck bobbing.
  const rock = Math.sin(ph) * 0.1 * g;
  let neck = UKAI_NECK.angle * b.pose + Math.sin(p.time * 1.4) * 0.04 * (1 - b.pose);
  let lunge = 0;
  let lean = 0;
  let wing = 0;
  let flap = 0;
  if (p.anim === 'peck') {
    neck = p.phase === 'windup' ? 0.4 * p.k : p.phase === 'active' ? 0.4 - 1.3 * bump(p.k) : p.phase === 'recover' ? 0.4 * (1 - p.k) : 0;
    lunge = p.phase === 'active' ? -1.2 * bump(p.k) : 0;
  } else if (p.anim === 'toss' && p.phase === 'active') {
    neck += Math.sin(p.k * Math.PI * 3) * 0.2;
  } else if (p.anim === 'skim') {
    wing = 1.3 * k;
    lean = -0.45 * k;
    flap = p.phase === 'active' ? Math.sin(p.time * 10) * 0.35 : 0;
  } else if (p.anim === 'gust') {
    wing = 1.2 * k;
    flap = p.phase === 'active' ? Math.sin(p.time * 16) * 0.6 : 0;
  }
  shift(rig, 'body', 0, Math.abs(Math.sin(ph)) * 0.08 * g, lunge * 0.3);
  turn(rig, 'body', lean, 0, rock);
  turn(rig, 'neck', neck);
  shift(rig, 'neck', 0, 0, lunge);
  turn(rig, 'wingL', 0, 0, -(wing + flap));
  turn(rig, 'wingR', 0, 0, wing + flap);
  const legs = Math.sin(ph) * 0.35 * g;
  turn(rig, 'legL', legs);
  turn(rig, 'legR', -legs);
}

export const UKAI_SHAPE: BossShape = { build, pose, glow: POUCH, shot: FIRE };

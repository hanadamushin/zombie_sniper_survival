// B1: 香川 — 讃岐の手長, a tall, thin, grey-white thing on short thick legs, hunched, with a small
// eyeless head. Its two arms are long, soft and pale as noodles and lie on the street before it;
// they lash across, and reach far out to snatch (the bones stretch). Where the arms grow from its
// shoulders the flesh is swollen and red (the weak points, glowing). Bones: torso, head, two
// stretching arms (an `axis` bone each), two legs.

import { aim, bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder, type V3 } from './rig.ts';
import type { BossShape } from './index.ts';

const SKIN = 0xc9c4b6;
const SKIN_D = 0x9f9a8e;
const ARM = 0xf1ecdc;
const ARM_D = 0xe0d9c4;
const ROOT = 0xd8402c;
const MOUTH = 0x2a1a18;

/** Shoulders, and where the hands lie at rest (data/bosses/udon.ts armL/armR). */
const SH_L: V3 = [-1.9, 5.6, -0.6];
const SH_R: V3 = [1.9, 5.6, -0.6];
const HAND_L: V3 = [-2.6, 1.0, -5.0];
const HAND_R: V3 = [2.6, 1.0, -5.0];
const ARM_LEN = Math.hypot(HAND_L[0] - SH_L[0], HAND_L[1] - SH_L[1], HAND_L[2] - SH_L[2]);

function build(r: RigBuilder): void {
  r.bone('torso', null, [0, 2.3, 0]);
  r.bone('head', 'torso', [0, 6.6, -0.2]);
  r.bone('armL', 'torso', SH_L, [HAND_L[0] - SH_L[0], HAND_L[1] - SH_L[1], HAND_L[2] - SH_L[2]]);
  r.bone('armR', 'torso', SH_R, [HAND_R[0] - SH_R[0], HAND_R[1] - SH_R[1], HAND_R[2] - SH_R[2]]);
  r.bone('legL', null, [-0.6, 2.3, 0]);
  r.bone('legR', null, [0.6, 2.3, 0]);
  // A long, narrow, hunched trunk with ribs showing.
  r.limb('torso', [0, 2.3, 0.1], [0, 6.2, -0.1], 1.25, 1.05, SKIN, { seg: 10 });
  r.ball('torso', [0, 6.1, -0.1], [1.55, 0.6, 0.9], SKIN);
  for (let i = 0; i < 5; i++) r.box('torso', [0, 3.4 + i * 0.55, -1.1], [1.6 - i * 0.08, 0.12, 0.2], SKIN_D);
  // The arm roots: swollen and red.
  r.ball('torso', [SH_L[0] + 0.3, 6.0, -0.2], [0.6, 0.6, 0.6], ROOT, { glow: true });
  r.ball('torso', [SH_R[0] - 0.3, 6.0, -0.2], [0.6, 0.6, 0.6], ROOT, { glow: true });
  // A small head with no eyes, a slit of a mouth.
  r.ball('head', [0, 7.45, -0.25], [0.7, 0.8, 0.7], SKIN);
  r.box('head', [0, 7.2, -0.9], [0.6, 0.08, 0.1], MOUTH);
  // The arms: soft, pale, a little uneven, the hand a fan of fingers.
  for (const [bone, sh, hand] of [['armL', SH_L, HAND_L], ['armR', SH_R, HAND_R]] as const) {
    const n = 4;
    for (let i = 0; i < n; i++) {
      const a: V3 = [sh[0] + ((hand[0] - sh[0]) * i) / n, sh[1] + ((hand[1] - sh[1]) * i) / n, sh[2] + ((hand[2] - sh[2]) * i) / n];
      const b: V3 = [sh[0] + ((hand[0] - sh[0]) * (i + 1)) / n, sh[1] + ((hand[1] - sh[1]) * (i + 1)) / n, sh[2] + ((hand[2] - sh[2]) * (i + 1)) / n];
      r.limb(bone, a, b, 0.36 - i * 0.03, 0.33 - i * 0.03, i % 2 ? ARM_D : ARM, { seg: 7 });
    }
    for (let f = -2; f <= 2; f++) r.limb(bone, hand, [hand[0] + f * 0.25, hand[1] - 0.5, hand[2] - 0.9], 0.12, 0.06, ARM, { seg: 5 });
  }
  // Short thick legs.
  for (const [bone, x] of [['legL', -0.6], ['legR', 0.6]] as const) {
    r.limb(bone, [x, 2.4, 0], [x, 0.3, 0], 0.75, 0.6, SKIN_D);
    r.ball(bone, [x, 0.2, -0.2], [0.7, 0.25, 0.8], SKIN_D);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.5);
  const g = Math.min(1.2, gaitAmount(b, 2.4));
  turn(rig, 'legL', Math.sin(ph) * 0.45 * g);
  turn(rig, 'legR', -Math.sin(ph) * 0.45 * g);
  turn(rig, 'torso', -0.12 + Math.sin(ph * 2) * 0.03 * g, Math.sin(p.time * 0.7) * 0.05);
  turn(rig, 'head', Math.sin(p.time * 0.9) * 0.08, Math.sin(p.time * 0.6) * 0.2);
  // The arms sway on the street as it walks.
  const sway = Math.sin(p.time * 1.4) * 0.12;
  let l: V3 = [HAND_L[0] - SH_L[0] + sway, HAND_L[1] - SH_L[1], HAND_L[2] - SH_L[2] + Math.sin(ph) * g];
  let rr: V3 = [HAND_R[0] - SH_R[0] - sway, HAND_R[1] - SH_R[1], HAND_R[2] - SH_R[2] - Math.sin(ph) * g];
  let sl = 1;
  let sr = 1;
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  if (p.anim === 'whip') {
    // The right arm drawn back to the side, then swept across the front at knee height, 22 m long.
    const a = p.phase === 'windup' ? 1.6 * p.k : p.phase === 'active' ? 1.6 - 3.2 * p.k : p.phase === 'recover' ? -1.6 * (1 - p.k) : 0;
    rr = [Math.sin(a), -0.2, -Math.cos(a)];
    sr = 1 + (22 / ARM_LEN - 1) * k;
  } else if (p.anim === 'grab') {
    // Both arms straight out ahead, reaching far (45 m at full stretch), then dragging back.
    const reach = p.phase === 'active' ? 45 * bump(p.k) + 16 * (1 - bump(p.k)) : 16 * b.pose + ARM_LEN * (1 - b.pose);
    l = [-0.06, -0.12 - 0.2 * (1 - b.pose), -1];
    rr = [0.06, -0.12 - 0.2 * (1 - b.pose), -1];
    sl = sr = reach / ARM_LEN;
  } else if (p.anim === 'slam') {
    // Both arms up over the head, then down on the street 11 m ahead.
    const up = p.phase === 'windup' ? p.k : 0;
    const down = p.phase === 'active' || p.phase === 'recover' ? 1 : 0;
    l = [-0.15, 1 - 2 * down * (1 - up), -0.6 - down * 1.4];
    rr = [0.15, 1 - 2 * down * (1 - up), -0.6 - down * 1.4];
    sl = sr = 1 + down * (11.5 / ARM_LEN - 1);
  } else if (p.anim === 'roar') {
    l = [-1, 0.9 * bump(k), -0.3];
    rr = [1, 0.9 * bump(k), -0.3];
  }
  aim(rig, 'armL', l, sl);
  aim(rig, 'armR', rr, sr);
}

export const UDON_SHAPE: BossShape = { build, pose, glow: ROOT };

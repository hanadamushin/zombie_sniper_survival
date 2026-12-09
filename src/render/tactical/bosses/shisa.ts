// B1: 沖縄のシーサー — the pair of clay lion-dogs from the roofs, grown to the size of a truck: red
// clay bodies, curled manes, round bulging eyes, a tail like a flame. 阿形 (open) has its mouth open
// and fire in its throat (the weak point, glowing; wide open when it spits). 吽形 (closed) keeps its
// mouth shut and its chest and head behind grey stone plates; a glowing seam runs down its back
// (the weak point). Bones: body, head, jaw, four legs, tail.

import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const CLAY = 0xb2532c;
const CLAY_D = 0x8a3d20;
const CLAY_C = 0x9c4a28;
const MANE = 0x6e2c16;
const EYE = 0xf1e9d6;
const PUPIL = 0x111111;
const TOOTH = 0xefe6cf;
const FIRE = 0xff6a1a;
const STONE = 0x6d6a66;
const SEAM = 0xffa040;

function body(r: RigBuilder, clay: number, open: boolean): void {
  r.bone('body', null, [0, 2.2, 0.4]);
  r.bone('head', 'body', [0, 3.0, -1.1]);
  r.bone('jaw', 'head', [0, 3.05, -2.0]);
  r.bone('tail', 'body', [0, 2.9, 2.0]);
  r.bone('legFL', null, [-0.8, 1.7, -0.9]);
  r.bone('legFR', null, [0.8, 1.7, -0.9]);
  r.bone('legBL', null, [-0.8, 1.7, 1.5]);
  r.bone('legBR', null, [0.8, 1.7, 1.5]);
  // Body and chest.
  r.ball('body', [0, 2.25, 0.5], [1.2, 1.15, 1.75], clay, { seg: 12 });
  r.ball('body', [0, 2.35, -0.6], [1.15, 1.2, 0.9], CLAY_C, { seg: 10 });
  // Head: a big round skull, flat face, brows, nose, bulging eyes, ears; curls of mane round it.
  r.ball('head', [0, 3.55, -1.85], [1.15, 1.05, 1.0], clay, { seg: 12 });
  r.ball('head', [0, 3.25, -2.65], [0.7, 0.45, 0.4], CLAY_C);
  r.ball('head', [0, 3.55, -2.85], [0.32, 0.22, 0.18], CLAY_D);
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 0.48, 3.95, -2.55], [0.3, 0.3, 0.22], EYE);
    r.ball('head', [sx * 0.48, 3.95, -2.75], [0.13, 0.13, 0.08], PUPIL);
    r.box('head', [sx * 0.5, 4.3, -2.5], [0.6, 0.16, 0.3], CLAY_D, { rz: sx * -0.25 });
    r.ball('head', [sx * 1.0, 4.35, -1.6], [0.25, 0.35, 0.2], clay);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    r.ball('head', [Math.cos(a) * 1.15, 3.55 + Math.sin(a) * 1.0, -1.35], [0.38, 0.38, 0.38], MANE, { seg: 7 });
  }
  // Upper teeth; the lower jaw with its own teeth.
  r.box('head', [0, 2.98, -2.6], [0.9, 0.12, 0.3], TOOTH);
  r.box('jaw', [0, 2.75, -2.45], [0.95, 0.3, 0.8], CLAY_C);
  r.box('jaw', [0, 2.95, -2.75], [0.85, 0.12, 0.25], TOOTH);
  for (const sx of [-1, 1]) r.cone('jaw', [sx * 0.35, 2.95, -2.75], [sx * 0.35, 3.35, -2.8], 0.08, TOOTH, { seg: 5 });
  // Fire in the throat of the open one (the weak point): seen between the jaws.
  if (open) r.ball('head', [0, 3.0, -2.35], [0.45, 0.32, 0.35], FIRE, { glow: true });
  // Legs with paws.
  for (const [bone, x, z] of [['legFL', -0.8, -0.9], ['legFR', 0.8, -0.9], ['legBL', -0.8, 1.5], ['legBR', 0.8, 1.5]] as const) {
    r.limb(bone, [x, 1.9, z], [x, 0.35, z], 0.45, 0.38, clay);
    r.ball(bone, [x, 0.25, z - 0.15], [0.45, 0.25, 0.55], CLAY_D);
  }
  // Tail: curls up like a flame.
  r.ball('tail', [0, 3.3, 2.3], [0.35, 0.5, 0.35], MANE);
  r.ball('tail', [0, 3.9, 2.5], [0.42, 0.42, 0.3], MANE);
  r.ball('tail', [0, 4.35, 2.3], [0.3, 0.32, 0.25], MANE);
}

function buildOpen(r: RigBuilder): void {
  body(r, CLAY, true);
}

function buildClosed(r: RigBuilder): void {
  body(r, CLAY_D, false);
  // Stone plates over the face and the chest (bullets glance off), and the seam down the back.
  r.box('head', [0, 3.75, -2.75], [1.6, 0.9, 0.22], STONE);
  r.box('body', [0, 2.3, -1.35], [1.9, 1.6, 0.35], STONE, { rx: 0.15 });
  for (let i = 0; i < 5; i++) r.box('body', [0, 3.35 - i * 0.05, 0.4 + i * 0.37], [0.22, 0.14, 0.4], SEAM, { glow: true });
}

function pose(open: boolean) {
  return (rig: Rig, p: PoseInput): void => {
    restPose(rig);
    const b = p.body;
    const ph = gaitPhase(b, 4.2);
    const g = Math.min(1.3, gaitAmount(b, 3));
    const s = Math.sin(ph) * 0.6 * g;
    turn(rig, 'legFL', s);
    turn(rig, 'legBR', s);
    turn(rig, 'legFR', -s);
    turn(rig, 'legBL', -s);
    turn(rig, 'tail', Math.sin(p.time * 2) * 0.1, Math.sin(p.time * 1.3) * 0.2);
    let head = Math.sin(p.time * 1.6) * 0.03;
    let lunge = 0;
    let rear = 0;
    const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
    if (p.anim === 'spit') head = p.phase === 'windup' ? 0.35 * p.k : p.phase === 'active' ? 0.35 - 0.6 * p.k : -0.25 * (1 - p.k);
    else if (p.anim === 'bite') lunge = k;
    else if (p.anim === 'charge') head = -0.35 * k; // head down behind its plate
    else if (p.anim === 'slam') rear = p.phase === 'windup' ? 0.45 * p.k : p.phase === 'active' ? 0.45 * (1 - p.k * 3) : 0;
    else if (p.anim === 'roar') head = 0.4 * bump(k);
    turn(rig, 'body', Math.max(0, rear));
    turn(rig, 'head', head - lunge * 0.25);
    if (lunge > 0) rig.bones.head!.position.z -= lunge * 0.6;
    // The open one always shows its throat a little; wide at pose 1. The closed one keeps it shut.
    turn(rig, 'jaw', open ? -(0.25 + 0.5 * b.pose) : -0.08 * b.pose);
  };
}

export const SHISA_OPEN: BossShape = { build: buildOpen, pose: pose(true), glow: FIRE };
export const SHISA_CLOSED: BossShape = { build: buildClosed, pose: pose(false), glow: SEAM };

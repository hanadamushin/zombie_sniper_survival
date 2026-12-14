// N2 (N3: the same gestures on the taller body): how the partner holds herself, frame by frame: standing (breathing, glancing about, the hair
// and scarf swinging), walking and running, her work, sitting to eat, lying asleep, hurt; calling the
// player over before she has a name; turning to wave when the player comes up; talking with her
// hands; out with the player, her weapon held the right way round (front is -z, as everyone's).
//
// Arms are placed by a small two-bone reach (shoulder, elbow, wrist) towards points in the frame of
// the `aim` bone (the chest, turned by the aim's pitch), legs by plain angles. Bones start from rest
// every frame. Positive x turns a limb forward (it hangs along -y), positive z turns the right arm
// (+x side) out; the head turns to her left with positive y.

import * as THREE from 'three';
import type { JobId } from '../../../core/types.ts';
import { PARTNER } from '../../../data/partner.ts';
import { HEAD_UP, UP, type BoneName, type PartnerRig, type V3 } from './model.ts';

export type Act =
  | 'stand' | 'walk' | 'run' | 'work' | 'eat' | 'rest' | 'sleep' | 'call'
  | 'aim' | 'ready' | 'kneel' | 'search';

export type Held = 'rifle' | 'pistol' | 'bow' | 'club' | null;

export interface PoseIn {
  /** Seconds (the wall clock of the renderer). */
  t: number;
  act: Act;
  job: JobId | null;
  /** Walk phase (radians) and how much she walks (0 standing .. 1 walking .. 1.6 running). */
  gait: number;
  stride: number;
  injured: boolean;
  /** 0..1: how much she talks with her hands now. */
  talk: number;
  /** Seconds into the greeting wave (< 0: none). */
  greet: number;
  /** Where she looks, relative to her body (radians; yaw + to her left, pitch + up). */
  headYaw: number;
  headPitch: number;
  /** Swing of the hair and the scarf (radians, from the spring in index.ts). */
  hairX: number;
  hairZ: number;
  scarfX: number;
  scarfZ: number;
  held: Held;
  /** Length of a long gun (m), the aim's pitch (radians, + up), the recoil (0..1), reloading. */
  gunLength: number;
  aimPitch: number;
  kick: number;
  reload: boolean;
  /** A small number per person (the rhythm of work). */
  seed: number;
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const tmpE = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qi = new THREE.Quaternion();
const v = (p: V3, out: THREE.Vector3): THREE.Vector3 => out.set(p[0], p[1], p[2]);
/** A point by her chest or shoulders (N2's heights, lifted to this body's: model.ts UP). */
const C = (x: number, y: number, z: number): V3 => [x, y + UP, z];
/** A point by her head. */
const Hd = (x: number, y: number, z: number): V3 => [x, y + HEAD_UP, z];

/** Everything back to rest. */
function rest(rig: PartnerRig): void {
  for (const name in rig.bones) {
    const b = rig.bones[name as BoneName];
    b.position.copy(rig.rest[name as BoneName]);
    b.quaternion.identity();
    b.scale.set(1, 1, 1);
  }
}

function rot(rig: PartnerRig, name: BoneName, x: number, y = 0, z = 0): void {
  rig.bones[name].rotation.set(x, y, z);
}

function addRot(rig: PartnerRig, name: BoneName, x: number, y = 0, z = 0): void {
  const r = rig.bones[name].rotation;
  r.set(r.x + x, r.y + y, r.z + z);
}

/**
 * Put one arm's wrist at `target` (the aim bone's frame, model metres), the elbow bending towards
 * `pole`; `k` < 1 blends from the pose the arm already has.
 */
export function reach(rig: PartnerRig, side: 'L' | 'R', target: V3, pole: V3, k = 1): void {
  if (k <= 0) return;
  const U: BoneName = side === 'L' ? 'armUL' : 'armUR';
  const L: BoneName = side === 'L' ? 'armLL' : 'armLR';
  const H: BoneName = side === 'L' ? 'handL' : 'handR';
  const S = v(rig.pivots[U], tmpA);
  const E0 = v(rig.pivots[L], tmpB);
  const W0 = v(rig.pivots[H], tmpC);
  const l1 = E0.distanceTo(S);
  const l2 = W0.distanceTo(E0);
  const restU = E0.clone().sub(S).normalize();
  const restL = W0.clone().sub(E0).normalize();
  const to = new THREE.Vector3(target[0], target[1], target[2]).sub(S);
  const c = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, to.length()));
  const u = to.normalize();
  const pv = new THREE.Vector3(pole[0], pole[1], pole[2]);
  const w = pv.sub(u.clone().multiplyScalar(pv.dot(u)));
  if (w.lengthSq() < 1e-8) w.set(0, -1, 0);
  w.normalize();
  const cosA = Math.min(1, Math.max(-1, (l1 * l1 + c * c - l2 * l2) / (2 * l1 * c)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  const E = tmpE.copy(S).addScaledVector(u, l1 * cosA).addScaledVector(w, l1 * sinA);
  qa.setFromUnitVectors(restU, E.clone().sub(S).normalize());
  const wrist = S.clone().addScaledVector(u, c);
  const local = wrist.sub(E).normalize().applyQuaternion(qi.copy(qa).invert());
  qb.setFromUnitVectors(restL, local);
  rig.bones[U].quaternion.slerp(qa, k);
  rig.bones[L].quaternion.slerp(qb, k);
}

/** 0 -> 1 -> 0 over `len` s, rising in `rise` s and falling in the last `fall` s. */
function envelope(t: number, len: number, rise: number, fall: number): number {
  if (t < 0 || t > len) return 0;
  const up = Math.min(1, t / rise);
  const down = Math.min(1, (len - t) / fall);
  const k = Math.min(up, down);
  return k * k * (3 - 2 * k);
}

/** The walk (or run) of the legs and the swing of the arms; `amp` 0..1.6. */
function gaitPose(rig: PartnerRig, phase: number, amp: number, injured: boolean, armsFree: boolean): void {
  if (amp <= 0.01) return;
  const run = Math.max(0, amp - 1);
  const a = Math.min(1, amp);
  for (const side of ['L', 'R'] as const) {
    const ph = side === 'L' ? phase : phase + Math.PI;
    // A limp when hurt: the right leg takes shorter, stiffer steps.
    const lame = injured && side === 'R' ? 0.6 : 1;
    const swing = Math.sin(ph) * (0.42 + 0.22 * run) * a * lame;
    const knee = -(0.08 + (0.75 + 0.6 * run) * Math.pow(Math.max(0, Math.cos(ph)), 1.3)) * a * lame;
    rot(rig, side === 'L' ? 'legUL' : 'legUR', swing);
    rot(rig, side === 'L' ? 'legLL' : 'legLR', knee);
    rot(rig, side === 'L' ? 'footL' : 'footR', -(swing + knee) * 0.45);
    if (armsFree) {
      const arm = -Math.sin(ph) * (0.32 + 0.3 * run) * a;
      rot(rig, side === 'L' ? 'armUL' : 'armUR', arm, 0, side === 'L' ? -0.08 : 0.08);
      rot(rig, side === 'L' ? 'armLL' : 'armLR', 0.22 + 0.2 * a + 1.0 * run);
    }
  }
  const hips = rig.bones.hips;
  hips.position.y += -0.018 * a * Math.cos(phase * 2) - 0.03 * run;
  rot(rig, 'hips', 0, 0.07 * a * Math.sin(phase));
  addRot(rig, 'spine', -0.04 * a - 0.16 * run, -0.06 * a * Math.sin(phase));
  addRot(rig, 'chest', 0, -0.05 * a * Math.sin(phase));
  addRot(rig, 'head', 0.03 * a, 0.08 * a * Math.sin(phase));
}

/** Her weapon held up (aim) or low (ready). */
function holdWeapon(rig: PartnerRig, p: PoseIn, raised: boolean): void {
  const b = rig.bones;
  const pitch = raised ? p.aimPitch : -0.55;
  b.aim.rotation.x = pitch + p.kick * 0.14 - (p.reload ? 0.35 : 0);
  if (p.held === 'rifle') {
    // Butt at the right shoulder, right hand on the grip, left under the fore-end; bladed stance.
    reach(rig, 'R', C(0.085, 1.175, -0.215), [1, -1, 0.5]);
    reach(rig, 'L', p.reload ? C(0.05, 1.13, -0.27) : C(0.068, 1.2, -0.47), [-0.6, -1, 0]);
    if (raised) {
      addRot(rig, 'spine', 0, 0.14);
      addRot(rig, 'head', pitch * 0.85, -0.14, -0.14);
      addRot(rig, 'chest', -p.kick * 0.06);
    }
    b.gun.scale.set(1, 1, p.gunLength / 1.05);
  } else if (p.held === 'pistol') {
    reach(rig, 'R', C(0.03, 1.2, -0.43), [1, -1, 0.2]);
    reach(rig, 'L', C(-0.0, 1.19, -0.41), [-1, -1, 0.2]);
    if (raised) addRot(rig, 'head', pitch * 0.85);
  } else if (p.held === 'bow') {
    reach(rig, 'L', raised ? C(-0.07, 1.25, -0.6) : C(-0.12, 1.02, -0.36), [-1, -0.3, 0.2]);
    reach(rig, 'R', raised ? C(0.03, 1.32, -0.11) : C(0.16, 0.92, -0.08), [1, -0.2, 0.6]);
    if (raised) addRot(rig, 'head', pitch * 0.85, 0.12);
  } else if (p.held === 'club') {
    b.aim.rotation.x = 0;
    rot(rig, 'armUR', raised ? 1.6 : 0.45, 0, 0.12);
    rot(rig, 'armLR', raised ? 0.9 : 0.85);
    rot(rig, 'armUL', 0.35, 0, -0.1);
    rot(rig, 'armLL', 0.6);
  }
}

/** Arms and body for her work at the base (as the other people's, survivors.ts). */
function workPose(rig: PartnerRig, p: PoseIn): void {
  const beat = Math.sin(p.t * 3 + p.seed);
  switch (p.job) {
    case 'farming':
      addRot(rig, 'spine', -0.62 - 0.1 * beat);
      rot(rig, 'armUL', 0.95 + 0.15 * beat, 0, -0.05);
      rot(rig, 'armUR', 0.95 - 0.15 * beat, 0, 0.05);
      rot(rig, 'armLL', 0.35);
      rot(rig, 'armLR', 0.35);
      rot(rig, 'legUL', 0.25);
      rot(rig, 'legLL', -0.4);
      rot(rig, 'legUR', -0.1);
      addRot(rig, 'head', 0.4);
      break;
    case 'construction':
    case 'crafting':
      addRot(rig, 'spine', -0.18);
      rot(rig, 'armUR', 1.15 + 0.55 * beat, 0, 0.1);
      rot(rig, 'armLR', 0.6 + 0.55 * Math.max(0, beat));
      rot(rig, 'armUL', 0.75, 0, -0.1);
      rot(rig, 'armLL', 0.75);
      addRot(rig, 'head', -0.3);
      break;
    case 'scavenging':
      addRot(rig, 'spine', -0.42 - 0.12 * beat);
      rot(rig, 'armUL', 0.8 + 0.25 * beat);
      rot(rig, 'armUR', 0.8 - 0.25 * beat);
      rot(rig, 'armLL', 0.4);
      rot(rig, 'armLR', 0.4);
      addRot(rig, 'head', -0.2);
      break;
    case 'defense':
      holdWeapon(rig, { ...p, held: 'rifle', aimPitch: 0.02 }, true);
      break;
    default:
      // Research, medicine and the rest: something held in both hands, looked at.
      rot(rig, 'armUL', 0.5 + 0.05 * beat, 0, 0.12);
      rot(rig, 'armUR', 0.5 - 0.05 * beat, 0, -0.12);
      rot(rig, 'armLL', 1.15);
      rot(rig, 'armLR', 1.15);
      addRot(rig, 'head', -0.38);
  }
}

/** Set every bone for this frame. */
export function posePartner(rig: PartnerRig, p: PoseIn): void {
  rest(rig);
  const b = rig.bones;
  const t = p.t;
  // What she holds shows only while it is in her hands.
  const hide = (name: BoneName, shown: boolean): void => {
    if (!shown) b[name].scale.setScalar(1e-4);
  };
  const working = p.act === 'work' && p.job === 'defense';
  hide('gun', (p.held === 'rifle' && p.act !== 'kneel') || working);
  hide('pistol', p.held === 'pistol');
  hide('bow', p.held === 'bow');
  hide('club', p.held === 'club');

  // Breathing and the slow sway of someone standing.
  const breath = Math.sin(t * Math.PI * 2 * PARTNER.breathHz);
  b.chest.position.y += 0.003 * breath;
  addRot(rig, 'chest', 0.012 * breath);
  addRot(rig, 'spine', 0, 0, 0.012 * Math.sin(t * 0.7 + p.seed));
  // Head: where she looks.
  rot(rig, 'neck', p.headPitch * 0.35, p.headYaw * 0.35);
  rot(rig, 'head', p.headPitch * 0.65, p.headYaw * 0.65, 0.04 * Math.sin(t * 0.5 + p.seed));
  // Arms at rest: hanging a little away from the body, a breath in the shoulders.
  rot(rig, 'armUL', 0.04, 0, -0.1 - 0.012 * breath);
  rot(rig, 'armUR', 0.04, 0, 0.1 + 0.012 * breath);
  rot(rig, 'armLL', 0.16);
  rot(rig, 'armLR', 0.16);

  switch (p.act) {
    case 'sleep': {
      // On her back, turned a little to one side, knees up, a hand on her stomach.
      const root = b.root;
      root.rotation.set(Math.PI / 2, 0, 0.18);
      root.position.set(0, 0.135, -0.83);
      rot(rig, 'head', -0.08, 0.45, 0);
      rot(rig, 'neck', 0, 0, 0);
      rot(rig, 'legUL', 0.35, 0, -0.06);
      rot(rig, 'legLL', -0.6);
      rot(rig, 'legUR', 0.1, 0, 0.05);
      rot(rig, 'legLR', -0.2);
      // Her left hand on her stomach (the elbow out to the side), the right arm along her side.
      reach(rig, 'L', C(0.01, 0.995, -0.15), [-1, -0.2, 0.3]);
      rot(rig, 'armUR', 0.05, 0, 0.16);
      rot(rig, 'armLR', 0.25);
      // Breathing, slower.
      b.chest.position.y += 0.002 * Math.sin(t * 1.1);
      break;
    }
    case 'rest': {
      // Sitting on the ground, knees drawn up, her arms round them.
      b.root.position.y = -0.725;
      rot(rig, 'legUL', 2.3, 0, -0.07);
      rot(rig, 'legUR', 2.3, 0, 0.07);
      rot(rig, 'legLL', -1.72);
      rot(rig, 'legLR', -1.72);
      rot(rig, 'footL', -0.5);
      rot(rig, 'footR', -0.5);
      addRot(rig, 'spine', -0.3);
      addRot(rig, 'chest', -0.12);
      reach(rig, 'L', C(-0.045, 1.0, -0.44), [-1, -0.4, 0]);
      reach(rig, 'R', C(0.045, 0.985, -0.44), [1, -0.4, 0]);
      addRot(rig, 'head', 0.22);
      break;
    }
    case 'eat': {
      // Seated, a bite now and then.
      b.root.position.y = -0.345;
      rot(rig, 'legUL', 1.45, 0, -0.06);
      rot(rig, 'legUR', 1.45, 0, 0.06);
      rot(rig, 'legLL', -1.45);
      rot(rig, 'legLR', -1.45);
      const bite = Math.max(0, Math.sin(t * 1.8 + p.seed));
      reach(rig, 'R', C(0.05, 1.12 + 0.25 * bite, -0.2 + 0.05 * bite), [1, -1, 0.3]);
      reach(rig, 'L', C(-0.06, 1.02, -0.26), [-1, -1, 0]);
      break;
    }
    case 'call': {
      // Waiting for her name: waves both arms high, then cups her hands round her mouth and calls.
      const cyc = (t + p.seed) % 4.2;
      const wave = envelope(cyc, 2.3, 0.3, 0.35);
      const shout = envelope(cyc - 2.25, 1.15, 0.25, 0.3);
      const hand = Math.sin(t * Math.PI * 2 * 2.2);
      b.root.position.y += 0.025 * wave * Math.max(0, Math.sin(t * Math.PI * 2 * 1.1));
      addRot(rig, 'spine', 0, 0, 0.06 * wave);
      reach(rig, 'R', C(0.26 + 0.09 * hand, 1.74, -0.1), [1, -0.4, 0.3], wave);
      reach(rig, 'L', C(-0.2, 1.62, -0.12), [-1, -0.6, 0.3], wave * 0.6);
      reach(rig, 'R', Hd(0.07, 1.415, -0.155), [1, -1, 0], shout);
      reach(rig, 'L', Hd(-0.07, 1.415, -0.155), [-1, -1, 0], shout);
      addRot(rig, 'spine', -0.08 * shout);
      addRot(rig, 'head', 0.12 * shout + 0.08 * wave);
      break;
    }
    case 'aim':
    case 'ready':
      gaitPose(rig, p.gait, p.stride, p.injured, false);
      holdWeapon(rig, p, p.act === 'aim');
      if (p.act === 'aim' && p.stride < 0.2) {
        rot(rig, 'legUL', 0.16);
        rot(rig, 'legUR', -0.1);
        rot(rig, 'legLL', -0.08);
      }
      break;
    case 'kneel':
      // Down on one knee (collecting ears): the left foot forward, the right knee on the ground.
      b.root.position.y = -0.4;
      rot(rig, 'legUL', 1.6);
      rot(rig, 'legLL', -1.6);
      rot(rig, 'legUR', -0.05);
      rot(rig, 'legLR', -1.5);
      rot(rig, 'footR', 0.7);
      addRot(rig, 'spine', -0.35);
      reach(rig, 'R', C(0.12, 0.84, -0.4), [1, -0.5, 0]);
      holdWeapon(rig, { ...p, held: p.held === 'rifle' ? null : p.held }, false);
      addRot(rig, 'head', -0.35);
      break;
    case 'search':
      addRot(rig, 'spine', -0.38);
      reach(rig, 'R', C(0.12, 0.96 + 0.04 * Math.sin(t * 3), -0.36), [1, -0.6, 0]);
      reach(rig, 'L', C(-0.1, 0.96 + 0.04 * Math.sin(t * 3 + 2), -0.34), [-1, -0.6, 0]);
      addRot(rig, 'head', -0.3);
      break;
    case 'work':
      workPose(rig, p);
      break;
    case 'walk':
    case 'run':
    case 'stand':
      gaitPose(rig, p.gait, p.stride, p.injured, p.held === null);
      if (p.held) holdWeapon(rig, p, false);
      break;
  }

  const free = (p.act === 'stand' || p.act === 'walk') && p.held === null;
  // Hurt: bent a little, a hand pressed to her side.
  if (p.injured && p.act !== 'sleep' && p.act !== 'rest') {
    addRot(rig, 'spine', -0.16);
    addRot(rig, 'head', -0.12);
    if (free) reach(rig, 'L', C(0.07, 1.03, -0.14), [-1, -1, 0.2], 0.9);
  }
  // Talking: a hand that goes with the words, a nod.
  if (p.talk > 0 && free && !p.injured) {
    const g = Math.sin(t * 2.3);
    reach(rig, 'L', C(-0.12 + 0.02 * g, 1.07 + 0.035 * Math.sin(t * 3.1), -0.25), [-1, -1, 0.3], p.talk);
    addRot(rig, 'head', 0.05 * Math.sin(t * 4.2) * p.talk, 0, 0.05 * g * p.talk);
  }
  // The greeting: she raises her right hand and waves it to and fro.
  if (p.greet >= 0) {
    const e = envelope(p.greet, PARTNER.greetSeconds, 0.35, 0.45);
    const hand = Math.sin(p.greet * Math.PI * 2 * PARTNER.waveHz);
    reach(rig, 'R', C(0.27 + 0.075 * hand, 1.6, -0.08), [1, -0.6, 0.4], e);
    addRot(rig, 'spine', 0, 0, -0.05 * e);
    addRot(rig, 'head', 0.05 * e, 0, -0.1 * e);
  }
  // Hair and scarf follow the body (the spring in index.ts).
  rot(rig, 'hair', p.hairX, 0, p.hairZ);
  rot(rig, 'hair2', p.hairX * 0.8, 0, p.hairZ * 0.8);
  // The locks in front of her ears swing a little, a moment out of step with each other.
  rot(rig, 'sideL', p.hairX * 0.45 + 0.02 * Math.sin(t * 1.7), 0, p.hairZ * 0.5);
  rot(rig, 'sideR', p.hairX * 0.45 + 0.02 * Math.sin(t * 1.7 + 1.9), 0, p.hairZ * 0.5);
  rot(rig, 'scarf', p.scarfX, 0, p.scarfZ);
  rot(rig, 'scarf2', p.scarfX * 0.7, 0, p.scarfZ * 0.6);
  rot(rig, 'scarfB', -p.scarfX * 0.6, 0, p.scarfZ * 0.7);
  // The coat's skirt and the bag swing a little with the steps.
  rot(rig, 'hem', 0.04 * p.stride * Math.sin(p.gait * 2), 0, 0.02 * p.stride * Math.sin(p.gait));
  rot(rig, 'bag', 0.1 * p.stride * Math.sin(p.gait + 0.6), 0, -0.05 - 0.05 * p.stride * Math.abs(Math.sin(p.gait)));
}

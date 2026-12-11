// B5: 和歌山 — 紀州の三足烏, the three-legged crow of the old tales of Kii, the bird that lives in the
// sun: a crow six metres tall, ragged and black with a grey-black bill, standing on three legs. It
// takes to the air: up over the street on its great wings it swoops at its prey, talons first; it
// hovers and lets fall the stones it carries in its three feet; on the ground it stabs with its
// bill; it calls and the dead come where it calls them. Wounded it shakes out a storm of black
// feathers. Its breast holds the glow of the sun (the weak point): bare only when its wings are
// spread in flight — shoot up at it as it comes.
// No ball, no emblem: the bird of the tales.
// Den: moved 450 m east and 275 m south of the government office, onto the wide streets of the
// town by the river (Hinokuma and Kunikakasu shrines and Kimii-dera outside the territory).

import { moved, turnX, type BoneTurn } from './pose.ts';
import type { BossDef, BVec3 } from './types.ts';

/** Pose 1: in the air — the whole bird this high (render/tactical/bosses/karasu.ts shifts its root the same). */
export const KARASU_LIFT = 5;
/** Pose 1: the wings spread (the same file turns `wingL` / `wingR` the same, under the lift). */
export const KARASU_WING_L: BoneTurn = { pivot: [-1.1, 4.0, -0.3], angle: 0, roll: -1.6 };
export const KARASU_WING_R: BoneTurn = { pivot: [1.1, 4.0, -0.3], angle: 0, roll: 1.6 };

const air = (p: BVec3): [number, number, number] => moved(p, [0, KARASU_LIFT, 0]);
const spreadL = (p: BVec3): [number, number, number] => air(turnX(p, KARASU_WING_L));
const spreadR = (p: BVec3): [number, number, number] => air(turnX(p, KARASU_WING_R));

export const KARASU: BossDef = {
  id: 'karasu',
  pref: 30,
  radius: 250,
  denShift: [450, 275],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 210, stock: { food: 50, medicine: 20, wood: 20, parts: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'karasu',
      name: 'karasu',
      hp: 3200,
      scale: 1,
      radius: 1.6,
      height: 11.5,
      walk: 2.2,
      run: 6.5,
      turn: 1.8,
      keep: 8,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.7, 0.8], b: [0, 3.8, -0.6], r: 1.3, a1: air([0, 2.7, 0.8]), b1: air([0, 3.8, -0.6]), mul: 1 },
        { id: 'head', a: [0, 5.0, -1.4], r: 0.65, a1: air([0, 5.0, -1.4]), mul: 2 },
        // The breast that holds the sun: bare only with the wings spread, in the air.
        { id: 'breast', a: [0, 3.5, -1.55], r: 0.6, a1: air([0, 3.5, -1.55]), mul: 5.5, weak: true, exposed: true },
        { id: 'wingL', a: [-1.2, 3.8, 0], b: [-1.4, 1.4, 3.0], r: 0.5, a1: spreadL([-1.2, 3.8, 0]), b1: spreadL([-1.4, 1.4, 3.0]), mul: 0.4 },
        { id: 'wingR', a: [1.2, 3.8, 0], b: [1.4, 1.4, 3.0], r: 0.5, a1: spreadR([1.2, 3.8, 0]), b1: spreadR([1.4, 1.4, 3.0]), mul: 0.4 },
        // The three legs (the stones they carry leave from here).
        { id: 'legs', a: [0, 0.3, -0.3], b: [0, 2.0, 0], r: 0.55, a1: air([0, 0.3, -0.3]), b1: air([0, 2.0, 0]), mul: 0.5 },
      ],
      attacks: [
        // Up on its wings and down at its prey, talons first.
        { id: 'swoop', kind: 'charge', range: [14, 160], windup: 1.4, active: 1.5, recover: 1.4, cooldown: 6, weight: 4, damage: 38, speed: 22, radius: 4.5, pose: 1, anim: 'swoop' },
        // Hovering, it lets fall the stones in its feet.
        { id: 'stones', kind: 'shot', range: [8, 170], windup: 1.5, active: 0.5, recover: 1.3, cooldown: 6, weight: 3, damage: 22, speed: 24, count: 3, arc: 0.12, radius: 4.5, pose: 1, from: 'legs', anim: 'stones' },
        { id: 'peck', kind: 'melee', range: [0, 9], windup: 0.8, active: 0.25, recover: 1.0, cooldown: 2.8, weight: 4, damage: 34, reach: 9, arc: 0.6, anim: 'peck' },
        // It calls, and the dead come where it calls them.
        { id: 'caw', kind: 'summon', range: [0, 220], windup: 1.6, active: 0.6, recover: 1.0, cooldown: 18, weight: 2, damage: 0, count: 4, anim: 'caw' },
        // Second phase: in the air, it shakes out a storm of black feathers.
        { id: 'feathers', kind: 'shot', range: [8, 150], windup: 1.4, active: 0.5, recover: 1.3, cooldown: 7, weight: 3, damage: 11, speed: 40, count: 8, arc: 0.5, radius: 2.5, pose: 1, from: 'breast', phase: 1, anim: 'feathers' },
      ],
    },
  ],
};

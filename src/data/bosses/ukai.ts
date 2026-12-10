// B4: 岐阜 — 長良川の大鵜, a cormorant of the night fishing on the Nagara (鵜飼) grown to six metres:
// glossy black with a green sheen, a hooked bill, a patch of yellow skin at the throat, a straw
// ring still tied round its neck — and tangled in the leash on that ring, the broken bow pole of a
// fishing boat with its iron fire basket, still burning on the bird's back. It stabs with its bill;
// spreads its wings and skims along the street at its prey; tosses its head so the leash jerks and
// the basket flings embers. Wounded it beats its wings and the gust knocks down all round it.
// When it throws its head back to toss the basket, the swollen throat under the ring — full of the
// fish the ring would not let it swallow — shows (the weak point).
// Den: moved 150 m east and 200 m south of the government office, onto the open blocks between the
// office and the river (the river shore inside the territory).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the neck stretched up and the head thrown back (render/tactical/bosses/ukai.ts turns `neck` the same). */
export const UKAI_NECK: BoneTurn = { pivot: [0, 4.0, -0.6], angle: 0.7 };

const back = (p: readonly [number, number, number]): [number, number, number] => turnX(p, UKAI_NECK);

export const UKAI: BossDef = {
  id: 'ukai',
  pref: 21,
  radius: 250,
  denShift: [150, 200],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 10 },
  reward: { ears: 200, stock: { food: 80, wood: 20, medicine: 15, parts: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'ukai',
      name: 'ukai',
      hp: 3200,
      scale: 1,
      radius: 1.8,
      height: 6.4,
      walk: 2.4,
      run: 7,
      turn: 1.8,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 1.8, 0.2], b: [0, 3.6, 0], r: 1.3, mul: 1 },
        { id: 'neck', a: [0, 4.0, -0.7], b: [0, 5.4, -1.6], r: 0.45, a1: back([0, 4.0, -0.7]), b1: back([0, 5.4, -1.6]), mul: 0.8 },
        { id: 'head', a: [0, 5.7, -1.9], r: 0.5, a1: back([0, 5.7, -1.9]), mul: 2 },
        // The swollen throat under the neck ring: it faces the front only while the head is thrown back.
        { id: 'throat', a: [0, 4.9, -1.7], r: 0.5, a1: back([0, 4.9, -1.7]), mul: 5.5, weak: true, exposed: true },
        // The iron fire basket on its back (the embers fly from it).
        { id: 'basket', a: [0, 4.4, 1.5], r: 0.55, mul: 0.3 },
        { id: 'wingL', a: [-1.3, 3.6, 0], b: [-1.5, 1.6, 1.4], r: 0.5, mul: 0.5 },
        { id: 'wingR', a: [1.3, 3.6, 0], b: [1.5, 1.6, 1.4], r: 0.5, mul: 0.5 },
        { id: 'legL', a: [-0.5, 0.2, 0], b: [-0.5, 1.0, 0], r: 0.3, mul: 0.5 },
        { id: 'legR', a: [0.5, 0.2, 0], b: [0.5, 1.0, 0], r: 0.3, mul: 0.5 },
      ],
      attacks: [
        // The hooked bill driven forward on the long neck.
        { id: 'peck', kind: 'melee', range: [0, 10], windup: 0.9, active: 0.25, recover: 1.1, cooldown: 3, weight: 4, damage: 36, reach: 10, arc: 0.6, anim: 'peck' },
        // The head tossed back, the leash jerks: the basket flings its embers.
        { id: 'embers', kind: 'shot', range: [10, 170], windup: 1.4, active: 0.4, recover: 1.3, cooldown: 5, weight: 4, damage: 14, speed: 30, count: 5, arc: 0.25, radius: 3.5, pose: 1, from: 'basket', anim: 'toss' },
        // Wings spread, a running skim along the street (they sweep wide).
        { id: 'skim', kind: 'charge', range: [16, 140], windup: 1.2, active: 2.0, recover: 1.5, cooldown: 7, weight: 3, damage: 38, speed: 17, radius: 4.5, anim: 'skim' },
        // Second phase: it beats its wings and the gust knocks down all round it.
        { id: 'gust', kind: 'slam', range: [0, 18], windup: 1.3, active: 0.5, recover: 1.6, cooldown: 7, weight: 3, damage: 28, radius: 12, phase: 1, anim: 'gust' },
      ],
    },
  ],
};

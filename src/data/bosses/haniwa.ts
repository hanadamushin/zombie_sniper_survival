// B7: 宮崎 — 西都原の大埴輪, a clay figure of the ancient mounds of Saitobaru, risen nine metres tall: the
// unglazed reddish-brown clay of a warrior figure — a plain helmet with a ridge and flaps, an armour
// of plates drawn in the clay, a sword at its side, its body standing on a hollow cylinder instead of
// legs — and in its face only three round holes, two eyes and a mouth. It is hollow; inside its head
// burns an ember (the weak point), seen only through the holes: from in front a round goes in, from
// the side it hits clay. It moves in heavy hops on its cylinder, cuts with its sword, and breathes
// sparks of the ember through its mouth. Wounded, wind moans through its holes and the ground
// shakes all round it.
// Den: moved 275 m east and 325 m north of the government office (which stands at the south edge of
// the area) onto the open blocks between the city and the pines of the coast (Miyazaki Jingū 279 m,
// Eda shrine 257 m off).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the figure leans back, its face up (render/tactical/bosses/haniwa.ts turns `body` the same). */
export const HANIWA_LEAN: BoneTurn = { pivot: [0, 3.2, 0], angle: 0.25 };

const lean = (p: readonly [number, number, number]): [number, number, number] => turnX(p, HANIWA_LEAN);

/** The ember inside the head (the weak point), and the clay round it (the face is open but for the holes). */
export const HANIWA_EMBER: readonly [number, number, number] = [0, 7.55, -0.15];

export const HANIWA: BossDef = {
  id: 'haniwa',
  pref: 45,
  radius: 250,
  denShift: [275, -325],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'brute'], onWake: 4, max: 12 },
  reward: { ears: 220, stock: { cement: 40, food: 50, parts: 20, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'haniwa',
      name: 'haniwa',
      hp: 3300,
      scale: 1,
      radius: 2.0,
      height: 9.4,
      walk: 2.0,
      run: 5.5,
      turn: 1.5,
      keep: 5,
      offset: [0, 0],
      parts: [
        // The cylinder it stands on and the body (fired clay: hard).
        { id: 'base', a: [0, 0.5, 0], b: [0, 3.0, 0], r: 1.6, mul: 0.6 },
        { id: 'body', a: [0, 3.4, 0], b: [0, 6.0, 0], a1: lean([0, 3.4, 0]), b1: lean([0, 6.0, 0]), r: 1.35, mul: 0.6 },
        // The head: clay on the sides, the back and the crown, the chin below; the face between holds the holes.
        { id: 'cheekL', a: [-0.78, 7.55, -0.25], a1: lean([-0.78, 7.55, -0.25]), r: 0.55, mul: 0.4 },
        { id: 'cheekR', a: [0.78, 7.55, -0.25], a1: lean([0.78, 7.55, -0.25]), r: 0.55, mul: 0.4 },
        { id: 'nape', a: [0, 7.6, 0.6], a1: lean([0, 7.6, 0.6]), r: 0.8, mul: 0.4 },
        { id: 'helmet', a: [0, 8.55, 0.05], a1: lean([0, 8.55, 0.05]), r: 0.75, mul: 0.4 },
        { id: 'chin', a: [0, 6.75, -0.35], a1: lean([0, 6.75, -0.35]), r: 0.45, mul: 0.4 },
        // The ember inside, seen through the eyes and the mouth.
        { id: 'ember', a: HANIWA_EMBER, a1: lean(HANIWA_EMBER), r: 0.5, mul: 5.5, weak: true },
        { id: 'armL', a: [-1.55, 5.9, 0], b: [-1.7, 3.9, -0.5], a1: lean([-1.55, 5.9, 0]), b1: lean([-1.7, 3.9, -0.5]), r: 0.4, mul: 0.5 },
        { id: 'armR', a: [1.55, 5.9, 0], b: [1.6, 4.0, -0.8], a1: lean([1.55, 5.9, 0]), b1: lean([1.6, 4.0, -0.8]), r: 0.4, mul: 0.5 },
      ],
      attacks: [
        // The sword drawn and cut across before it.
        { id: 'sword', kind: 'melee', range: [0, 10], windup: 0.9, active: 0.35, recover: 1.2, cooldown: 3.2, weight: 4, damage: 36, reach: 10, arc: 0.9, anim: 'sword' },
        // Heavy hops on its cylinder at its prey.
        { id: 'hop', kind: 'charge', range: [12, 120], windup: 1.0, active: 1.8, recover: 1.4, cooldown: 5.5, weight: 3, damage: 40, speed: 12, radius: 3.5, anim: 'hop' },
        // Sparks of the ember breathed out through the mouth (it leans back, face up, and breathes).
        { id: 'sparks', kind: 'shot', range: [10, 170], windup: 1.3, active: 0.5, recover: 1.2, cooldown: 5, weight: 3, damage: 18, speed: 32, count: 3, arc: 0.12, radius: 3.5, pose: 1, from: 'ember', anim: 'sparks' },
        // Second phase: the wind moans through its holes and the ground shakes all round it.
        { id: 'moan', kind: 'slam', range: [0, 24], windup: 1.8, active: 0.5, recover: 1.6, cooldown: 7, weight: 3, damage: 34, radius: 15, phase: 1, anim: 'moan' },
      ],
    },
  ],
};

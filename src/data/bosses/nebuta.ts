// B2: 青森 — ねぶたの大武者, a festival float's paper warrior, lit from within, that rolls on its cart
// through the dead city. It cuts across the street with its great sword and lunges far with the
// point; its 跳人 (the dancers who leap round a float) come running when it calls. Wounded, it
// shakes burning sparks from its frame. Paper and bamboo do not stop a round; the lamp that lights
// it, in its belly, is the weak point (always there to be hit, small and low).
// Den: on the shore 130 m north-east of the government office (sought from out in the bay, so it is
// the first open ground on the shore there — not the lot by the office, ringed by low sea walls).
// The land is a strip along the bay, so the territory is two-thirds sea: it comes along the shore
// road at you, and the road gives the long sight lines.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the warrior leans forward over its cart for the thrust (render/tactical/bosses/nebuta.ts turns the `body` bone the same). */
export const NEBUTA_LEAN: BoneTurn = { pivot: [0, 2.0, 0.2], angle: -0.45 };

export const NEBUTA: BossDef = {
  id: 'nebuta',
  pref: 2,
  radius: 250,
  denShift: [150, -300],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 5, max: 14 },
  reward: { ears: 200, stock: { wood: 40, food: 40, parts: 15, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'nebuta',
      name: 'nebuta',
      hp: 3200,
      scale: 1,
      radius: 2.4,
      height: 8.4,
      walk: 2.6,
      run: 6,
      turn: 1.6,
      keep: 9,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.6, 0.2], b: [0, 5.0, 0], r: 1.8, a1: turnX([0, 2.6, 0.2], NEBUTA_LEAN), b1: turnX([0, 5.0, 0], NEBUTA_LEAN), mul: 1 },
        { id: 'head', a: [0, 6.9, -0.5], r: 1.2, a1: turnX([0, 6.9, -0.5], NEBUTA_LEAN), mul: 2 },
        // The lamp in its belly.
        { id: 'lamp', a: [0, 3.9, -1.55], r: 0.6, a1: turnX([0, 3.9, -1.55], NEBUTA_LEAN), mul: 5.5, weak: true },
        { id: 'armR', a: [2.0, 5.6, -0.2], b: [2.6, 4.0, -1.8], r: 0.5, a1: turnX([2.0, 5.6, -0.2], NEBUTA_LEAN), b1: turnX([2.6, 4.0, -1.8], NEBUTA_LEAN), mul: 0.6 },
        { id: 'armL', a: [-2.0, 5.6, -0.2], b: [-2.8, 5.0, -1.8], r: 0.5, a1: turnX([-2.0, 5.6, -0.2], NEBUTA_LEAN), b1: turnX([-2.8, 5.0, -1.8], NEBUTA_LEAN), mul: 0.6 },
        // The wooden cart it stands on: rounds go into the timbers.
        { id: 'cart', a: [-1.9, 0.9, 0.3], b: [1.9, 0.9, 0.3], r: 1.0, mul: 0.3 },
      ],
      attacks: [
        // The great sword swung across the street.
        { id: 'slash', kind: 'melee', range: [0, 13], windup: 1.1, active: 0.3, recover: 1.3, cooldown: 3.5, weight: 4, damage: 34, reach: 13, arc: 1.3, anim: 'slash' },
        // Leaning far over its cart, the point driven straight ahead.
        { id: 'thrust', kind: 'melee', range: [6, 19], windup: 1.2, active: 0.3, recover: 1.4, cooldown: 4.5, weight: 3, damage: 40, reach: 19, arc: 0.3, pose: 1, anim: 'thrust' },
        // The dance: its 跳人 come running.
        { id: 'haneto', kind: 'summon', range: [0, 400], windup: 1.4, active: 0.6, recover: 0.8, cooldown: 20, weight: 2, damage: 0, count: 5, anim: 'dance' },
        // Second phase: sparks shaken from its burning frame, thrown at whoever shoots it from afar.
        { id: 'sparks', kind: 'shot', range: [15, 150], windup: 1.3, active: 0.6, recover: 1.4, cooldown: 7, weight: 3, damage: 18, speed: 38, count: 5, arc: 0.15, radius: 4, phase: 1, from: 'lamp', anim: 'sparks' },
      ],
    },
  ],
};

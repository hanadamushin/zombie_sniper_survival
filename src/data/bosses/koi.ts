// B4: 新潟 — 越後の大錦鯉, a fancy carp of the kind bred in the hill villages of Echigo, grown in the
// city's canals to eleven metres: white scales with patches of deep red and black (a three-coloured
// carp), long barbels, a round sucking mouth. Out of the water it heaves itself along on its fins.
// From afar it rears up on its tail and leaps a long arc onto its prey (the carp that leaps up the
// falls); near, it sucks whoever stands in front into its mouth and flops over and slaps with its
// tail. Wounded it spits the gravel of the canal bed. When it rears to leap, the pale belly under
// its chin faces the front (the weak point).
// Den: moved 100 m west and 250 m south of the government office, onto the west bank of the river
// (the canal it came out of runs past the den; long views along the bank and across the water).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the front reared up on the tail to leap (render/tactical/bosses/koi.ts turns `body` the same). */
export const KOI_REAR: BoneTurn = { pivot: [0, 0.4, 2.6], angle: 0.6 };

const up = (p: readonly [number, number, number]): [number, number, number] => turnX(p, KOI_REAR);

export const KOI: BossDef = {
  id: 'koi',
  pref: 15,
  radius: 250,
  denShift: [-100, 250],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'crawler'], onWake: 4, max: 10 },
  reward: { ears: 200, stock: { food: 80, medicine: 15, parts: 15, cement: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'koi',
      name: 'koi',
      hp: 3300,
      scale: 1,
      radius: 1.8,
      height: 3.4,
      walk: 2.0,
      run: 5.5,
      turn: 1.4,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 1.7, -1.8], b: [0, 1.6, 2.6], r: 1.3, a1: up([0, 1.7, -1.8]), b1: up([0, 1.6, 2.6]), mul: 1 },
        { id: 'head', a: [0, 1.8, -4.0], r: 1.2, a1: up([0, 1.8, -4.0]), mul: 1.8 },
        // The round mouth (the gravel leaves from it).
        { id: 'mouth', a: [0, 1.5, -5.25], r: 0.4, a1: up([0, 1.5, -5.25]), mul: 2 },
        // The pale belly under the chin: it faces the front only when the carp rears up.
        { id: 'belly', a: [0, 0.7, -3.0], r: 0.75, a1: up([0, 0.7, -3.0]), mul: 5.5, weak: true, exposed: true },
        // The tail lies on the ground (it pushes off from it).
        { id: 'tail', a: [0, 1.5, 2.6], b: [0, 1.4, 5.8], r: 0.8, mul: 0.6 },
      ],
      attacks: [
        // Reared on its tail, it leaps a long arc and comes down on its prey.
        { id: 'leap', kind: 'charge', range: [14, 130], windup: 1.4, active: 1.4, recover: 1.8, cooldown: 7, weight: 4, damage: 42, speed: 18, radius: 3.5, pose: 1, anim: 'leap' },
        // The round mouth sucks whoever is in front in.
        { id: 'suck', kind: 'grab', range: [8, 35], windup: 1.1, active: 0.4, recover: 1.3, cooldown: 6, weight: 3, damage: 16, reach: 35, pull: 16, arc: 0.4, anim: 'suck' },
        // It flops over and slaps the street with its tail.
        { id: 'slap', kind: 'slam', range: [0, 10], windup: 1.0, active: 0.3, recover: 1.4, cooldown: 4, weight: 4, damage: 34, radius: 8, anim: 'slap' },
        // Second phase: gravel of the canal bed spat across the street.
        { id: 'gravel', kind: 'shot', range: [10, 140], windup: 1.2, active: 0.5, recover: 1.3, cooldown: 6, weight: 3, damage: 14, speed: 30, count: 5, arc: 0.2, radius: 3, from: 'mouth', phase: 1, anim: 'gravel' },
      ],
    },
  ],
};

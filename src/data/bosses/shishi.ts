// B3: 神奈川 — 中華街の大獅子, the lion of the New Year dance in the Chinatown streets grown into a
// beast: a great red-and-gold head with a single horn, a round mirror on the brow, a white beard and
// fringed lids, on a long body of scaled red cloth with a fringe of fur along its sides and four
// shaggy legs. It moves in short, sudden bounds; it snaps its jaw at whoever is near; it rears its
// head and spits strings of firecrackers. Wounded, it rears up on its hind legs and stamps down.
// The mirror on its brow is the weak point (open at any time, but small, and the head never still).
// Den: moved 100 m east and 100 m south of the government office, towards Chinatown, onto the
// open blocks between the old quarter and the harbour.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the head reared up (render/tactical/bosses/shishi.ts turns the `head` bone the same). */
export const SHISHI_HEAD: BoneTurn = { pivot: [0, 3.2, -2.6], angle: 0.55 };

export const SHISHI: BossDef = {
  id: 'shishi',
  pref: 14,
  radius: 250,
  denShift: [100, 100],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { food: 60, medicine: 20, parts: 15, fuel: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'shishi',
      name: 'shishi',
      hp: 3200,
      scale: 1,
      radius: 2.2,
      height: 5.6,
      walk: 3.4,
      run: 10,
      turn: 2.6,
      keep: 5,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.8, -1.5], b: [0, 2.6, 3.2], r: 1.4, mul: 1 },
        { id: 'head', a: [0, 3.8, -3.8], r: 1.5, a1: turnX([0, 3.8, -3.8], SHISHI_HEAD), mul: 1.8 },
        // The round mirror on the brow.
        { id: 'mirror', a: [0, 4.6, -5.25], r: 0.42, a1: turnX([0, 4.6, -5.25], SHISHI_HEAD), mul: 5, weak: true },
        { id: 'legFL', a: [-0.9, 0.3, -1.5], b: [-0.9, 1.9, -1.5], r: 0.5, mul: 0.6 },
        { id: 'legFR', a: [0.9, 0.3, -1.5], b: [0.9, 1.9, -1.5], r: 0.5, mul: 0.6 },
        { id: 'legBL', a: [-0.9, 0.3, 2.6], b: [-0.9, 1.9, 2.6], r: 0.5, mul: 0.6 },
        { id: 'legBR', a: [0.9, 0.3, 2.6], b: [0.9, 1.9, 2.6], r: 0.5, mul: 0.6 },
      ],
      attacks: [
        // A short, sudden bound onto its prey.
        { id: 'leap', kind: 'charge', range: [12, 90], windup: 0.9, active: 0.8, recover: 1.0, cooldown: 3.5, weight: 4, damage: 40, speed: 26, radius: 3, anim: 'leap' },
        // The jaw snapped at whoever is in front.
        { id: 'snap', kind: 'melee', range: [0, 7], windup: 0.6, active: 0.25, recover: 0.9, cooldown: 2.2, weight: 4, damage: 30, reach: 7, arc: 0.8, anim: 'snap' },
        // The head reared, strings of firecrackers spat in a fan.
        { id: 'crackers', kind: 'shot', range: [10, 120], windup: 1.1, active: 0.6, recover: 1.2, cooldown: 6, weight: 3, damage: 12, speed: 30, count: 7, arc: 0.4, radius: 3, pose: 1, from: 'head', anim: 'crackers' },
        // Second phase: up on its hind legs and down hard.
        { id: 'stamp', kind: 'slam', range: [0, 12], windup: 1.0, active: 0.3, recover: 1.2, cooldown: 5, weight: 3, damage: 40, radius: 9, ahead: 2, pose: 1, phase: 1, anim: 'stamp' },
      ],
    },
  ],
};

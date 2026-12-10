// B3: 埼玉 — 地底の大ナマズ, the old lord of the flood tunnels under the plain: a catfish twelve metres
// long, slick dark olive above and pale below, with long barbels and small eyes, grown fat in the
// great underground drains and come up through the streets. It sinks into the ground and ploughs
// through it at its prey to burst up under them (no round reaches it while it is under); it gulps
// at whoever is near and spouts drain water from afar. Wounded it thrashes and the street shakes
// (the catfish under the earth that makes it quake). The throat glows deep in its wide mouth (the
// weak point): open to a shot from the front whenever it is above the ground.
// Den: moved 100 m south of the government office, onto the open blocks south of it.

import { moved } from './pose.ts';
import type { BossDef, BVec3 } from './types.ts';

/** Pose 1: sunk into the ground (render/tactical/bosses/namazu.ts shifts the `body` bone the same). */
export const NAMAZU_SINK: BVec3 = [0, -4.4, 0];

const sunk = (p: BVec3): [number, number, number] => moved(p, NAMAZU_SINK);

export const NAMAZU: BossDef = {
  id: 'namazu',
  pref: 11,
  radius: 250,
  denShift: [0, 100],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['crawler', 'walker'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { food: 60, cement: 25, parts: 15, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'namazu',
      name: 'namazu',
      hp: 3300,
      scale: 1,
      radius: 2.0,
      height: 3.4,
      walk: 2.2,
      run: 6,
      turn: 1.3,
      keep: 8,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 1.6, -2.6], b: [0, 1.5, 3.8], r: 1.6, a1: sunk([0, 1.6, -2.6]), b1: sunk([0, 1.5, 3.8]), mul: 1 },
        { id: 'head', a: [0, 1.6, -4.6], r: 1.4, a1: sunk([0, 1.6, -4.6]), mul: 1.8 },
        // The glow deep in the wide mouth.
        { id: 'mouth', a: [0, 1.2, -5.85], r: 0.55, a1: sunk([0, 1.2, -5.85]), mul: 4.5, weak: true },
        { id: 'tail', a: [0, 1.4, 3.8], b: [0, 1.5, 7.2], r: 0.9, a1: sunk([0, 1.4, 3.8]), b1: sunk([0, 1.5, 7.2]), mul: 0.6 },
      ],
      attacks: [
        // Down into the ground and through it at its prey, bursting up under them.
        { id: 'dive', kind: 'charge', range: [16, 150], windup: 1.3, active: 3.0, recover: 1.6, cooldown: 7, weight: 4, damage: 44, speed: 13, radius: 3.5, pose: 1, anim: 'dive' },
        // The wide mouth snapping shut on whoever is in front.
        { id: 'gulp', kind: 'melee', range: [0, 9], windup: 0.9, active: 0.3, recover: 1.2, cooldown: 3, weight: 4, damage: 36, reach: 9, arc: 0.7, anim: 'gulp' },
        // Drain water spouted from the mouth.
        { id: 'spout', kind: 'shot', range: [10, 130], windup: 1.2, active: 0.5, recover: 1.3, cooldown: 5, weight: 3, damage: 16, speed: 34, count: 3, arc: 0.08, radius: 3.5, from: 'mouth', anim: 'spout' },
        // Second phase: it thrashes and the ground shakes all round it.
        { id: 'quake', kind: 'slam', range: [0, 30], windup: 1.6, active: 0.4, recover: 1.8, cooldown: 8, weight: 3, damage: 34, radius: 16, phase: 1, anim: 'quake' },
      ],
    },
  ],
};

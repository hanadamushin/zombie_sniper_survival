// B2: 岩手 — 南部鉄甲の大亀, a snapping turtle grown huge under a shell of black cast iron: the domed
// lid of a Nanbu ironware kettle, studded all over (霰 / arare), with the kettle's arched handle over
// its back and a spout. Rounds ring off the iron. It snaps with its neck shot far out, pulls in and
// spins its shell into whoever stands near, and blows boiling water from the spout. Wounded, it
// heaves the front of its shell up and drops it. Where the neck leaves the shell the flesh is raw
// and glowing (the weak point): hidden behind its head until the neck shoots out.
// Den: moved 150 m west of the government office (which stands at the east edge of the area), by
// the castle-ruin park and the river, so the territory lies inside the area with long views.

import { moved } from './pose.ts';
import type { BossDef, BVec3 } from './types.ts';

/**
 * Pose 1: the neck shoots up and out of the shell by this much (render/tactical/bosses/tekki.ts shifts
 * the `neck` bone the same) — up, so that the raw opening below it is open to a shot from the front.
 */
export const TEKKI_NECK: BVec3 = [0, 1.5, -1.8];

export const TEKKI: BossDef = {
  id: 'tekki',
  pref: 3,
  radius: 250,
  denShift: [-150, -25],
  phaseAt: 0.5,
  phase2: { speed: 1.25, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['crawler', 'walker'], onWake: 4, max: 10 },
  reward: { ears: 200, stock: { metal: 60, parts: 25, cement: 20, food: 20 }, ammo: 120 },
  bodies: [
    {
      shape: 'tekki',
      name: 'tekki',
      hp: 3400,
      scale: 1,
      radius: 3.0,
      height: 5.8,
      walk: 2.0,
      run: 4.5,
      turn: 1.4,
      keep: 5,
      offset: [0, 0],
      parts: [
        // The iron shell: most rounds do little.
        { id: 'shell', a: [0, 2.6, -0.8], b: [0, 2.5, 1.9], r: 2.2, mul: 0.2 },
        { id: 'head', a: [0, 2.3, -4.0], r: 0.8, a1: moved([0, 2.3, -4.0], TEKKI_NECK), mul: 2 },
        { id: 'neck', a: [0, 2.1, -2.8], b: [0, 2.25, -3.4], r: 0.5, a1: moved([0, 2.1, -2.8], TEKKI_NECK), b1: moved([0, 2.25, -3.4], TEKKI_NECK), mul: 1.2 },
        // The raw flesh at the opening of the shell, behind the head until the neck is out.
        { id: 'gap', a: [0, 2.1, -3.0], r: 0.6, mul: 6, weak: true, exposed: true },
        { id: 'spout', a: [1.9, 4.5, 2.6], r: 0.35, mul: 0.2 },
        { id: 'legFL', a: [-2.4, 0.8, -1.8], r: 0.7, mul: 0.5 },
        { id: 'legFR', a: [2.4, 0.8, -1.8], r: 0.7, mul: 0.5 },
        { id: 'legBL', a: [-2.4, 0.8, 2.2], r: 0.7, mul: 0.5 },
        { id: 'legBR', a: [2.4, 0.8, 2.2], r: 0.7, mul: 0.5 },
      ],
      attacks: [
        // The neck shot far out of the shell, the jaws snapping.
        { id: 'snap', kind: 'melee', range: [0, 9], windup: 0.9, active: 0.25, recover: 1.2, cooldown: 2.8, weight: 4, damage: 36, reach: 9, arc: 0.6, pose: 1, anim: 'snap' },
        // Into the shell and spinning: it slides across the street like a top.
        { id: 'spin', kind: 'charge', range: [10, 80], windup: 1.2, active: 2.0, recover: 1.6, cooldown: 7, weight: 3, damage: 42, speed: 15, radius: 3.6, anim: 'spin' },
        // Boiling water from the spout; the neck stretches out as it braces.
        { id: 'steam', kind: 'shot', range: [12, 110], windup: 1.4, active: 0.5, recover: 1.4, cooldown: 6, weight: 3, damage: 18, speed: 30, count: 4, arc: 0.12, radius: 4, pose: 1, from: 'spout', anim: 'steam' },
        // Second phase: the front of the shell heaved up and dropped.
        { id: 'drop', kind: 'slam', range: [0, 12], windup: 1.5, active: 0.3, recover: 1.8, cooldown: 7, weight: 3, damage: 45, radius: 10, phase: 1, anim: 'drop' },
      ],
    },
  ],
};

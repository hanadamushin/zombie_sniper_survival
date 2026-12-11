// B7: 佐賀 — 有明の大ムツゴロウ, a mudskipper of the Ariake tidal flats grown to fourteen metres and come
// up the creeks into the city: a blunt grey-brown head, a body spotted with pale blue, a tall spotted
// dorsal fin, strong pectoral fins it walks on, and two bulging eyes on top of its head that it pulls
// down into their sockets. It sinks into the mud and glides at its prey under the surface, only its
// eyes raised up on top — and its eyes are the only thing a round can find then (the weak points:
// they come up only while it is sunk). It spits mud from the surface the same way, leaps up and
// flops down on whoever is near, and bites. Wounded it slaps the ground with its tail and the mud
// heaves all round it.
// Den: moved 250 m east and 250 m south of the government office (which stands at the north edge of
// the area), onto the open streets between the creeks (Saga shrine 349 m off).

import { moved } from './pose.ts';
import type { BossDef, BVec3 } from './types.ts';

/** Pose 1: sunk into the mud (render/tactical/bosses/mutsugoro.ts shifts the `body` bone the same). */
export const MUTSUGORO_SINK: BVec3 = [0, -3.7, 0];
/** Pose 1: the eyes, raised on their stalks, come down less than the rest (`eyes` bone). */
export const MUTSUGORO_EYES: BVec3 = [0, -1.5, 0];
/** Pose 1: the end of the snout stays at the surface (`snout` bone): the mud is spat from there. */
export const MUTSUGORO_SNOUT: BVec3 = [0, -1.1, 0];

const sunk = (p: BVec3): [number, number, number] => moved(p, MUTSUGORO_SINK);

export const MUTSUGORO: BossDef = {
  id: 'mutsugoro',
  pref: 41,
  radius: 250,
  denShift: [250, 250],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['crawler', 'walker'], onWake: 4, max: 12 },
  reward: { ears: 210, stock: { food: 90, wood: 20, parts: 15, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'mutsugoro',
      name: 'mutsugoro',
      hp: 3300,
      scale: 1,
      radius: 2.0,
      height: 3.6,
      walk: 2.4,
      run: 7,
      turn: 1.6,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 1.5, -1.6], b: [0, 1.4, 3.4], a1: sunk([0, 1.5, -1.6]), b1: sunk([0, 1.4, 3.4]), r: 1.5, mul: 1 },
        { id: 'head', a: [0, 1.6, -3.4], a1: sunk([0, 1.6, -3.4]), r: 1.35, mul: 1.6 },
        { id: 'fin', a: [0, 3.1, -0.6], b: [0, 3.0, 2.6], a1: sunk([0, 3.1, -0.6]), b1: sunk([0, 3.0, 2.6]), r: 0.5, mul: 0.5 },
        { id: 'tail', a: [0, 1.2, 3.4], b: [0, 1.0, 7.4], a1: sunk([0, 1.2, 3.4]), b1: sunk([0, 1.0, 7.4]), r: 0.8, mul: 0.6 },
        { id: 'finL', a: [-1.6, 0.6, -1.9], a1: sunk([-1.6, 0.6, -1.9]), r: 0.6, mul: 0.6 },
        { id: 'finR', a: [1.6, 0.6, -1.9], a1: sunk([1.6, 0.6, -1.9]), r: 0.6, mul: 0.6 },
        // The end of the snout: at the surface while it is sunk.
        { id: 'snout', a: [0, 1.25, -4.55], a1: moved([0, 1.25, -4.55], MUTSUGORO_SNOUT), r: 0.4, mul: 1 },
        // The eyes, pulled down into the head — raised on their stalks only while it is sunk.
        { id: 'eyeL', a: [-0.45, 2.85, -3.55], a1: moved([-0.45, 2.85, -3.55], MUTSUGORO_EYES), r: 0.34, mul: 5, weak: true, exposed: true },
        { id: 'eyeR', a: [0.45, 2.85, -3.55], a1: moved([0.45, 2.85, -3.55], MUTSUGORO_EYES), r: 0.34, mul: 5, weak: true, exposed: true },
      ],
      attacks: [
        // Into the mud and along under the surface at its prey, only the eyes up.
        { id: 'glide', kind: 'charge', range: [14, 150], windup: 1.2, active: 2.6, recover: 1.4, cooldown: 6, weight: 4, damage: 40, speed: 13, radius: 3.2, pose: 1, anim: 'glide' },
        // Mud spat from the surface, sunk to the eyes.
        { id: 'spit', kind: 'shot', range: [10, 150], windup: 1.3, active: 0.5, recover: 1.2, cooldown: 5, weight: 3, damage: 15, speed: 30, count: 4, arc: 0.15, radius: 3, pose: 1, from: 'snout', anim: 'spit' },
        // A leap and a flop on whoever is near.
        { id: 'flop', kind: 'slam', range: [0, 14], windup: 0.9, active: 0.3, recover: 1.3, cooldown: 4.5, weight: 3, damage: 38, radius: 7, ahead: 5, anim: 'flop' },
        { id: 'bite', kind: 'melee', range: [0, 7], windup: 0.7, active: 0.3, recover: 1.0, cooldown: 2.8, weight: 4, damage: 32, reach: 7, arc: 0.7, anim: 'bite' },
        // Second phase: the tail slapped down and the mud heaving all round it.
        { id: 'slap', kind: 'slam', range: [0, 24], windup: 1.5, active: 0.4, recover: 1.6, cooldown: 7, weight: 3, damage: 34, radius: 14, phase: 1, anim: 'slap' },
      ],
    },
  ],
};

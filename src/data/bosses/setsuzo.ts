// B2: 北海道 — 雪まつりの大雪像, a giant carved from packed snow for the festival that got up and walked
// when the city fell. It heaves great snowballs across the avenue and, wounded, throws a blizzard of
// small ones; close in it sweeps an arm and stamps the frozen ground. Its heart is a core of blue ice
// in the chest, behind its crossed mitts: only when it lifts both arms over its head to throw does
// the core show (the weak point).
// Den: moved 125 m south-east of the government office (Kita 3 Nishi 6), into the open blocks by
// the river towards the avenue park; there the den has long lines of sight and the territory lies
// mostly inside the area (the office itself is near the north edge, among tall blocks and a shrine).

import { along } from './pose.ts';
import type { BossDef, BVec3 } from './types.ts';

/** Shoulders, and the mitts held crossed before the core at rest (render/tactical/bosses/setsuzo.ts aims the arms the same way). */
export const SETSUZO_SH_L: BVec3 = [-2.1, 7.0, -0.2];
export const SETSUZO_SH_R: BVec3 = [2.1, 7.0, -0.2];
export const SETSUZO_HAND_L: BVec3 = [-0.55, 5.0, -2.0];
export const SETSUZO_HAND_R: BVec3 = [0.55, 5.0, -2.0];
/** Where the arms point at pose 1: up over the head, the mitts together. */
export const SETSUZO_UP_L: BVec3 = [0.3, 1, 0.1];
export const SETSUZO_UP_R: BVec3 = [-0.3, 1, 0.1];
export const SETSUZO_ARM = Math.hypot(SETSUZO_HAND_L[0] - SETSUZO_SH_L[0], SETSUZO_HAND_L[1] - SETSUZO_SH_L[1], SETSUZO_HAND_L[2] - SETSUZO_SH_L[2]);

export const SETSUZO: BossDef = {
  id: 'setsuzo',
  pref: 1,
  radius: 250,
  denShift: [75, 100],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'crawler'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { food: 60, fuel: 25, medicine: 15, parts: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'setsuzo',
      name: 'setsuzo',
      hp: 3400,
      scale: 1,
      radius: 2.4,
      height: 9.4,
      walk: 2.2,
      run: 5,
      turn: 1.5,
      keep: 34,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 3.6, 0], b: [0, 6.5, 0], r: 1.7, mul: 1 },
        { id: 'head', a: [0, 8.0, -0.1], r: 0.9, mul: 2 },
        // The ice core: hidden behind the mitts until both arms go up to throw.
        { id: 'core', a: [0, 5.6, -1.45], r: 0.6, mul: 5.5, weak: true, exposed: true },
        {
          id: 'armL', a: SETSUZO_SH_L, b: SETSUZO_HAND_L, r: 0.65, mul: 0.5,
          a1: SETSUZO_SH_L, b1: along(SETSUZO_SH_L, SETSUZO_UP_L, SETSUZO_ARM),
        },
        {
          id: 'armR', a: SETSUZO_SH_R, b: SETSUZO_HAND_R, r: 0.65, mul: 0.5,
          a1: SETSUZO_SH_R, b1: along(SETSUZO_SH_R, SETSUZO_UP_R, SETSUZO_ARM),
        },
        { id: 'legL', a: [-1.1, 0.5, 0], b: [-1.1, 3.3, 0], r: 0.9, mul: 0.5 },
        { id: 'legR', a: [1.1, 0.5, 0], b: [1.1, 3.3, 0], r: 0.9, mul: 0.5 },
      ],
      attacks: [
        // Both arms up with a snowball the size of a car, heaved across the avenue: it bursts where it lands.
        { id: 'heave', kind: 'shot', range: [12, 190], windup: 1.6, active: 0.4, recover: 1.4, cooldown: 5, weight: 4, damage: 35, speed: 40, count: 1, radius: 6, pose: 1, anim: 'heave' },
        // An arm swept across in front, close in.
        { id: 'sweep', kind: 'melee', range: [0, 10], windup: 1.0, active: 0.3, recover: 1.2, cooldown: 3, weight: 3, damage: 30, reach: 10, arc: 1.2, anim: 'sweep' },
        // A foot stamped on the frozen ground: everything round it.
        { id: 'stomp', kind: 'slam', range: [0, 13], windup: 1.3, active: 0.3, recover: 1.6, cooldown: 5, weight: 3, damage: 40, radius: 9, anim: 'stomp' },
        // Second phase: a blizzard of small snowballs, flung wide.
        { id: 'blizzard', kind: 'shot', range: [15, 160], windup: 1.8, active: 0.8, recover: 1.6, cooldown: 10, weight: 2, damage: 14, speed: 36, count: 9, arc: 0.3, radius: 3, pose: 1, phase: 1, anim: 'blizzard' },
      ],
    },
  ],
};

// B3: 千葉 — 房総の殻鎧, a giant clad in peanut shells: every plate of its armour a pod the size of a
// door, netted and ridged, its head a pod with slits for eyes. It flails its long pod-jointed arms,
// pitches pods across the street and shoulders into whoever stands off at middle range. The shell
// over its chest is whole at first and every round chips it; at half its health it splits and falls
// open, and the kernel inside — red-skinned, glowing dully — is bare (the weak point, from then on).
// Bared, it spits kernels in a spray.
// Den: moved 150 m west and 50 m north of the government office (by the southern edge of the area,
// with a shrine 53 m from it), into the open blocks towards the station.

import type { BossDef, BVec3 } from './types.ts';

/** Shoulders and hands at rest (render/tactical/bosses/rakkasei.ts hangs the arms the same way). */
export const RAKKASEI_SH_L: BVec3 = [-2.0, 6.4, 0];
export const RAKKASEI_SH_R: BVec3 = [2.0, 6.4, 0];
export const RAKKASEI_HAND_L: BVec3 = [-2.7, 2.6, -1.0];
export const RAKKASEI_HAND_R: BVec3 = [2.7, 2.6, -1.0];

export const RAKKASEI: BossDef = {
  id: 'rakkasei',
  pref: 12,
  radius: 250,
  denShift: [-150, -50],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'brute'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { food: 70, wood: 20, parts: 15, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'rakkasei',
      name: 'rakkasei',
      hp: 3400,
      scale: 1,
      radius: 2.2,
      height: 8.6,
      walk: 2.0,
      run: 5,
      turn: 1.4,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 3.6, 0], b: [0, 6.0, 0], r: 1.5, mul: 1 },
        { id: 'head', a: [0, 7.7, -0.1], r: 0.75, mul: 2.2 },
        // The shell over the chest: whole until the second phase (a round there only chips it).
        { id: 'shell', a: [0, 5.5, -1.2], r: 1.25, mul: 1, inPhase: 0 },
        // The kernel the split shell lays bare.
        { id: 'kernel', a: [0, 5.5, -1.05], r: 0.8, mul: 5.5, weak: true, inPhase: 1 },
        { id: 'armL', a: RAKKASEI_SH_L, b: RAKKASEI_HAND_L, r: 0.6, mul: 0.5 },
        { id: 'armR', a: RAKKASEI_SH_R, b: RAKKASEI_HAND_R, r: 0.6, mul: 0.5 },
        { id: 'legL', a: [-0.9, 0.4, 0], b: [-0.9, 3.6, 0], r: 0.75, mul: 0.5 },
        { id: 'legR', a: [0.9, 0.4, 0], b: [0.9, 3.6, 0], r: 0.75, mul: 0.5 },
      ],
      attacks: [
        // The long arms flailed across the front.
        { id: 'flail', kind: 'melee', range: [0, 10], windup: 1.0, active: 0.3, recover: 1.2, cooldown: 3, weight: 4, damage: 34, reach: 10, arc: 1.1, anim: 'flail' },
        // Pods pitched across the street: they burst where they land.
        { id: 'pods', kind: 'shot', range: [12, 160], windup: 1.3, active: 0.4, recover: 1.3, cooldown: 5, weight: 3, damage: 30, speed: 40, count: 2, arc: 0.06, radius: 4.5, from: 'armR', anim: 'pods' },
        // Head down, a shoulder into whoever stands off.
        { id: 'shoulder', kind: 'charge', range: [12, 60], windup: 1.1, active: 1.4, recover: 1.4, cooldown: 7, weight: 2, damage: 40, speed: 14, radius: 3, anim: 'shoulder' },
        // Second phase: kernels spat from the open chest in a spray.
        { id: 'kernels', kind: 'shot', range: [8, 90], windup: 1.2, active: 0.5, recover: 1.4, cooldown: 7, weight: 3, damage: 12, speed: 34, count: 8, arc: 0.35, radius: 2.5, from: 'kernel', phase: 1, anim: 'kernels' },
      ],
    },
  ],
};

// B7: 大分 — 湯けむりの大猿, the lord of the monkey troops of the mountain by the bay, grown as big as a
// house and come down to the city through the hot springs: a heavy grey-brown coat soaked and
// steaming, a mantle of long fur over its shoulders, long arms, a short tail, a bare red face under a
// heavy brow. It goes on all fours with its face down. It sits up and shakes the hot water from its
// coat in a burst of steam that whitens the view of whoever is within 30 m (only the view: render/
// tactical/bosses/glare.ts) — and sitting up it shows its red face (the weak point): close, you are
// blind; further off, it is your shot. It sits up to throw stones too, springs at its prey, swipes
// with its long arms; wounded, it sits up and calls its troop.
// Den: moved 150 m east and 275 m south of the government office (which stands at the west edge of
// the area), onto the flat streets of the city's grid (the Gokoku shrine 270 m off).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: it sits up on its haunches (render/tactical/bosses/saru.ts turns `body` the same about the hips). */
export const SARU_SIT: BoneTurn = { pivot: [0, 2.2, 1.8], angle: 1.0 };
/** Sitting up, the head is bent back down so the face looks ahead (`head`, turned before the body). */
export const SARU_HEAD: BoneTurn = { pivot: [0, 3.3, -2.2], angle: -0.55 };
/** Sitting up, the arms hang down before it (`armL` / `armR` about the shoulders, before the body). */
export const SARU_ARMS = -0.9;

type P = readonly [number, number, number];
const sit = (p: P): [number, number, number] => turnX(p, SARU_SIT);
const head = (p: P): [number, number, number] => sit(turnX(p, SARU_HEAD));
const arm = (p: P, sx: number): [number, number, number] => sit(turnX(p, { pivot: [sx * 1.0, 2.8, -1.45], angle: SARU_ARMS }));

export const SARU: BossDef = {
  id: 'saru',
  pref: 44,
  radius: 250,
  denShift: [150, 275],
  phaseAt: 0.5,
  phase2: { speed: 1.25, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 4, max: 14 },
  reward: { ears: 220, stock: { food: 70, fuel: 20, parts: 15, medicine: 20 }, ammo: 120 },
  bodies: [
    {
      shape: 'saru',
      name: 'saru',
      hp: 3200,
      scale: 1,
      radius: 2.0,
      height: 6,
      walk: 2.8,
      run: 8.5,
      turn: 2.0,
      keep: 5,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.9, -0.9], b: [0, 2.6, 1.8], a1: sit([0, 2.9, -0.9]), b1: sit([0, 2.6, 1.8]), r: 1.45, mul: 1 },
        { id: 'head', a: [0, 3.5, -2.75], a1: head([0, 3.5, -2.75]), r: 0.95, mul: 2 },
        // The red face: down and under the brow on all fours, to the front when it sits up.
        { id: 'face', a: [0, 3.05, -3.45], a1: head([0, 3.05, -3.45]), r: 0.5, mul: 5.5, weak: true, exposed: true },
        { id: 'armL', a: [-1.0, 0.3, -1.7], b: [-1.0, 2.8, -1.45], a1: arm([-1.0, 0.3, -1.7], -1), b1: sit([-1.0, 2.8, -1.45]), r: 0.45, mul: 0.6 },
        { id: 'armR', a: [1.0, 0.3, -1.7], b: [1.0, 2.8, -1.45], a1: arm([1.0, 0.3, -1.7], 1), b1: sit([1.0, 2.8, -1.45]), r: 0.45, mul: 0.6 },
        { id: 'legL', a: [-1.0, 0.3, 1.8], b: [-1.0, 2.2, 1.8], r: 0.5, mul: 0.6 },
        { id: 'legR', a: [1.0, 0.3, 1.8], b: [1.0, 2.2, 1.8], r: 0.5, mul: 0.6 },
      ],
      attacks: [
        // Sat up, the hot water shaken from its coat in a cloud of steam (傷 0: it blinds whoever is near).
        { id: 'steam', kind: 'melee', range: [0, 60], windup: 1.0, active: 2.2, recover: 1.0, cooldown: 9, weight: 3, damage: 0, reach: 30, arc: 3.2, pose: 1, from: 'head', anim: 'steam' },
        // A spring at its prey.
        { id: 'leap', kind: 'charge', range: [10, 90], windup: 0.9, active: 0.9, recover: 1.2, cooldown: 4.5, weight: 4, damage: 38, speed: 24, radius: 3, anim: 'leap' },
        // Sat up, stones thrown overarm from the street (the face bare: the shot from afar).
        { id: 'stones', kind: 'shot', range: [12, 160], windup: 1.2, active: 0.5, recover: 1.2, cooldown: 5, weight: 3, damage: 22, speed: 34, count: 3, arc: 0.18, radius: 3, pose: 1, from: 'armR', anim: 'stones' },
        { id: 'swipe', kind: 'melee', range: [0, 7], windup: 0.7, active: 0.3, recover: 1.0, cooldown: 2.8, weight: 4, damage: 32, reach: 7, arc: 1.0, anim: 'swipe' },
        // Second phase: sat up, it calls its troop (the face bare).
        { id: 'troop', kind: 'summon', range: [0, 200], windup: 1.4, active: 0.8, recover: 1.0, cooldown: 14, weight: 2, damage: 0, count: 5, pose: 1, phase: 1, anim: 'troop' },
      ],
    },
  ],
};

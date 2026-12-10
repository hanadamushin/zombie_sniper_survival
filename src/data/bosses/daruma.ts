// B3: 群馬 — 高崎の大だるま, a papier-mâché daruma as tall as a house, its red lacquer faded and flaking,
// the face framed in gold, brows and beard brushed in black, one eye painted in and one still blank.
// It has no arms and no legs: it rocks and wobbles. It tips over and rolls down the street at its
// prey, bumps whoever stands beside it, and rocks far back to throw its whole weight forward onto
// its face. Wounded, it throws itself flat and springs back up (七転び八起き) with a blow that shakes
// the street. The weight in its round bottom glows like embers (the weak point): it turns to the
// front only when the daruma rocks back to throw itself forward.
// Den: moved 50 m east and 50 m south of the government office (which stands near the north-west
// corner of the area, by the river), onto the open blocks south-east of it.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: rocked far back on its round bottom (render/tactical/bosses/daruma.ts turns the `rock` bone the same). */
export const DARUMA_ROCK: BoneTurn = { pivot: [0, 0.3, 0.9], angle: 0.8 };

export const DARUMA: BossDef = {
  id: 'daruma',
  pref: 10,
  radius: 250,
  denShift: [50, 50],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { food: 50, wood: 30, parts: 20, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'daruma',
      name: 'daruma',
      hp: 3400,
      scale: 1,
      radius: 3.0,
      height: 7.0,
      walk: 1.8,
      run: 4.5,
      turn: 1.3,
      keep: 5,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 3.4, 0.1], r: 3.0, a1: turnX([0, 3.4, 0.1], DARUMA_ROCK), mul: 1 },
        // The face in its gold frame (the eyes, the brows and the beard).
        { id: 'face', a: [0, 4.3, -2.2], r: 1.3, a1: turnX([0, 4.3, -2.2], DARUMA_ROCK), mul: 2 },
        // The glowing weight in the round bottom: it faces the front only when the daruma rocks back.
        { id: 'base', a: [0, 0.55, -0.3], r: 0.95, a1: turnX([0, 0.55, -0.3], DARUMA_ROCK), mul: 5.5, weak: true, exposed: true },
      ],
      attacks: [
        // It tips over and rolls at its prey.
        { id: 'roll', kind: 'charge', range: [14, 130], windup: 1.2, active: 2.4, recover: 1.6, cooldown: 6, weight: 4, damage: 46, speed: 15, radius: 3.6, anim: 'roll' },
        // A wobble that knocks into whoever stands beside it.
        { id: 'bump', kind: 'melee', range: [0, 7], windup: 0.8, active: 0.3, recover: 1.1, cooldown: 2.8, weight: 3, damage: 30, reach: 7, arc: 1.3, anim: 'bump' },
        // Rocked far back (the weight bared), then thrown forward onto its face.
        { id: 'topple', kind: 'slam', range: [0, 14], windup: 1.4, active: 0.35, recover: 1.8, cooldown: 6, weight: 4, damage: 44, radius: 7, ahead: 5, pose: 1, anim: 'topple' },
        // Second phase: flat on its face and straight back up — the street shakes.
        { id: 'okiagari', kind: 'slam', range: [0, 18], windup: 1.6, active: 0.4, recover: 2.2, cooldown: 9, weight: 3, damage: 50, radius: 10, ahead: 6, pose: 1, phase: 1, anim: 'okiagari' },
      ],
    },
  ],
};

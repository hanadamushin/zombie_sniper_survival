// B2: 宮城 — 三日月の大鎧武者, a suit of black-lacquered armour as tall as a house, a great golden
// crescent on the front of its helmet, a black mask with no face behind it. It is an archer first:
// it keeps its distance and looses arrows that fly flat and fast — a duel of marksmen across the
// avenue. Close in it draws and cuts in one stroke; it dashes in on whoever hides near. Wounded, it
// looses a fan of arrows. Lacquered plates turn rounds; when it lifts both arms to draw the bow, the
// laced gap under its right arm opens (the weak point).
// Not any real person: no face, no name, no crest but the moon.
// Den: moved 90 m south-west of the government office, out of the great office block it stands in
// (its inside is walkable: the den would be indoors) onto the open street beside it.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: both arms raised to draw the bow (render/tactical/bosses/mikazuki.ts turns `armL` / `armR` the same). */
export const MIKAZUKI_DRAW_L: BoneTurn = { pivot: [-1.3, 5.6, 0], angle: 1.5 };
/** The right hand comes in towards the string (rolled in before it is raised). */
export const MIKAZUKI_DRAW_R: BoneTurn = { pivot: [1.3, 5.6, 0], angle: 1.5, roll: -0.5 };

export const MIKAZUKI: BossDef = {
  id: 'mikazuki',
  pref: 4,
  radius: 250,
  denShift: [-50, 75],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 10 },
  reward: { ears: 200, stock: { metal: 30, parts: 20, medicine: 15, food: 50 }, ammo: 120 },
  bodies: [
    {
      shape: 'mikazuki',
      name: 'mikazuki',
      hp: 3200,
      scale: 1,
      radius: 1.8,
      height: 7.6,
      walk: 2.8,
      run: 8,
      turn: 2.0,
      keep: 26,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 3.6, 0], b: [0, 5.6, 0], r: 1.15, mul: 0.8 },
        { id: 'head', a: [0, 6.55, -0.05], r: 0.6, mul: 2 },
        // Under the right arm: the lacing between the plates, open only while it draws.
        { id: 'waki', a: [1.3, 4.85, -0.15], r: 0.5, mul: 6, weak: true, exposed: true },
        {
          id: 'armL', a: [-1.3, 5.6, 0], b: [-1.4, 3.0, -0.3], r: 0.45, mul: 0.6,
          a1: turnX([-1.3, 5.6, 0], MIKAZUKI_DRAW_L), b1: turnX([-1.4, 3.0, -0.3], MIKAZUKI_DRAW_L),
        },
        {
          id: 'armR', a: [1.3, 5.6, 0], b: [1.4, 3.0, -0.3], r: 0.45, mul: 0.6,
          a1: turnX([1.3, 5.6, 0], MIKAZUKI_DRAW_R), b1: turnX([1.4, 3.0, -0.3], MIKAZUKI_DRAW_R),
        },
        // The bow in the left hand (arrows leave from it); it takes a round like the armour.
        { id: 'bow', a: [-1.45, 2.7, -0.5], r: 0.45, a1: turnX([-1.45, 2.7, -0.5], MIKAZUKI_DRAW_L), mul: 0.3 },
        { id: 'legL', a: [-0.6, 0.3, 0], b: [-0.6, 3.2, 0], r: 0.5, mul: 0.6 },
        { id: 'legR', a: [0.6, 0.3, 0], b: [0.6, 3.2, 0], r: 0.5, mul: 0.6 },
      ],
      attacks: [
        // An arrow, flat and fast, at whoever stands off and shoots.
        { id: 'arrow', kind: 'shot', range: [8, 195], windup: 1.5, active: 0.3, recover: 1.2, cooldown: 4, weight: 4, damage: 30, speed: 80, count: 1, radius: 1.8, pose: 1, from: 'bow', anim: 'bow' },
        // The draw and the cut in one stroke.
        { id: 'iai', kind: 'melee', range: [0, 10], windup: 1.0, active: 0.25, recover: 1.2, cooldown: 3, weight: 4, damage: 38, reach: 10, arc: 1.0, anim: 'iai' },
        // A dash at whoever hides close.
        { id: 'dash', kind: 'charge', range: [20, 60], windup: 0.9, active: 1.6, recover: 1.4, cooldown: 7, weight: 2, damage: 36, speed: 16, radius: 2.6, anim: 'dash' },
        // Second phase: a fan of arrows.
        { id: 'volley', kind: 'shot', range: [8, 180], windup: 1.8, active: 0.5, recover: 1.4, cooldown: 9, weight: 2, damage: 18, speed: 64, count: 5, arc: 0.12, radius: 2.4, pose: 1, phase: 1, from: 'bow', anim: 'bow' },
      ],
    },
  ],
};

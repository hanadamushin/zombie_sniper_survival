// B6: 広島 — 牡蠣殻の巨人, a hunched giant of the oyster beds of the Seto Inland Sea that has walked up
// out of the bay: eight metres of dark, wet hide crusted thick with grey-white oyster shells and
// barnacles, weed hanging from it, the bamboo frame of an oyster raft caught on its back with the
// ropes of shells still hanging from it. On its chest one great oyster: the upper shell lifts and
// the pale flesh and the pearl inside (the weak point) show only while it spits shells or a jet of
// sea water. The crust takes rounds badly (×0.3); below 65 % of its health it breaks away (the data's
// `hpAbove`) and the hide beneath does not. It swings a rope of shells like a flail; spits a spray of
// shell shards; pounds the ground with both fists; wounded, it shoots a single hard jet of sea water.
// Nothing in its look recalls the city's war: no burns, no ruins — a creature of the sea.
// Den: moved 450 m west and 250 m south of the government office, across the Ōta River floodway into
// the streets by the sea: the Atomic Bomb Dome and the Peace Memorial Park are 400 m and more from the
// den, far outside the territory (docs/02_systems_spec.md §12.2).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the upper shell of the oyster on its chest lifts on its hinge (render/tactical/bosses/kaki.ts turns `lid` the same). */
export const KAKI_LID: BoneTurn = { pivot: [0, 5.6, -1.5], angle: 1.8 };
/** The crust breaks away below this share of its health. */
export const KAKI_CRUST = 0.65;

export const KAKI: BossDef = {
  id: 'kaki',
  pref: 34,
  radius: 250,
  denShift: [-450, 250],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'crawler'], onWake: 4, max: 12 },
  reward: { ears: 230, stock: { food: 70, wood: 30, parts: 15, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'kaki',
      name: 'kaki',
      hp: 3400,
      scale: 1,
      radius: 2.4,
      height: 8,
      walk: 1.9,
      run: 5.5,
      turn: 1.3,
      keep: 8,
      offset: [0, 0],
      parts: [
        // The crust over the trunk, then (below KAKI_CRUST) the hide beneath.
        { id: 'crust', a: [0, 3.5, 0.5], b: [0, 5.4, 1.0], r: 2.05, mul: 0.3, hpAbove: KAKI_CRUST },
        { id: 'hide', a: [0, 3.5, 0.5], b: [0, 5.4, 1.0], r: 1.8, mul: 1 },
        { id: 'head', a: [0, 6.6, -0.9], r: 0.75, mul: 1.5 },
        // The pearl in the oyster on its chest: only while the upper shell is lifted.
        { id: 'pearl', a: [0, 4.75, -1.95], r: 0.55, mul: 5.5, weak: true, exposed: true },
        { id: 'lid', a: [0, 4.9, -2.05], a1: turnX([0, 4.9, -2.05], KAKI_LID), r: 0.8, mul: 0.2 },
        { id: 'armL', a: [-2.1, 6.0, 0.2], b: [-2.6, 0.9, -1.0], r: 0.7, mul: 0.4 },
        { id: 'armR', a: [2.1, 6.0, 0.2], b: [2.6, 0.9, -1.0], r: 0.7, mul: 0.4 },
        { id: 'legL', a: [-1.0, 0.4, 0.7], b: [-1.0, 2.6, 0.7], r: 0.65, mul: 0.6 },
        { id: 'legR', a: [1.0, 0.4, 0.7], b: [1.0, 2.6, 0.7], r: 0.65, mul: 0.6 },
      ],
      attacks: [
        // A rope of shells off the raft swung like a flail.
        { id: 'rope', kind: 'melee', range: [0, 17], windup: 1.0, active: 0.45, recover: 1.2, cooldown: 4, weight: 4, damage: 34, reach: 17, arc: 1.2, anim: 'rope' },
        // The shell lifts and a spray of shell shards is spat.
        { id: 'shards', kind: 'shot', range: [8, 130], windup: 1.2, active: 0.4, recover: 1.2, cooldown: 5.5, weight: 4, damage: 15, speed: 48, count: 7, arc: 0.45, radius: 3, pose: 1, from: 'pearl', anim: 'shards' },
        // Both fists into the ground before it.
        { id: 'pound', kind: 'slam', range: [0, 12], windup: 1.0, active: 0.3, recover: 1.3, cooldown: 5, weight: 3, damage: 38, radius: 8, ahead: 4, anim: 'pound' },
        // Second phase: one hard jet of sea water, straight and fast.
        { id: 'jet', kind: 'shot', range: [10, 180], windup: 1.5, active: 0.5, recover: 1.3, cooldown: 6, weight: 3, damage: 40, speed: 70, count: 1, radius: 4, pose: 1, from: 'pearl', phase: 1, anim: 'jet' },
      ],
    },
  ],
};

// B6: 島根 — 八岐の大蛇, the serpent of the old tale of Izumo come out of the reeds of Lake Shinji: a
// coiled body like a low hill, moss and young cedars on its back, eight tails behind and eight necks
// before it, each with a head with eyes as red as ground cherries. At rest the heads lie low before
// it like a fence, and behind them is the red belly where the eight necks join (the weak point): it
// is open to a round that finds a way between the necks, or when the necks rear up to strike or to
// spit. Every eighth of its health it loses one head, neck and all (the data's `hpAbove`): from the
// middle outwards, so the fence before the belly opens as it weakens. It strikes with all its heads
// at once; spits venom; rushes, the coils sliding; wounded, it thrashes its eight tails.
// Den: moved 550 m west of the government office, along the north shore of Lake Shinji past the
// castle town onto the open ground by the water (Gesshō-ji, the castle's temple of the Matsudaira,
// stays far outside the territory). The first den, 350 m west, was over the triangle budget: from
// the shore by the town the lake, the far shore and the big buildings together came to 530,000.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef, BossPartDef } from './types.ts';

/** Pose 1: the necks rear up (render/tactical/bosses/orochi.ts turns its `necks` bone the same). */
export const OROCHI_REAR: BoneTurn = { pivot: [0, 3.0, -2.2], angle: 1.2 };
/** Where each neck leaves the body (x), from its left to its right. */
export const OROCHI_NECKS: readonly number[] = [-2.8, -2.0, -1.2, -0.4, 0.4, 1.2, 2.0, 2.8];
/** The share of its health below which each neck is gone: from the middle outwards; the last (its far right) stays. */
export const OROCHI_CUT: readonly number[] = [1 / 8, 3 / 8, 5 / 8, 7 / 8, 6 / 8, 4 / 8, 2 / 8, 0];
/** Head of neck i at rest (on the ground before it), and the neck's base. */
export const orochiHead = (i: number): [number, number, number] => [Math.round(OROCHI_NECKS[i]! * 1.25 * 100) / 100, 0.95, -5.6];
export const orochiBase = (i: number): [number, number, number] => [OROCHI_NECKS[i]!, 3.0, -2.2];

const rear = (p: readonly [number, number, number]): [number, number, number] => turnX(p, OROCHI_REAR);

function neck(i: number): BossPartDef[] {
  const base = orochiBase(i);
  const head = orochiHead(i);
  const cut = OROCHI_CUT[i]! > 0 ? { hpAbove: OROCHI_CUT[i]! } : {};
  return [
    { id: `neck${i + 1}`, a: base, b: head, a1: rear(base), b1: rear(head), r: 0.48, mul: 1, ...cut },
    { id: `head${i + 1}`, a: head, a1: rear(head), r: 0.72, mul: 1.5, ...cut },
  ];
}

export const OROCHI: BossDef = {
  id: 'orochi',
  pref: 32,
  radius: 250,
  denShift: [-550, 0],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'crawler'], onWake: 4, max: 12 },
  reward: { ears: 240, stock: { food: 40, wood: 40, metal: 20, medicine: 20 }, ammo: 120 },
  bodies: [
    {
      shape: 'orochi',
      name: 'orochi',
      hp: 3400,
      scale: 1,
      radius: 3.2,
      height: 6,
      walk: 2.0,
      run: 6,
      turn: 1.3,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'coils', a: [0, 2.2, 0.6], b: [0, 2.2, 4.4], r: 2.2, mul: 1 },
        // Where the eight necks join: behind the fence of necks (1 m behind them) until they rear or are cut.
        { id: 'belly', a: [0, 1.7, -2.1], r: 0.95, mul: 5, weak: true },
        ...OROCHI_NECKS.flatMap((_, i) => neck(i)),
        { id: 'tails', a: [0, 0.8, 5.0], b: [0, 0.6, 8.5], r: 1.1, mul: 0.6 },
      ],
      attacks: [
        // All the heads rear and strike the street before it.
        { id: 'bites', kind: 'melee', range: [0, 15], windup: 1.1, active: 0.4, recover: 1.3, cooldown: 4, weight: 4, damage: 38, reach: 15, arc: 1.2, pose: 1, anim: 'bites' },
        // The heads rear and spit black venom (from the last head, the one that is never cut).
        { id: 'venom', kind: 'shot', range: [12, 170], windup: 1.3, active: 0.5, recover: 1.3, cooldown: 6, weight: 4, damage: 22, speed: 40, count: 5, arc: 0.3, radius: 4, pose: 1, from: 'head8', anim: 'venom' },
        // The coils slide and it rushes its prey, heads low.
        { id: 'rush', kind: 'charge', range: [16, 140], windup: 1.1, active: 1.6, recover: 1.4, cooldown: 6, weight: 2, damage: 38, speed: 17, radius: 4.5, anim: 'rush' },
        // Second phase: the eight tails thrash all round it.
        { id: 'tails', kind: 'slam', range: [0, 14], windup: 1.2, active: 0.5, recover: 1.4, cooldown: 6, weight: 3, damage: 32, radius: 12, phase: 1, anim: 'tails' },
      ],
    },
  ],
};

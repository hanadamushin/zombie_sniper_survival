// B7: 長崎 — 龍踊りの大龍, the dragon of the autumn festival's dragon dance come alive without its dancers:
// thirty metres of green and gold scales over a pale belly, a red mane, horns and long whiskers, the
// golden jewel it chases held in its jaws. It goes on the poles the dancers held it up by, as a
// centipede on its legs, its long body swung from side to side and rising towards the tail. Lamps are
// set along its back; one burns at a time — the tail's first, then one after another towards the head
// as it is hurt, and last the jewel in its jaws (the weak points: shoot the long body in turn). It
// rears and snaps, sweeps the street with its long body, spits a ball of fire, and chases the jewel
// down the street; wounded, it shakes off the dead that cling to its poles.
// Den: moved 75 m west and 75 m south of the government office across the harbour onto the shore road
// of its west bank, and its territory kept to 200 m: the Peace Park, the hypocentre and Urakami are
// more than 300 m off (the territory and 100 m: the place of remembrance stays out of the fight, as
// Hiroshima's), and Suwa shrine, Sōfuku-ji and Kōfuku-ji over 200 m. Ōura church and the Glover
// House are inside it on the far shore (168 m and 184 m): the den and the shore road it fights on are
// across the water from them.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef, BossPartDef, BVec3 } from './types.ts';

/** Pose 1: the head and neck reared up (render/tactical/bosses/jaodori.ts turns `neck` the same). */
export const JAODORI_REAR: BoneTurn = { pivot: [0, 5.6, 0], angle: 0.5 };
/** Where the long body bends (the neck's root first): the segments run between these, the lamps sit on them. */
export const JAODORI_BENDS: readonly BVec3[] = [[0, 5.6, 0], [-3.6, 6.6, 5], [3.6, 7.6, 10], [-3.6, 8.6, 15], [3.2, 9.6, 20], [0, 10.4, 24.5]];
/**
 * The lamps along its back, on the outside of each bend and above it — each burns while the health is
 * in its band (tail first). The jewel in its jaws is the last band.
 */
export const JAODORI_LAMPS: readonly { at: BVec3; above: number; below: number }[] = [
  { at: [3.9, 10.75, 20], above: 0.8, below: 1 },
  { at: [-4.3, 9.75, 15], above: 0.6, below: 0.8 },
  { at: [4.3, 8.75, 10], above: 0.4, below: 0.6 },
  { at: [-4.3, 7.75, 5], above: 0.2, below: 0.4 },
];
/** The jewel's band. */
export const JAODORI_JEWEL = 0.2;

const rear = (p: readonly [number, number, number]): [number, number, number] => turnX(p, JAODORI_REAR);

const segments: BossPartDef[] = JAODORI_BENDS.slice(0, -1).map((a, i) => ({ id: `seg${i + 1}`, a, b: JAODORI_BENDS[i + 1]!, r: i === 4 ? 0.75 : 1.0, mul: 0.6 }));
/** The poles it walks on, under the bends (wood: a round sinks into them). */
const poles: BossPartDef[] = JAODORI_BENDS.slice(1, 5).map((p, i) => ({ id: `pole${i + 1}`, a: [p[0], 0.3, p[2]], b: [p[0], p[1] - 1.0, p[2]], r: 0.3, mul: 0.3 }));
const lamps: BossPartDef[] = JAODORI_LAMPS.map((l, i) => ({
  id: `lamp${4 - i}`, a: l.at, r: 0.6, mul: 5, weak: true, ...(l.below < 1 ? { hpBelow: l.below } : {}), hpAbove: l.above,
}));

export const JAODORI: BossDef = {
  id: 'jaodori',
  pref: 42,
  radius: 200,
  denShift: [-75, 75],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 230, stock: { food: 50, metal: 30, parts: 25, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'jaodori',
      name: 'jaodori',
      hp: 3300,
      scale: 1,
      radius: 2.2,
      height: 11,
      walk: 2.6,
      run: 7.5,
      turn: 1.4,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'head', a: [0, 5.7, -4.0], a1: rear([0, 5.7, -4.0]), r: 1.3, mul: 2 },
        { id: 'neck', a: [0, 5.5, -2.8], b: [0, 5.6, 0], a1: rear([0, 5.5, -2.8]), r: 1.0, mul: 0.6 },
        // The golden jewel in its jaws: the last of the lights.
        { id: 'jewel', a: [0, 5.0, -5.55], a1: rear([0, 5.0, -5.55]), r: 0.55, mul: 5, weak: true, hpBelow: JAODORI_JEWEL },
        ...segments,
        ...poles,
        ...lamps,
      ],
      attacks: [
        // Reared up and snapping down.
        { id: 'snap', kind: 'melee', range: [0, 10], windup: 0.9, active: 0.3, recover: 1.1, cooldown: 3, weight: 4, damage: 36, reach: 10, arc: 0.7, pose: 1, anim: 'snap' },
        // The long body swung round across the street.
        { id: 'sweep', kind: 'slam', range: [0, 18], windup: 1.3, active: 0.5, recover: 1.4, cooldown: 5.5, weight: 3, damage: 34, radius: 14, anim: 'sweep' },
        // A ball of fire spat from the jaws (the jewel's fire).
        { id: 'fireball', kind: 'shot', range: [14, 170], windup: 1.3, active: 0.4, recover: 1.2, cooldown: 5.5, weight: 3, damage: 34, speed: 28, count: 1, radius: 7, pose: 1, from: 'head', anim: 'fireball' },
        // Chasing the jewel: a long winding run down the street.
        { id: 'chase', kind: 'charge', range: [16, 140], windup: 1.0, active: 2.2, recover: 1.4, cooldown: 6, weight: 3, damage: 40, speed: 15, radius: 3.5, anim: 'chase' },
        // Second phase: it shakes off the dead clinging to its poles.
        { id: 'shake', kind: 'summon', range: [0, 200], windup: 1.4, active: 0.6, recover: 1.0, cooldown: 14, weight: 2, damage: 0, count: 5, phase: 1, anim: 'shake' },
      ],
    },
  ],
};

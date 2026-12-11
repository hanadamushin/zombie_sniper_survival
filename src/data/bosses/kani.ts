// B6: 鳥取 — 因幡の大蟹, a snow crab (松葉蟹) of the Sea of Japan grown to the size of a house and come
// up the river into the town: an orange-brown carapace five metres across, knobbed and spined, a
// cream underside, eight long legs spanning sixteen metres and two heavy claws. It snaps with a claw
// and sweeps both through the street before it; it froths up masses of foam and spits them; it
// scuttles at its prey on its long legs; wounded, it hammers the ground with both claws. Its shell
// turns rounds (×0.35); its eyes on their short stalks (the weak point) stand up while it walks,
// spits and scuttles — and fold down into their sockets the moment it raises its claws to strike.
// Shoot it as it comes, not as it strikes (the other way round from most bosses).
// Den: moved 250 m west and 250 m south of the government office, onto the bank of the Sendai River
// where the town meets the fields (Tottori Tōshō-gū and Ube shrine stay outside the territory).

import { moved, turnX, type BoneTurn } from './pose.ts';
import type { BossDef, BossPartDef } from './types.ts';

/** Pose 1: the eyes fold down and back into the carapace (render/tactical/bosses/kani.ts shifts its eye bones the same). */
export const KANI_FOLD: readonly [number, number, number] = [0, -0.85, 1.15];
/** Pose 1: a claw raised to strike (each claw's bone turns about its shoulder). */
export const KANI_CLAW_L: BoneTurn = { pivot: [-1.6, 2.7, -1.3], angle: 0.8 };
export const KANI_CLAW_R: BoneTurn = { pivot: [1.6, 2.7, -1.3], angle: 0.8 };
/** The eight legs: where each leaves the carapace (x, z); the knee and the tip go out along the same line. */
export const KANI_LEGS: readonly (readonly [number, number])[] = [
  [-1.9, -0.8], [-2.1, 0.0], [-2.0, 0.8], [-1.7, 1.5],
  [1.9, -0.8], [2.1, 0.0], [2.0, 0.8], [1.7, 1.5],
];

function leg(i: number): BossPartDef {
  const [x, z] = KANI_LEGS[i]!;
  const knee: [number, number, number] = [x * 2.4, 4.0, z * 2.2 + (i % 4 === 0 ? -0.6 : 0)];
  return { id: `leg${i + 1}`, a: [x, 3.2, z], b: knee, r: 0.3, mul: 0.5 };
}

const eye = (x: number): BossPartDef => {
  const a: [number, number, number] = [x, 4.35, -1.75];
  return { id: x < 0 ? 'eyeL' : 'eyeR', a, a1: moved(a, KANI_FOLD), r: 0.3, mul: 5, weak: true };
};

const clawL = (p: readonly [number, number, number]): [number, number, number] => turnX(p, KANI_CLAW_L);
const clawR = (p: readonly [number, number, number]): [number, number, number] => turnX(p, KANI_CLAW_R);

export const KANI: BossDef = {
  id: 'kani',
  pref: 31,
  radius: 250,
  denShift: [-250, 250],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['crawler', 'walker'], onWake: 4, max: 12 },
  reward: { ears: 220, stock: { food: 80, metal: 20, parts: 15, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'kani',
      name: 'kani',
      hp: 3300,
      scale: 1,
      radius: 3.0,
      height: 5,
      walk: 2.4,
      run: 7,
      turn: 1.6,
      keep: 6,
      offset: [0, 0],
      parts: [
        // The carapace turns rounds; the soft underside and the mouth parts below it do not.
        { id: 'carapace', a: [-1.5, 3.3, -0.2], b: [1.5, 3.3, -0.2], r: 1.4, mul: 0.35 },
        { id: 'under', a: [0, 2.4, 0.2], r: 1.2, mul: 1 },
        { id: 'mouth', a: [0, 2.75, -1.55], r: 0.5, mul: 1.2 },
        // The eyes on their stalks: up while it walks, folded into the carapace (0.7 m behind its face) when it strikes.
        eye(-0.45),
        eye(0.45),
        { id: 'clawL', a: [-1.8, 2.4, -1.9], b: [-2.0, 1.7, -3.7], a1: clawL([-1.8, 2.4, -1.9]), b1: clawL([-2.0, 1.7, -3.7]), r: 0.6, mul: 0.4 },
        { id: 'clawR', a: [1.8, 2.4, -1.9], b: [2.0, 1.7, -3.7], a1: clawR([1.8, 2.4, -1.9]), b1: clawR([2.0, 1.7, -3.7]), r: 0.6, mul: 0.4 },
        ...KANI_LEGS.map((_, i) => leg(i)),
      ],
      attacks: [
        // A claw raised and snapped shut on what is before it.
        { id: 'snap', kind: 'melee', range: [0, 10], windup: 0.9, active: 0.3, recover: 1.1, cooldown: 3.5, weight: 4, damage: 40, reach: 10, arc: 0.6, pose: 1, anim: 'snap' },
        // Both claws raised and swept through the street.
        { id: 'sweep', kind: 'melee', range: [0, 12], windup: 1.0, active: 0.4, recover: 1.2, cooldown: 5, weight: 3, damage: 30, reach: 12, arc: 1.6, pose: 1, anim: 'sweep' },
        // Masses of foam frothed up and spat (eyes up: the window to shoot them).
        { id: 'froth', kind: 'shot', range: [10, 140], windup: 1.2, active: 0.5, recover: 1.2, cooldown: 6, weight: 3, damage: 18, speed: 38, count: 7, arc: 0.4, radius: 4, from: 'mouth', anim: 'froth' },
        // On its long legs at its prey (eyes up).
        { id: 'scuttle', kind: 'charge', range: [14, 120], windup: 1.0, active: 1.4, recover: 1.3, cooldown: 6, weight: 3, damage: 36, speed: 18, radius: 5, anim: 'scuttle' },
        // Second phase: both claws hammered into the ground before it.
        { id: 'hammer', kind: 'slam', range: [0, 14], windup: 1.1, active: 0.3, recover: 1.4, cooldown: 5, weight: 3, damage: 36, radius: 8, ahead: 5, pose: 1, phase: 1, anim: 'hammer' },
      ],
    },
  ],
};

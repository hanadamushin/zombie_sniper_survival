// B3: 栃木 — 日光の眠り大猫, a carved and painted wooden cat grown to the size of a bus: pale paint gone
// grey, dark patches, peonies carved in relief on its flanks, its eyes shut in thin lines. It fights in
// fits: it pads in fast, lashes out with a paw, pounces from far off — and every so often it simply
// stops, lies down and dozes in the street for a few seconds (the moment to close in or to line up a
// head shot). Wounded, it claws in a frenzy. Its eyes are the weak point: they open, glowing, only as
// it crouches to strike (the paw, the pounce, the frenzy) and are shut the rest of the time.
// Den: moved 150 m west of the government office (a shrine stands 43 m from it), into the blocks on
// the far side of the main street with long views along the roads.

import { moved } from './pose.ts';
import type { BossDef, BVec3 } from './types.ts';

/** Pose 1: crouched to spring, body and head this much lower (render/tactical/bosses/nemuri.ts shifts the `body` bone the same). */
export const NEMURI_CROUCH: BVec3 = [0, -0.6, 0];

export const NEMURI: BossDef = {
  id: 'nemuri',
  pref: 9,
  radius: 250,
  denShift: [-150, 25],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 3, max: 10 },
  reward: { ears: 200, stock: { wood: 40, food: 40, medicine: 20, parts: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'nemuri',
      name: 'nemuri',
      hp: 3200,
      scale: 1,
      radius: 1.9,
      height: 4.4,
      walk: 3,
      run: 11,
      turn: 2.4,
      keep: 4,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.5, -1.6], b: [0, 2.5, 2.4], r: 1.3, a1: moved([0, 2.5, -1.6], NEMURI_CROUCH), b1: moved([0, 2.5, 2.4], NEMURI_CROUCH), mul: 1 },
        { id: 'head', a: [0, 3.2, -3.1], r: 0.9, a1: moved([0, 3.2, -3.1], NEMURI_CROUCH), mul: 2.2 },
        // The eyes, open (and glowing) only as it crouches to strike.
        { id: 'eyes', a: [-0.42, 3.32, -3.78], b: [0.42, 3.32, -3.78], r: 0.3, a1: moved([-0.42, 3.32, -3.78], NEMURI_CROUCH), b1: moved([0.42, 3.32, -3.78], NEMURI_CROUCH), mul: 5, weak: true, exposed: true },
        { id: 'legFL', a: [-0.8, 0.3, -1.6], b: [-0.8, 1.8, -1.6], r: 0.4, mul: 0.6 },
        { id: 'legFR', a: [0.8, 0.3, -1.6], b: [0.8, 1.8, -1.6], r: 0.4, mul: 0.6 },
        { id: 'legBL', a: [-0.8, 0.3, 2.2], b: [-0.8, 1.8, 2.2], r: 0.45, mul: 0.6 },
        { id: 'legBR', a: [0.8, 0.3, 2.2], b: [0.8, 1.8, 2.2], r: 0.45, mul: 0.6 },
      ],
      attacks: [
        // Eyes open, a paw lashed out in front.
        { id: 'paw', kind: 'melee', range: [0, 8], windup: 0.7, active: 0.25, recover: 1.0, cooldown: 2.6, weight: 4, damage: 32, reach: 8, arc: 0.9, pose: 1, anim: 'paw' },
        // Crouched, eyes open, it springs at its prey from far off.
        { id: 'pounce', kind: 'charge', range: [12, 80], windup: 1.0, active: 1.1, recover: 1.4, cooldown: 6, weight: 4, damage: 42, speed: 22, radius: 2.8, pose: 1, anim: 'pounce' },
        // It lies down and dozes a few seconds (no blow: the moment to close in or to aim at the head).
        { id: 'doze', kind: 'melee', range: [0, 60], windup: 0.8, active: 3.5, recover: 0.8, cooldown: 16, weight: 2, damage: 0, reach: 1, arc: 0.1, anim: 'doze' },
        // Second phase: both paws in a frenzy, wide.
        { id: 'frenzy', kind: 'melee', range: [0, 9], windup: 0.6, active: 0.5, recover: 1.0, cooldown: 4, weight: 3, damage: 24, reach: 9, arc: 1.6, pose: 1, phase: 1, anim: 'frenzy' },
      ],
    },
  ],
};

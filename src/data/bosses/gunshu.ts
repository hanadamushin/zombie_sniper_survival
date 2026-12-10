// B3: 東京 — 新宿の群体巨人, the crowd that filled the great crossings on the last day, fused into one
// giant thirteen metres tall: a mass of the dead in suits and coats, arms and heads jutting from it,
// that lurches along the avenues. Bodies peel off it and come running (its summons are its own
// flesh); it tears a clump from itself and hurls it; it sweeps the street with a long arm. Wounded,
// it falls forward onto its prey and gathers itself up again. Where the crowd is knotted together
// three knots glow through the bodies — the middle of the chest and both shoulders (the weak points,
// open at any time but small among the bodies).
// Den: moved 75 m east and 175 m north of the Metropolitan Government Building (at the southern edge
// of the area among the towers, whose blocks give no view), onto the wide crossing north of it.

import type { BossDef, BVec3 } from './types.ts';

/** Shoulders and hands at rest (render/tactical/bosses/gunshu.ts hangs the arms the same way). */
export const GUNSHU_SH_L: BVec3 = [-2.8, 10.2, 0];
export const GUNSHU_SH_R: BVec3 = [2.8, 10.2, 0];
export const GUNSHU_HAND_L: BVec3 = [-3.4, 4.6, -1.4];
export const GUNSHU_HAND_R: BVec3 = [3.4, 4.6, -1.4];

export const GUNSHU: BossDef = {
  id: 'gunshu',
  pref: 13,
  radius: 250,
  denShift: [75, -175],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner', 'walker'], onWake: 6, max: 14 },
  reward: { ears: 240, stock: { food: 60, medicine: 25, parts: 25, metal: 20 }, ammo: 120 },
  bodies: [
    {
      shape: 'gunshu',
      name: 'gunshu',
      hp: 3500,
      scale: 1,
      radius: 2.6,
      height: 13.2,
      walk: 1.6,
      run: 3.6,
      turn: 1.0,
      keep: 14,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 6.5, 0], b: [0, 10.0, 0], r: 2.2, mul: 1 },
        { id: 'head', a: [0, 11.8, -0.2], r: 1.2, mul: 2 },
        // The three knots where the crowd is fused.
        { id: 'knotC', a: [0, 8.4, -2.0], r: 0.7, mul: 4.5, weak: true },
        { id: 'knotL', a: [-1.9, 10.1, -1.05], r: 0.55, mul: 4.5, weak: true },
        { id: 'knotR', a: [1.9, 10.1, -1.05], r: 0.55, mul: 4.5, weak: true },
        { id: 'armL', a: GUNSHU_SH_L, b: GUNSHU_HAND_L, r: 0.8, mul: 0.6 },
        { id: 'armR', a: GUNSHU_SH_R, b: GUNSHU_HAND_R, r: 0.8, mul: 0.6 },
        { id: 'legL', a: [-1.2, 0.5, 0], b: [-1.2, 6.4, 0], r: 1.0, mul: 0.6 },
        { id: 'legR', a: [1.2, 0.5, 0], b: [1.2, 6.4, 0], r: 1.0, mul: 0.6 },
      ],
      attacks: [
        // Bodies peel off it and come running.
        { id: 'shed', kind: 'summon', range: [0, 200], windup: 1.4, active: 0.5, recover: 1.0, cooldown: 10, weight: 3, damage: 0, count: 3, anim: 'shed' },
        // A clump of bodies torn off and hurled.
        { id: 'hurl', kind: 'shot', range: [12, 170], windup: 1.5, active: 0.4, recover: 1.4, cooldown: 5.5, weight: 4, damage: 32, speed: 40, count: 1, radius: 6, from: 'armR', anim: 'hurl' },
        // A long arm swept across the street.
        { id: 'sweep', kind: 'melee', range: [0, 14], windup: 1.1, active: 0.35, recover: 1.3, cooldown: 3.5, weight: 4, damage: 34, reach: 14, arc: 1.3, anim: 'sweep' },
        // Second phase: it falls forward onto its prey and gathers itself up again.
        { id: 'collapse', kind: 'slam', range: [0, 20], windup: 1.6, active: 0.4, recover: 2.4, cooldown: 8, weight: 3, damage: 48, radius: 11, ahead: 7, phase: 1, anim: 'collapse' },
      ],
    },
  ],
};

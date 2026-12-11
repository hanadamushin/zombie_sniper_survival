// B5: 三重 — 伊勢の大海老, a spiny lobster of the Ise coast twelve metres long, come up out of the
// sea into the streets of Tsu: a deep red-brown shell armed with spines, ten walking legs, and two
// great spined antennae longer than its body. It sweeps them across the street before it; rears up
// and drives them forward like two spears; fans its tail and flings sand and stones; and, reared
// up, rasps the bases of its antennae together — the creaking call of a spiny lobster — which
// brings the dead. Wounded it scuttles at its prey. The shell turns most rounds (×0.25–0.5); when
// it rears up the soft mouthparts under its head show (the weak point).
// Den: moved 100 m east and 150 m north of the government office, onto the blocks between the
// office and the shore by the university (Senju-ji and Tsu Kannon both outside the territory).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the front of the body reared up off the ground (render/tactical/bosses/iseebi.ts turns `front` the same). */
export const ISEEBI_REAR: BoneTurn = { pivot: [0, 1.4, 1.2], angle: 0.5 };

const up = (p: readonly [number, number, number]): [number, number, number] => turnX(p, ISEEBI_REAR);

export const ISEEBI: BossDef = {
  id: 'iseebi',
  pref: 24,
  radius: 250,
  denShift: [100, -150],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 220, stock: { food: 70, metal: 20, parts: 15, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'iseebi',
      name: 'iseebi',
      hp: 3300,
      scale: 1,
      radius: 2.2,
      height: 5.5,
      walk: 2.2,
      run: 5.5,
      turn: 1.2,
      keep: 9,
      offset: [0, 0],
      parts: [
        // The carapace: spined armour that turns most rounds.
        { id: 'shell', a: [0, 2.1, -3.0], b: [0, 2.0, 0.6], r: 1.3, a1: up([0, 2.1, -3.0]), b1: up([0, 2.0, 0.6]), mul: 0.35 },
        { id: 'head', a: [0, 2.6, -4.3], r: 0.7, a1: up([0, 2.6, -4.3]), mul: 0.8 },
        // The soft mouthparts under the head: faced forward only when it rears up.
        { id: 'mouth', a: [0, 1.0, -4.6], r: 0.6, a1: up([0, 1.0, -4.6]), mul: 5.5, weak: true, exposed: true },
        { id: 'tail', a: [0, 1.7, 1.4], b: [0, 1.2, 6.2], r: 1.0, mul: 0.4 },
        { id: 'antL', a: [-0.6, 2.4, -4.8], b: [-2.4, 1.2, -14], r: 0.35, a1: up([-0.6, 2.4, -4.8]), b1: up([-2.4, 1.2, -14]), mul: 0.25 },
        { id: 'antR', a: [0.6, 2.4, -4.8], b: [2.4, 1.2, -14], r: 0.35, a1: up([0.6, 2.4, -4.8]), b1: up([2.4, 1.2, -14]), mul: 0.25 },
        { id: 'legsL', a: [-1.7, 0.5, -2.4], b: [-1.7, 0.5, 1.0], r: 0.5, mul: 0.5 },
        { id: 'legsR', a: [1.7, 0.5, -2.4], b: [1.7, 0.5, 1.0], r: 0.5, mul: 0.5 },
      ],
      attacks: [
        // Both antennae swept across the street in front of it.
        { id: 'sweep', kind: 'melee', range: [0, 20], windup: 1.0, active: 0.4, recover: 1.2, cooldown: 4, weight: 4, damage: 30, reach: 20, arc: 1.2, anim: 'sweep' },
        // Reared up, both antennae driven forward like spears: long and narrow.
        { id: 'thrust', kind: 'melee', range: [4, 30], windup: 1.2, active: 0.35, recover: 1.4, cooldown: 6, weight: 3, damage: 40, reach: 32, arc: 0.22, pose: 1, anim: 'thrust' },
        // The tail fanned up over its back flings sand and stones of the shore.
        { id: 'gravel', kind: 'shot', range: [12, 170], windup: 1.3, active: 0.5, recover: 1.3, cooldown: 6, weight: 3, damage: 12, speed: 30, count: 5, arc: 0.3, radius: 3.5, from: 'tail', anim: 'gravel' },
        // Reared up, it rasps its antennae: the creak calls the dead.
        { id: 'rasp', kind: 'summon', range: [0, 220], windup: 1.6, active: 0.8, recover: 1.2, cooldown: 16, weight: 2, damage: 0, count: 3, pose: 1, anim: 'rasp' },
        // Second phase: it scuttles at its prey on its ten legs.
        { id: 'scuttle', kind: 'charge', range: [18, 150], windup: 1.0, active: 2.2, recover: 1.5, cooldown: 7, weight: 3, damage: 40, speed: 15, radius: 3.5, phase: 1, anim: 'scuttle' },
      ],
    },
  ],
};

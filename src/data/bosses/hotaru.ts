// B4: 富山 — 富山湾の大蛍烏賊, the firefly squid of Toyama Bay that rises in spring to glow along the
// shore — tens of thousands of them run together into one squid nine metres tall, its mantle up, its
// arms spread on the street like legs, every arm and the whole skin set with points of blue light.
// It lashes the street with its arms, squirts a blob of ink that bursts wide, jets at its prey; wounded
// it blazes with all its lights and brings every arm down round it. At night it is faster and
// fiercer (BossDef.night). When it lifts its two front arms to lash or to squirt, the beak at the
// centre of the arms shows, glowing (the weak point).
// Den: moved 50 m west and 250 m north of the government office, onto the open blocks by the river
// north of the old castle grounds (long views along the river and the avenue).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the two front arms lifted (render/tactical/bosses/hotaru.ts turns `armL` / `armR` the same). */
export const HOTARU_ARM_L: BoneTurn = { pivot: [-0.6, 2.6, -0.7], angle: 1.6 };
export const HOTARU_ARM_R: BoneTurn = { pivot: [0.6, 2.6, -0.7], angle: 1.6 };

export const HOTARU: BossDef = {
  id: 'hotaru',
  pref: 16,
  radius: 250,
  denShift: [-50, -250],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  night: { speed: 1.25, cooldown: 0.75, damage: 1.25 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { food: 70, medicine: 20, parts: 15, fuel: 20 }, ammo: 120 },
  bodies: [
    {
      shape: 'hotaru',
      name: 'hotaru',
      hp: 3200,
      scale: 1,
      radius: 2.2,
      height: 9.4,
      walk: 2.4,
      run: 6.5,
      turn: 1.6,
      keep: 10,
      offset: [0, 0],
      parts: [
        // The mantle stands up over the head, the fins at its tip.
        { id: 'mantle', a: [0, 4.4, 0.3], b: [0, 8.4, 0.9], r: 1.2, mul: 1 },
        { id: 'head', a: [0, 3.4, 0], r: 1.0, mul: 1.5 },
        // The mass of the arms on the street.
        { id: 'arms', a: [0, 1.4, 0.4], r: 1.4, mul: 0.6 },
        // The beak at the centre of the arms: bare only while the front arms are up.
        { id: 'beak', a: [0, 2.4, -0.75], r: 0.5, mul: 5.5, weak: true, exposed: true },
        {
          id: 'armL', a: [-0.6, 2.6, -0.7], b: [-1.6, 0.3, -3.2], r: 0.4, mul: 0.5,
          a1: turnX([-0.6, 2.6, -0.7], HOTARU_ARM_L), b1: turnX([-1.6, 0.3, -3.2], HOTARU_ARM_L),
        },
        {
          id: 'armR', a: [0.6, 2.6, -0.7], b: [1.6, 0.3, -3.2], r: 0.4, mul: 0.5,
          a1: turnX([0.6, 2.6, -0.7], HOTARU_ARM_R), b1: turnX([1.6, 0.3, -3.2], HOTARU_ARM_R),
        },
      ],
      attacks: [
        // The front arms lifted and brought down across the street.
        { id: 'lash', kind: 'melee', range: [0, 16], windup: 1.0, active: 0.35, recover: 1.3, cooldown: 3.5, weight: 4, damage: 34, reach: 16, arc: 1.1, pose: 1, anim: 'lash' },
        // A blob of ink squirted from under the arms: it bursts wide.
        { id: 'ink', kind: 'shot', range: [12, 160], windup: 1.3, active: 0.4, recover: 1.4, cooldown: 6, weight: 3, damage: 18, speed: 32, count: 1, radius: 7, pose: 1, from: 'beak', anim: 'ink' },
        // A jet along the street at its prey.
        { id: 'jet', kind: 'charge', range: [16, 110], windup: 1.2, active: 1.0, recover: 1.6, cooldown: 7, weight: 2, damage: 32, speed: 22, radius: 3, anim: 'jet' },
        // Second phase: every light blazes and every arm comes down round it.
        { id: 'flare', kind: 'slam', range: [0, 24], windup: 1.5, active: 0.4, recover: 1.8, cooldown: 8, weight: 3, damage: 30, radius: 14, pose: 1, phase: 1, anim: 'flare' },
      ],
    },
  ],
};

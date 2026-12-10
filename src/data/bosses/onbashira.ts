// B4: 長野 — 信濃の御柱巨人, a hunched mountain giant ten metres tall in rough hemp and straw, a
// rope belt, bare arms like roots, dragging a great fir log stripped of its bark and bound with
// straw ropes — the kind the mountain towns of Shinano drag down the slopes for their festival every
// sixth year. It swings the log flat across the street; it lifts it overhead and brings it down
// ahead; it runs at its prey with the log levelled like a ram. Wounded it whirls the log overhead
// and flings the clods of earth caught in its roots. When it lifts the log overhead its head goes
// back and the throat under its beard shows (the weak point).
// No shrine, no rite: a giant and a log. Its den keeps the territory clear of the great temple of
// the city (Zenkoji: 368 m from the den).
// Den: moved 25 m east and 250 m south of the government office, onto the blocks by the river south
// of the office (Zenkoji 172 m from the first choice was inside the territory).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the arms and the log lifted overhead (render/tactical/bosses/onbashira.ts turns `arms` the same). */
export const ONBASHIRA_LIFT: BoneTurn = { pivot: [0, 7.8, 0.2], angle: 2.4 };
/** Pose 1: the head thrown back (the `head` bone). */
export const ONBASHIRA_HEAD: BoneTurn = { pivot: [0, 8.6, 0.1], angle: 0.5 };

const lift = (p: readonly [number, number, number]): [number, number, number] => turnX(p, ONBASHIRA_LIFT);

export const ONBASHIRA: BossDef = {
  id: 'onbashira',
  pref: 20,
  radius: 250,
  denShift: [25, 250],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'brute'], onWake: 4, max: 10 },
  reward: { ears: 200, stock: { wood: 60, food: 50, parts: 15, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'onbashira',
      name: 'onbashira',
      hp: 3400,
      scale: 1,
      radius: 2.0,
      height: 9.8,
      walk: 2.2,
      run: 5.5,
      turn: 1.3,
      keep: 8,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 4.0, 0.3], b: [0, 7.3, 0.3], r: 1.4, mul: 1 },
        { id: 'head', a: [0, 9.1, -0.3], r: 0.75, a1: turnX([0, 9.1, -0.3], ONBASHIRA_HEAD), mul: 2 },
        // The throat under the beard: bare only while the head is back.
        { id: 'throat', a: [0, 8.3, -0.75], r: 0.45, mul: 5.5, weak: true, exposed: true },
        { id: 'armL', a: [-1.5, 7.6, 0.2], b: [-1.3, 4.6, -1.5], r: 0.5, a1: lift([-1.5, 7.6, 0.2]), b1: lift([-1.3, 4.6, -1.5]), mul: 0.5 },
        { id: 'armR', a: [1.5, 7.6, 0.2], b: [1.3, 4.6, -1.5], r: 0.5, a1: lift([1.5, 7.6, 0.2]), b1: lift([1.3, 4.6, -1.5]), mul: 0.5 },
        // The log, held across in both hands: wood takes most of a round. The root end (right) carries the clods.
        { id: 'logL', a: [0, 4.5, -1.7], b: [-6, 4.5, -1.7], r: 0.6, a1: lift([0, 4.5, -1.7]), b1: lift([-6, 4.5, -1.7]), mul: 0.3 },
        { id: 'logR', a: [0.4, 4.5, -1.7], b: [6, 4.5, -1.7], r: 0.6, a1: lift([0.4, 4.5, -1.7]), b1: lift([6, 4.5, -1.7]), mul: 0.3 },
        { id: 'legL', a: [-0.8, 0.3, 0.3], b: [-0.8, 4.0, 0.3], r: 0.6, mul: 0.6 },
        { id: 'legR', a: [0.8, 0.3, 0.3], b: [0.8, 4.0, 0.3], r: 0.6, mul: 0.6 },
      ],
      attacks: [
        // The log swung flat across the street.
        { id: 'swing', kind: 'melee', range: [0, 18], windup: 1.2, active: 0.4, recover: 1.4, cooldown: 4, weight: 4, damage: 40, reach: 18, arc: 1.5, anim: 'swing' },
        // Lifted overhead and brought down ahead of it.
        { id: 'drop', kind: 'slam', range: [0, 22], windup: 1.5, active: 0.4, recover: 1.6, cooldown: 5, weight: 4, damage: 46, radius: 7, ahead: 7, pose: 1, anim: 'drop' },
        // The log levelled like a ram, at a run.
        { id: 'ram', kind: 'charge', range: [20, 140], windup: 1.1, active: 2.2, recover: 1.6, cooldown: 7, weight: 3, damage: 40, speed: 15, radius: 3.5, anim: 'ram' },
        // Second phase: whirled overhead, the clods of its roots flung far.
        { id: 'clods', kind: 'shot', range: [14, 160], windup: 1.6, active: 0.5, recover: 1.5, cooldown: 6, weight: 3, damage: 22, speed: 34, count: 3, arc: 0.12, radius: 5, pose: 1, from: 'logR', phase: 1, anim: 'clods' },
      ],
    },
  ],
};

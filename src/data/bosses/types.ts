// B1: the shape of a prefecture boss's data (docs/bosses_guide.md). One file per boss under
// src/data/bosses/<id>.ts, listed in ./index.ts by prefecture. The behaviour is generic
// (sim/tactical/boss.ts): a boss is the attacks and parts below; its look is a shape module
// (render/tactical/bosses/<shape>.ts) drawn around the same points.
//
// Local frame of a body (the model space of its shape): x to its right, y up, z backwards — the
// front faces -z, like every model of the game. Metres, before `scale`.

import type { ResourceId, ZombieKind } from '../../core/types.ts';

export type BVec3 = readonly [number, number, number];

/**
 * A hit shape: a sphere at `a` (radius `r`), or a capsule from `a` to `b`. `a1` / `b1` are where it is
 * at pose 1 (reared up, mouth open — the body's `pose`, eased 0..1): the sim lerps between the two,
 * the renderer bends its bones the same way.
 */
export interface BossPartDef {
  /** Short name (events, the HUD's hit mark, tests). */
  id: string;
  a: BVec3;
  b?: BVec3;
  r: number;
  a1?: BVec3;
  b1?: BVec3;
  /** Damage multiplier of a hit here (× BOSS.hitBase × the weapon's damage). */
  mul: number;
  /** A weak point: a hit staggers the body (BOSS.weakFlinch) and the HUD marks it. */
  weak?: boolean;
  /** Only there to be hit at pose ≥ 0.5 (the chest of a bear that stands up, the inside of an open mouth). */
  exposed?: boolean;
  /**
   * B3: only there to be hit in this phase of the body — 0: until it enters its second phase (a shell
   * that breaks off at half health), 1: from then on (what the broken shell laid bare). Absent: always.
   */
  inPhase?: 0 | 1;
  /**
   * B6: only there to be hit while the body's health is above this share of its maximum (0..1) — what
   * falls off bit by bit as it is hurt (Shimane's eight-headed serpent loses its heads one by one, the
   * oyster crust of Hiroshima's giant breaks off). The shape hides it at the same share. Absent: always.
   */
  hpAbove?: number;
  /**
   * B7: only there to be hit while the body's health is at or below this share of its maximum (0..1).
   * With `hpAbove` it makes a band: Nagasaki's dragon lights one lamp of its long body after another,
   * from the tail to the jewel in its jaws, as it is hurt. The shape lights it at the same share.
   * Absent: always.
   */
  hpBelow?: number;
}

/**
 * One attack. Chosen when the target is within `range` (m) and its cooldown is over, weighted by
 * `weight`. windup → active → recover (seconds); the pose eases to `pose` during the windup.
 *   charge  rushes along the line to the target at `speed` for `active` s; hurts what it runs into (`radius`)
 *   melee   a blow in front: what is within `reach` and the half-angle `arc` (radians)
 *   slam    the ground shakes: everything within `radius` of the body (or of `ahead` m in front of it)
 *   shot    throws / spits `count` projectiles at the target (speed, splash `radius`, spread `arc`)
 *   grab    a long arm snatches the target within `reach` and drags it `pull` m closer
 *   summon  calls `count` zombies (BossDef.minions.kinds) that come for the target
 */
export interface BossAttackDef {
  id: string;
  kind: 'charge' | 'melee' | 'slam' | 'shot' | 'grab' | 'summon';
  range: readonly [number, number];
  windup: number;
  active: number;
  recover: number;
  cooldown: number;
  weight: number;
  damage: number;
  reach?: number;
  arc?: number;
  radius?: number;
  ahead?: number;
  speed?: number;
  count?: number;
  pull?: number;
  /** Pose during the windup and the blow (0 normal, 1 reared / mouth open). */
  pose?: number;
  /** Only from this phase on (0: from the start, 1: below BossDef.phaseAt of the health). */
  phase?: 0 | 1;
  /** B2: `shot` — the part its projectiles leave from (default: the part `mouth`, else `head`). */
  from?: string;
  /** The animation the shape plays (render/tactical/bosses: 'charge', 'swipe', 'slam', 'spit', 'whip', 'grab', 'roar', 'bite'). */
  anim: string;
}

/** One body (a boss is one or two of them: Okinawa's pair). */
export interface BossBodyDef {
  /** Shape module (render/tactical/bosses/<shape>.ts) and the name key of the bar (ui/i18n/ja.ts `boss.<name>`). */
  shape: string;
  name: string;
  /** Health of the body in a room of one (MP: × BALANCE.multiplayer.byPlayers.bossHp). */
  hp: number;
  /** Size factor applied to the parts and the shape. */
  scale: number;
  /** Collision radius against buildings (m, scaled), height of the body (for the broad phase). */
  radius: number;
  height: number;
  /** Walking and chasing speed (m/s); turning (rad/s). */
  walk: number;
  run: number;
  turn: number;
  /** Distance it likes to keep from its target (m): a biter comes close, a spitter stays off. */
  keep: number;
  /** Where it lies in the den, from the den's middle (m; the second of a pair beside the first). */
  offset: readonly [number, number];
  parts: readonly BossPartDef[];
  attacks: readonly BossAttackDef[];
}

export interface BossDef {
  id: string;
  /** JIS prefecture code (1..47) — its lair is that prefecture's government office (./lairs.ts). */
  pref: number;
  bodies: readonly BossBodyDef[];
  /** Territory: the radius round the den (m). A player inside wakes it; it never leaves it. */
  radius: number;
  /**
   * Where the den is sought, moved from the government office (m, x east / z south) — for a capital
   * whose office stands where nobody can fight (a river, a dense block): docs/bosses_guide.md §2.5.
   */
  denShift?: readonly [number, number];
  /** Below this share of its health a body enters its second phase (faster, more attacks). */
  phaseAt: number;
  /** Second phase: speed and cooldown factors. */
  phase2: { speed: number; cooldown: number; damage: number };
  /** A pair: when one falls the other is enraged (these factors on top). Absent: a single body. */
  enrage?: { speed: number; cooldown: number; damage: number };
  /**
   * B4: at night (core/time `isNight`) these factors on top — a boss that is stronger in the dark
   * (Toyama's glowing squid). Absent: the same by day and by night.
   */
  night?: { speed: number; cooldown: number; damage: number };
  /** Zombies about the boss: called on waking and by `summon` attacks (at most `max` of its own at once). */
  minions: { kinds: readonly ZombieKind[]; onWake: number; max: number };
  /** What the colony gets when it falls (into the stores), and the rounds the revival base starts with. */
  reward: { ears: number; stock: Partial<Record<ResourceId, number>>; ammo: number };
}

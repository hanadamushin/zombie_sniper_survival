// Headless playthrough bots (09 balance). A bot plays a whole game through the simulation's own
// commands, one tick per game minute, without the tactical map:
//   - the colony, construction, research, raids, the world and its infection are the real systems;
//   - the player's rifle is a statistical model (`Skill`): engagements per game hour, hit and
//     head-shot rates, ears picked up, a risk of dying that grows with the danger of the cell;
//   - raids are fought by the game's own battle in numbers (sim/build/raids.ts resolveAway), which
//     the modelled player joins through `awayPlayer.gun`;
//   - MP4: a multiplayer game (`Policy.players`) seats the other players as real bodies of the host's
//     sim (`state.players`, `state.mp`): each of them hunts, searches and defends with the same model
//     (in turn, with `state.player` swapped), journeys are proposed and agreed by everyone, and the
//     sim's own multiplayer rules apply (hire cost, returns from a fall, the knobs by player count).
// A bot keeps no memory of its own: everything it decides follows from the GameState (its few
// notes live in state.flags under `bot.*`, its dice in the `bot` random stream), so a game that
// is saved, loaded and continued must come out exactly like one played in one go.

import { chance, rand, stream } from '../../src/core/rng.ts';
import type { GameEvent } from '../../src/core/events.ts';
import { emptyInputFrame, type CellId, type GameState, type JobId, type Outpost, type ResourceId, type StaticGrid, type Survivor, type TechCategory } from '../../src/core/types.ts';
import { BALANCE } from '../../src/data/balance.ts';
import { BUILD, BUILDINGS, footprint } from '../../src/data/buildings.ts';
import { COLONY, EXPEDITION_WEAPONS, LOOT_TABLE, SUPPLY_IDS, type SupplyId } from '../../src/data/colony.ts';
import { TECHS } from '../../src/data/techs.ts';
import { ZOMBIES } from '../../src/data/zombies.ts';
import { COMPANION } from '../../src/data/companions.ts';
import { issuedWeapons } from '../../src/sim/colony/companions.ts';
import { WEAPONS } from '../../src/data/weapons.ts';
import { companionGun, companionsOf, usesRounds } from '../../src/sim/tactical/companions.ts';
import { toAbsMinutes } from '../../src/core/time.ts';
import { cacheAmmo } from '../../src/gen/caches.ts';
import { mapSeedFor } from '../../src/gen/index.ts';
import { placeBlueprint, placementError } from '../../src/sim/build/blueprints.ts';
import { fellTree, syncGround, treesIn } from '../../src/sim/build/ground.ts';
import { areaParams } from '../../src/sim/tactical/area.ts';
import { generateTacticalMap, type TacticalMap } from '../../src/gen/index.ts';
import { awayPlayer, hordeThreshold } from '../../src/sim/build/raids.ts';
import { bedsTotal, isBuilt, isRuin, isUnlocked, plotInfo } from '../../src/sim/build/structures.ts';
import { foodNeedPerDay, supplyDailyEars, supplyLot, supplyOpen, supplyPrice } from '../../src/sim/colony/economy.ts';
import { canSweepWith, expeditionAmmo, expeditionPlan, expeditionTargets, weaponAvailable } from '../../src/sim/colony/expeditions.ts';
import { aptitude } from '../../src/sim/colony/jobs.ts';
import { lootYield } from '../../src/sim/colony/loot.ts';
import { ctxNow, playerAmmoMax } from '../../src/sim/colony/stock.ts';
import { addCandidates, hideoutGroup, homePopulation, isFit, populationCap, signingFee, statSum } from '../../src/sim/colony/survivors.ts';
import { createSim, SYSTEMS, type Sim } from '../../src/sim/index.ts';
import { startError } from '../../src/sim/research/index.ts';
import { techDone } from '../../src/sim/research/modifiers.ts';
import { victoryProgress } from '../../src/sim/research/victory.ts';
import { byPlayers, others, withPlayer } from '../../src/sim/tactical/party.ts';
import { newPeer } from '../../src/sim/tactical/peers.ts';
import { weaponOf } from '../../src/sim/tactical/weapon.ts';
import { cellTactical, dangerOf, isCleared, kindMix, removeZombies } from '../../src/sim/world/derive.ts';
import { cellDistance, cellsWithin } from '../../src/sim/world/grid.ts';
import { foundError } from '../../src/sim/world/outposts.ts';
import { facilityError, outpostFoodDays } from '../../src/sim/world/autonomy.ts';
import { garrisonOf, inbound, outpostCap, outpostRoom, watchRange } from '../../src/sim/world/garrison.ts';
import { FACILITY_IDS, type FacilityId, type OutpostRole } from '../../src/data/outposts.ts';
import { findRoute } from '../../src/sim/world/travel.ts';
import { isStation } from '../../src/sim/world/outposts.ts';
import { cannotDrive, fuelAfter, fuelToPump, jeepHere, pourFuel, useJeep } from '../../src/sim/world/jeep.ts';
import { addRescued, followers, waitingCells, waitingIn } from '../../src/sim/colony/rescue.ts';
import { BOSS, BOSS_BY_PREF, BOSS_LAIRS, BOSSES, type BossDef } from '../../src/data/bosses/index.ts';
import { CONQUEST_NEED } from '../../src/sim/research/victory.ts';
import { bossDefeated, isBeaten } from '../../src/sim/world/conquest.ts';

/** How well the modelled player shoots. One game hour is one real minute at x1. */
export interface Skill {
  /** Zombies taken on per game hour of hunting when the area is full of them. */
  perHour: number;
  /** Chance that a round hits, and that a hit is a head shot. */
  hit: number;
  head: number;
  /** Rounds spent on one zombie before giving up on it. */
  maxShots: number;
  /** Share of the bodies whose ears are picked up. */
  collect: number;
  /** Chance per hunting hour of being killed in a cell of danger 1. */
  risk: number;
  /** Shoots the pouch empty by day instead of keeping rounds for the night. */
  wasteful?: boolean;
}

export const SKILLS = {
  /** Takes the time to aim: few rounds, most of them in the head. */
  careful: { perHour: 4, hit: 0.8, head: 0.6, maxShots: 3, collect: 0.85, risk: 0.012 },
  average: { perHour: 5, hit: 0.65, head: 0.4, maxShots: 4, collect: 0.8, risk: 0.02 },
  /** Fires at whatever moves. */
  sloppy: { perHour: 7, hit: 0.4, head: 0.2, maxShots: 6, collect: 0.6, risk: 0.035, wasteful: true },
  expert: { perHour: 7, hit: 0.88, head: 0.75, maxShots: 3, collect: 0.9, risk: 0.008 },
} as const satisfies Record<string, Skill>;

export type Branch = 'a' | 'b';
export type BranchId = 'F4' | 'F7' | 'W5' | 'W6' | 'A4' | 'A6' | 'C4' | 'C6';

export interface Policy {
  id: string;
  skill: Skill;
  /** Game hours a day spent shooting, and buildings searched a day. */
  huntHours: number;
  searchPerDay: number;
  /** People wanted on game day d (0 = the first day). */
  pop(d: number): number;
  /** Shares of the people by job; what is left goes scavenging. */
  jobs: { farming: number; construction: number; research: number; defense: number; crafting: number };
  /** Fence round the headquarters from this day on (-1: never), the outer ring, towers, a moat. */
  keepDay: number;
  outerDay: number;
  towers: number;
  /** Scavenging parties of this size (0: none) and the danger they accept. */
  party: number;
  partyDanger: number;
  /** Outposts wanted on day d; hunting trips to the neighbours when the home cell runs dry. */
  outposts(d: number): number;
  roam: boolean;
  research: boolean;
  branch: Record<BranchId, Branch>;
  /** Does next to nothing (the neglect bot): no building, no research, no orders after the first hires. */
  idle?: boolean;
  /** C1: companions taken along on the hunt (0-4; at least three people always stay at home). */
  companions?: number;
  /**
   * E1: sweep parties — one at a time, sent to the next outpost site (Z up to `maxZ`) a few days
   * before the outpost is wanted, so that the player finds it cleared — once the colony has
   * `minPeople` (a sweep loses people). Absent: scavenging only.
   */
  sweep?: { maxZ: number; leadDays: number; minPeople: number };
  /**
   * G1: grows its outposts — every morning posts people from home until each outpost holds
   * `residents(d)` (or what it houses), keeping `minHome` at home, and goes to an outpost to raise
   * its tier, set its work and its build order and hire whoever waits nearby: the first time, when an
   * upgrade can be paid for, and every `visitEvery` days (0: never goes). People wanted (`pop`) are
   * the home's; the residents are hired on top, with a week of wages in the box. Only who is beyond
   * `homeShare` of the home's people (and `minHome`) is posted. From day `until` on the outposts are
   * left alone (the neglect test). Absent: the founding guard only.
   */
  grow?: { residents(d: number): number; homeShare: number; minHome: number; visitEvery: number; until?: number };
  /** MP4: players in the room (2-4; the others play like the host). Absent: single-player. */
  players?: number;
  /**
   * V1: uses the jeep — drives whenever it stands where the party is, the fuel reaches and everyone
   * has a seat (walks otherwise), and drives out for the people it had to leave behind. Absent: walks
   * everywhere; the people it brings home on foot are let off at the jeep standing there (E), those
   * it walks to an outpost stay under its protection until it is home again.
   */
  jeep?: boolean;
  /** B1: never goes after a prefecture boss (the founding cannot be reached then). */
  noBosses?: boolean;
}

export const BRANCH_A: Record<BranchId, Branch> = { F4: 'a', F7: 'a', W5: 'a', W6: 'a', A4: 'a', A6: 'a', C4: 'a', C6: 'a' };

const B = (p: Policy, id: BranchId): string => `${id}${p.branch[id]}`;
/**
 * Research order: within an era the list is worked through per category, the goal is C9 (the only one every branch can reach).
 * P1: science is no longer a branch: both sides are taken (infectious diseases, then engineering, at each step), the strongest case.
 */
function techOrder(p: Policy): string[] {
  return [
    'A1', 'F1', 'C1', 'W1', 'S1', 'F2', 'A2', 'W2', 'C2', 'S2',
    // T1: the cheap nodes added to the survival era (ten of the era open the next one now).
    'A10', 'F10', 'C11', 'W11', 'S11', 'A11', 'F11', 'C10', 'W10', 'S10',
    'S3', 'C3', B(p, 'C4'), 'F3', 'A3', 'W4', 'S4', 'W3',
    // T1: the settlement era's new nodes come before its dear branches (twelve of the era open the next one);
    // the society branch stays early: the goal's line (C7) needs it.
    'A12', 'C13', 'F12', 'W12', 'S15', 'A13', 'C14', 'F15', 'W16', 'S12', 'A15', 'C20', 'F18', 'W13', 'S14',
    'A14', 'C12', 'F14', 'W15', 'S13', 'A19', 'C15', 'F13', 'W14', 'S16',
    B(p, 'A4'), 'S5a', 'S5b', B(p, 'F4'), B(p, 'W5'),
    'C5', 'F5', 'A5', 'C7', B(p, 'C6'), 'S6a', 'S6b', B(p, 'A6'), B(p, 'F7'), B(p, 'W6'),
    'C8', 'C9', 'W7', 'S7a', 'S7b', p.branch.F4 === 'a' ? 'F6a' : 'F6b', 'A7', 'S8', 'F8', 'W8', 'A8', 'F9', 'S9', 'W9',
    // T1: the rebuilding era's new nodes, after the goal's line in each category.
    'C17', 'C19', 'C18', 'C16', 'F19', 'F17', 'F16', 'F20', 'A17', 'A18', 'A16', 'A20', 'S20', 'S17', 'S18', 'S19', 'W17', 'W19', 'W18', 'W20',
  ];
}

export interface Milestones {
  firstHire: number | null;
  /** First raid that broke something or killed someone, and the first night the headquarters itself was damaged. */
  firstLoss: number | null;
  firstHqHit: number | null;
  era: (number | null)[];
  victory: number | null;
  defeat: number | null;
  defeatReason: string;
  /** Days on which the player stood without a round at some hour of the hunt. */
  dryDays: number;
  firstDry: number | null;
  playerDeaths: number;
  raids: number;
  hordes: number;
  wallsLost: number;
  dead: number;
  deserted: number;
  outpostsLost: number;
  inflow: number;
  /** C1: companions killed (bitten to death) and the zombies they shot. */
  mateDead: number;
  mateKills: number;
  /** E1: sweep parties sent and back, the zombies they put down, people lost on them, the day of the first outpost. */
  sweeps?: number;
  sweepKills?: number;
  sweepDead?: number;
  firstOutpost?: number | null;
  /** G1: residents who gave up on a hungry outpost; outposts that fell but stood (a ruin left). */
  withdrew?: number;
  outpostFalls?: number;
  /** V1: journeys by jeep and on foot, the fuel the jeep burnt; people taken under protection, of them made candidates, left behind (no seat / the player fell) and lost (gone back into hiding). */
  drives?: number;
  walks?: number;
  jeepFuel?: number;
  rescued?: number;
  delivered?: number;
  leftBehind?: number;
  rescuedLost?: number;
  /** B1: boss trips set out, fights won, fights given up (rounds ran out: it healed), the player killed by a boss; the day of each conquest. */
  bossTrips?: number;
  bossWins?: number;
  bossFled?: number;
  bossDeaths?: number;
  /** P2: trees the bot felled to make room for a building, and the wood that went to the stores. */
  felled: number;
  felledWood: number;
  conquests?: number[];
}

export interface Game {
  state: GameState;
  sim: Sim;
  grid: StaticGrid;
  policy: Policy;
  m: Milestones;
  rows: Record<string, number | string>[];
  /** Ears earned by the rifle per day (for the income curve), kills per day. */
  today: { ears: number; kills: number; shots: number; dry: boolean; mateKills: number };
}

const START = BALANCE.time.startDay;
const idle = emptyInputFrame();
const dayOf = (state: GameState): number => state.time.day - START;
const flag = (state: GameState, key: string): number => Number(state.flags[`bot.${key}`] ?? 0);
const setFlag = (state: GameState, key: string, v: number): void => {
  if (v === 0) delete state.flags[`bot.${key}`];
  else state.flags[`bot.${key}`] = v;
};

/**
 * MP4: a room of `n` players: the host's body is `state.player` (room id 1), the others are seated as
 * the network layer would seat them (tactical/peers.ts mpSetup / mpPeer; the tactical system with those
 * commands does not run headless), all asking for the same speed.
 */
export function seatPlayers(state: GameState, n: number): void {
  const speed = state.time.speed === 0 ? 1 : state.time.speed;
  state.player.id = 1;
  state.player.name = 'P1';
  state.players = {};
  state.mp = { host: 1, members: { '1': { name: 'P1' } }, speeds: { '1': speed }, proposal: null, nextProposal: 1 };
  for (let id = 2; id <= n; id++) {
    const p = newPeer(state, id, `P${id}`);
    p.cell = state.player.cell;
    state.players[String(id)] = p;
    state.mp.members[String(id)] = { name: `P${id}` };
    state.mp.speeds[String(id)] = speed;
  }
}

/** The headless system list: everything but the tactical layer. */
export const HEADLESS = SYSTEMS.filter((s) => s.id !== 'tactical');

export function attach(state: GameState, grid: StaticGrid, policy: Policy): Game {
  const sim = createSim({ grid, systems: HEADLESS, warn: () => {} });
  const g: Game = {
    state, sim, grid, policy, rows: [],
    m: { firstHire: null, firstLoss: null, firstHqHit: null, era: [0, null, null, null], victory: null, defeat: null, defeatReason: '', dryDays: 0, firstDry: null, playerDeaths: 0, raids: 0, hordes: 0, wallsLost: 0, dead: 0, deserted: 0, outpostsLost: 0, inflow: 0, mateDead: 0, mateKills: 0, sweeps: 0, sweepKills: 0, sweepDead: 0, firstOutpost: null, withdrew: 0, outpostFalls: 0, drives: 0, walks: 0, jeepFuel: 0, rescued: 0, delivered: 0, leftBehind: 0, rescuedLost: 0, bossTrips: 0, bossWins: 0, bossFled: 0, bossDeaths: 0, conquests: [], felled: 0, felledWood: 0 },
    today: { ears: 0, kills: 0, shots: 0, dry: false, mateKills: 0 },
  };
  sim.events.onAny((e: GameEvent) => onEvent(g, e));
  return g;
}

function onEvent(g: Game, e: GameEvent): void {
  const m = g.m;
  const d = dayOf(g.state);
  switch (e.type) {
    case 'survivorHired': m.firstHire ??= d; break;
    case 'raidEnded': {
      m.raids++;
      if (e.kind === 'horde') m.hordes++;
      const r = g.state.build.lastRaid;
      if (r) {
        m.wallsLost += r.wallsLost;
        if (r.wallsLost > 0 || r.dead > 0) m.firstLoss ??= d;
      }
      break;
    }
    case 'structureDamaged': if (g.state.build.structures.find((s) => s.id === e.id)?.def === 'hq') m.firstHqHit ??= d; break;
    case 'survivorDied': m.dead++; if (e.cause === 'bitten') m.mateDead++; break;
    case 'survivorLeft': if (e.reason === 'deserted') m.deserted++; break;
    case 'eraAdvanced': m.era[e.era] = d; break;
    case 'victory': m.victory = d; break;
    case 'defeat': m.defeat = d; m.defeatReason = e.reason; break;
    case 'outpostLost':
      if (e.ruin) m.outpostFalls = (m.outpostFalls ?? 0) + 1;
      else m.outpostsLost++;
      break;
    case 'outpostWithdrew': m.withdrew = (m.withdrew ?? 0) + e.n; break;
    case 'infectionStepped': m.inflow += e.homeInflow; break;
    case 'playerRevived': m.playerDeaths++; break;
    case 'expeditionReturned':
      if (e.purpose === 'sweep') {
        m.sweeps = (m.sweeps ?? 0) + 1;
        m.sweepKills = (m.sweepKills ?? 0) + (e.kills ?? 0);
        m.sweepDead = (m.sweepDead ?? 0) + e.lost.length;
      }
      break;
    case 'outpostFounded': m.firstOutpost ??= d; break;
    case 'rescued': m.rescued = (m.rescued ?? 0) + 1; break;
    case 'rescuedLeft': m.leftBehind = (m.leftBehind ?? 0) + e.n; break;
    case 'rescuedLost': m.rescuedLost = (m.rescuedLost ?? 0) + 1; break;
    case 'prefConquered': (m.conquests ??= []).push(d); break;
  }
}

// ---------------------------------------------------------------------------------------------
// The player's rifle
// ---------------------------------------------------------------------------------------------

/** Zombies on the map before the hunt gets slower for want of targets. */
const FULL_MAP = 150;
/** Seconds of an engagement that are not the bolt (finding, aiming); in a raid they walk straight at the muzzle. */
const AIM_SECONDS = 6;
const RAID_AIM_SECONDS = 3;
/** Rounds a player who thinks ahead keeps for the night instead of spending them on the day's hunt. */
const NIGHT_RESERVE = 25;

function shotsPerZombie(g: Game, brute: boolean): { shots: number; killed: boolean } {
  const { state, policy } = g;
  const rng = stream(state, 'bot');
  const w = weaponOf(state);
  const def = brute ? ZOMBIES.brute : ZOMBIES.walker;
  let hp = def.hp;
  let shots = 0;
  while (shots < policy.skill.maxShots * (brute ? 3 : 1)) {
    shots++;
    if (!chance(rng, policy.skill.hit)) continue;
    hp -= chance(rng, policy.skill.head) ? def.head * w.damageMul : def.torso * w.damageMul * w.torsoMul;
    if (hp <= 0) return { shots, killed: true };
  }
  return { shots, killed: false };
}

function carried(state: GameState): number {
  return state.player.inv.ammo ?? 0;
}

/** Take what fits from a cache of the cell the player is in. Returns the rounds taken. */
function takeCache(g: Game): number {
  const { state, grid } = g;
  const cell = state.player.cell;
  const info = grid.cells[cell];
  if (!info) return 0;
  const all = cacheAmmo(mapSeedFor(state.seed, cell), info.land);
  const taken = ((state.world.cacheTaken ??= {})[String(cell)] ??= []);
  for (let i = 0; i < all.length; i++) {
    while (taken.length <= i) taken.push(0);
    const left = all[i]! - taken[i]!;
    const room = playerAmmoMax(state) - carried(state);
    if (left <= 0 || room <= 0) continue;
    const got = Math.min(left, room);
    taken[i] = taken[i]! + got;
    state.player.inv.ammo = carried(state) + got;
    return got;
  }
  return 0;
}

function cachesIn(g: Game, cell: CellId): number {
  const info = g.grid.cells[cell];
  if (!info) return 0;
  const taken = g.state.world.cacheTaken?.[String(cell)] ?? [];
  return cacheAmmo(mapSeedFor(g.state.seed, cell), info.land).reduce((s, a, i) => s + Math.max(0, a - (taken[i] ?? 0)), 0);
}

const atHome = (state: GameState): boolean => state.player.cell === state.world.homeCell && !state.world.travel;

/** One game hour of shooting where the player stands (MP4: `lead` false for the other players: no companions). */
function huntHour(g: Game, lead = true): void {
  const { state, grid, policy } = g;
  const rng = stream(state, 'bot');
  const cell = state.player.cell;
  const ct = cellTactical(state, grid, cell);
  if (!ct) return;
  const w = weaponOf(state);
  const perShot = Math.max(1, Math.round(w.ammoPerShot));
  // Rounds: from the stores at home, from a cache otherwise (an hour's walk either way is not counted).
  if (carried(state) < perShot * 4) {
    if (atHome(state) && state.colony.stock.ammo >= 1) g.sim.dispatch({ type: 'resupply' });
    else if (takeCache(g) > 0) return; // the hour went into the walk to the cache
    g.sim.applyCommands(state);
  }
  // Short of rounds: the careful keep some for the night (and for the horde that is building up)
  // and spend the hour searching instead. With ears enough for the coming days there is no reason
  // to spend rounds either — except on a trip that is there to clear a cell.
  const total = carried(state) + (atHome(state) ? state.colony.stock.ammo : 0);
  if (total < perShot * 4) g.today.dry = true;
  if (!policy.skill.wasteful && (total <= ammoReserve(g) || (!earsWanted(g) && flag(state, 'trip') !== TRIP_OUTPOST))) {
    searchSpot(g);
    return;
  }
  const onMap = Math.min(ct.z, ct.active);
  const pace = (AIM_SECONDS + BALANCE.combat.ears.seconds + 1.2) / (AIM_SECONDS + BALANCE.combat.ears.seconds + w.boltTime);
  const want = policy.skill.perHour * pace * Math.min(1, onMap / FULL_MAP);
  let n = Math.floor(want) + (chance(rng, want - Math.floor(want)) ? 1 : 0);
  const bruteShare = kindMix(ct.land).brute;
  let kills = 0;
  let knife = false;
  for (; n > 0; n--) {
    if (carried(state) < perShot) {
      // No rounds: the knife, one at a time, when one comes close.
      knife = true;
      if (chance(rng, 0.35)) kills++;
      break;
    }
    const r = shotsPerZombie(g, chance(rng, bruteShare));
    const spent = Math.min(carried(state), r.shots * perShot);
    state.player.inv.ammo = carried(state) - spent;
    state.player.stats.shots += r.shots;
    g.today.shots += r.shots;
    if (r.killed && spent >= r.shots * perShot) kills++;
  }
  kills = removeZombies(state, cell, kills);
  const armed = lead ? mateHour(g, ct, onMap, pace) : 0;
  if (kills > 0) {
    const ears = Math.round(kills * BALANCE.combat.ears.perCorpse * byPlayers(state, 'ears') * policy.skill.collect);
    state.player.inv.ears = (state.player.inv.ears ?? 0) + ears;
    state.player.stats.kills += kills;
    state.player.stats.earsCollected += ears;
    g.today.ears += ears;
    g.today.kills += kills;
  }
  // C1: armed companions watch the player's back.
  const cover = Math.max(0, 1 - MATE.cover * armed);
  if (chance(rng, policy.skill.risk * ct.danger * (knife ? 3 : 1) * (onMap > 0 ? 1 : 0) * cover)) state.player.aim.deadT = 0.001; // colony/morale.ts takes it from here
}

// ---------------------------------------------------------------------------------------------
// C1: companions on the hunt — the same kind of model as the player's rifle, with their own aim
// ---------------------------------------------------------------------------------------------

/**
 * share: their engagements per hour as a share of the player's (they shoot only what they see,
 * and a companion at the rear half as much); hit: chance a round hits for athletics 5 (the error
 * of data/companions.ts scales it); collect: share of their kills whose ears they cut; risk: their
 * chance of a bite per hour, times the player's risk (melee twice as much); bite: health lost;
 * cover: the player's own risk falls by this much per armed companion.
 */
const MATE = { share: 0.45, rear: 0.4, hit: 0.55, hitMax: 0.85, maxShots: 4, collect: 0.7, melee: 0.3, risk: 1.5, bite: [25, 55] as const, cover: 0.08 };

/** Morning at home: the hurt stay at home; the fittest fill the party up to the policy's number. */
function pickCompanions(g: Game): void {
  const { state, policy } = g;
  const want = policy.companions ?? 0;
  if (want <= 0 || policy.idle || !atHome(state)) return;
  for (const s of companionsOf(state)) if (s.status !== 'ok') g.sim.dispatch({ type: 'companion', survivor: s.id, on: false });
  g.sim.applyCommands(state);
  const home = state.colony.survivors.filter((s) => s.location.kind === 'home' && s.status !== 'dead');
  const room = Math.min(want - companionsOf(state).length, home.length - 3);
  const fit = home.filter((s) => s.status === 'ok').sort((a, b) => b.ath - a.ath || a.id - b.id);
  for (let i = 0; i < room && i < fit.length; i++) g.sim.dispatch({ type: 'companion', survivor: fit[i]!.id, on: true });
  g.sim.applyCommands(state);
  // A better issued weapon came with a tech (bow W3, rifle W4): they take it, as a player would in the people tab.
  const best = issuedWeapons(state)[0];
  for (const s of companionsOf(state)) if (best && !s.party!.gun && s.party!.issued !== best) g.sim.dispatch({ type: 'companionWeapon', survivor: s.id, issued: best });
  g.sim.dispatch({ type: 'resupply' });
  g.sim.applyCommands(state);
}

/** Rounds a companion holds, taken out of the gun last. */
function spendRounds(s: Survivor, rounds: number): void {
  const cp = s.party!;
  const fromPouch = Math.min(cp.ammo, rounds);
  cp.ammo = Math.round((cp.ammo - fromPouch) * 1000) / 1000;
  const per = WEAPONS[companionGun(cp) ?? '']?.ammoPerShot ?? 1;
  cp.mag = Math.max(0, cp.mag - Math.ceil((rounds - fromPouch) / per - 1e-9));
}

/** One hour of the companions' shooting where the player hunts. Returns how many of them carry a gun with something in it. */
function mateHour(g: Game, ct: { danger: number }, onMap: number, pace: number): number {
  const { state, policy } = g;
  const list = companionsOf(state);
  if (list.length === 0) return 0;
  const rng = stream(state, 'bot');
  const cell = state.player.cell;
  let kills = 0;
  let armed = 0;
  for (const s of list) {
    const cp = s.party!;
    cp.cell = cell; // they walk with the player (on the map the tactical layer does this)
    if (s.hp <= 0) continue;
    const gun = companionGun(cp);
    const def = gun ? WEAPONS[gun] : undefined;
    const rounds = (): number => cp.ammo + (usesRounds(cp) ? cp.mag * (def?.ammoPerShot ?? 1) : 0);
    const perShot = def && usesRounds(cp) ? def.ammoPerShot : 0;
    const loaded = def !== undefined && (perShot === 0 || rounds() >= perShot);
    if (loaded && s.status === 'ok') armed++;
    const want = policy.skill.perHour * MATE.share * pace * Math.min(1, onMap / FULL_MAP) * (s.status === 'ok' ? 1 : MATE.rear);
    let n = Math.floor(want) + (chance(rng, want - Math.floor(want)) ? 1 : 0);
    const aim = Math.max(0.3, COMPANION.skill.base - COMPANION.skill.perAth * s.ath);
    const hit = Math.min(MATE.hitMax, MATE.hit / aim);
    const head = gun ? (COMPANION.guns[gun]?.head ?? 0.2) : 0;
    let melee = !loaded;
    for (; n > 0; n--) {
      if (!def || (perShot > 0 && rounds() < perShot)) {
        melee = true;
        if (chance(rng, MATE.melee)) kills++;
        break;
      }
      const brute = chance(rng, kindMix(g.grid.cells[cell]!.land).brute);
      const z = brute ? ZOMBIES.brute : ZOMBIES.walker;
      let hp = z.hp;
      let shots = 0;
      while (shots < MATE.maxShots * (brute ? 3 : 1) && (perShot === 0 || rounds() >= perShot)) {
        shots++;
        if (perShot > 0) spendRounds(s, perShot);
        if (!chance(rng, hit)) continue;
        hp -= chance(rng, head) ? z.head * def.damageMul : z.torso * def.damageMul * def.torsoMul;
        if (hp <= 0) break;
      }
      if (hp <= 0) kills++;
    }
    // A bite: health, maybe the infection; at 0 the colony buries them (colony/companions.ts).
    if (onMap > 0 && chance(rng, policy.skill.risk * ct.danger * MATE.risk * (melee ? 2 : 1))) {
      s.hp = Math.max(0, s.hp - (MATE.bite[0] + rand(rng) * (MATE.bite[1] - MATE.bite[0])));
      if (s.hp > 0 && s.infectedUntil === null && chance(rng, BALANCE.player.infectionChance)) {
        const at = toAbsMinutes(state.time) + BALANCE.player.infectionHours * 60;
        s.infectedUntil = { day: Math.floor(at / 1440), minute: at % 1440 };
        s.status = 'infected';
      } else if (s.status === 'ok' && s.hp < COMPANION.retreatHp) s.status = 'injured';
    }
  }
  kills = removeZombies(state, cell, kills);
  if (kills > 0) {
    // Their ears go into their packs and to the stores when they are back at the base.
    const cp = list[0]!.party!;
    cp.carry.ears = (cp.carry.ears ?? 0) + Math.round(kills * BALANCE.combat.ears.perCorpse * MATE.collect);
    g.today.mateKills += kills;
    g.m.mateKills += kills;
  }
  return armed;
}

/** Rounds kept back: the night's visitors, and a horde once its meter is half full. */
function ammoReserve(g: Game): number {
  const { state } = g;
  const share = state.world.hordeMeter / hordeThreshold(state);
  return NIGHT_RESERVE + (state.world.pendingHorde || share > 0.5 ? 120 : 0);
}

/** Whether the colony needs more ears than it has: a week of wages, the fees of who is waiting, an outpost. */
function earsWanted(g: Game): boolean {
  const { state, policy } = g;
  const colony = state.colony;
  const have = colony.stock.ears + (state.player.inv.ears ?? 0);
  let want = 20 + wagesPerDay(state) * 7;
  if (colony.survivors.length < policy.pop(dayOf(state))) want += 12;
  if (state.world.outposts.length < policy.outposts(dayOf(state))) want += BUILD.outpost.tiers[0].ears;
  return have < want;
}

/**
 * 09b: once the colony is as large as it means to be, ears beyond what it keeps for itself (the reserve
 * of earsWanted, half as much again) go to the pedlars: rounds first while the stores are low, then
 * whatever store is emptiest.
 */
function buySupplies(g: Game): void {
  const { state, policy } = g;
  const colony = state.colony;
  // BALANCE_NO_SUPPLY=1: the games as they were before 09b (for the before / after tables).
  if (policy.idle || !supplyOpen(state) || process.env.BALANCE_NO_SUPPLY) return;
  if (dayOf(state) < Number(process.env.BALANCE_SUPPLY_FROM ?? 0)) return;
  let reserve = 20 + wagesPerDay(state) * 7;
  // People first: while the colony is smaller than it means to be, the ears wait for whoever turns up
  // (the first run of 09b bought rounds on day 5 to 15, hired three people fewer before the first
  // horde and lost the headquarters to it in 4 of 6 hard games instead of 1).
  if (colony.survivors.length < Math.min(policy.pop(dayOf(state)), populationCap(state))) return;
  if (state.world.outposts.length < policy.outposts(dayOf(state))) reserve += BUILD.outpost.tiers[0].ears;
  reserve *= 1.5;
  for (let guard = 0; guard < 200; guard++) {
    const spare = colony.stock.ears - reserve;
    const left = supplyDailyEars(state) - colony.supplyBought;
    if (spare < 1 || left < 0.5) return;
    // The emptiest store first (rounds count double while under 300).
    let best: SupplyId | null = null;
    let bestFill = 0.9;
    for (const res of SUPPLY_IDS) {
      const price = supplyPrice(state, res);
      if (price > spare || price > left || colony.capacity[res] - colony.stock[res] < 1) continue;
      let fill = colony.stock[res] / colony.capacity[res];
      if (res === 'ammo' && colony.stock.ammo < 300) fill /= 2;
      if (fill < bestFill) {
        bestFill = fill;
        best = res;
      }
    }
    if (!best) return;
    const lot = Math.max(1, Math.min(supplyLot(state, best), Math.floor(spare / supplyPrice(state, best))));
    const before = colony.supplyBought;
    g.sim.dispatch({ type: 'buySupply', resource: best, amount: lot });
    g.sim.applyCommands(state);
    if (colony.supplyBought === before) return;
  }
}

/** The player's part in a raid fought in numbers: one aimed round every few seconds from the roof of the headquarters. */
function raidGun(g: Game): (state: GameState, seconds: number, alive: number) => number {
  return (state, seconds, alive) => {
    if (state !== g.state || !atHome(state) || state.flags.skipping === true || state.flags.defeat) return 0;
    let mine = playerRaid(g, state, seconds);
    // MP4: the other players on the roof beside the host, each with their own rounds.
    for (const p of fieldMates(state)) mine += withPlayer(state, p, () => playerRaid(g, state, seconds, `.${p.id}`));
    mine = Math.min(alive, mine);
    return mine + mateRaid(g, state, seconds, alive - mine);
  };
}

/** MP4: the other players who are in the game and on their feet (none in single-player). */
function fieldMates(state: GameState) {
  return others(state).filter((p) => !p.away && p.aim.deadT <= 0);
}

/** `key`: the other players keep their fractions apart from the host's (MP4). */
function playerRaid(g: Game, state: GameState, seconds: number, key = ''): number {
  const w = weaponOf(state);
  const perShot = Math.max(1, Math.round(w.ammoPerShot));
  const k = g.policy.skill;
  // Whole rounds only; the fractions wait in the state (a bot remembers nothing by itself).
  const due = flag(state, `shotCarry${key}`) + seconds / (RAID_AIM_SECONDS + w.boltTime);
  const shots = Math.min(Math.floor(carried(state) / perShot), Math.floor(due));
  setFlag(state, `shotCarry${key}`, shots > 0 ? due - shots : Math.min(due, 1));
  if (shots <= 0) return 0;
  // A walker falls to a head shot, or to two in the body (one with the large calibre).
  const body = ZOMBIES.walker.torso * w.damageMul * w.torsoMul >= ZOMBIES.walker.hp ? 1 : 0.5;
  const carry = flag(state, `killCarry${key}`) + shots * k.hit * (k.head + (1 - k.head) * body) * 0.8; // night
  state.player.inv.ammo = carried(state) - shots * perShot;
  state.player.stats.shots += shots;
  g.today.shots += shots;
  const kills = Math.floor(carry);
  setFlag(state, `killCarry${key}`, carry - kills);
  if (kills > 0) {
    const ears = Math.round(kills * BALANCE.combat.ears.perCorpse * byPlayers(state, 'ears') * k.collect);
    state.player.inv.ears = (state.player.inv.ears ?? 0) + ears;
    state.player.stats.kills += kills;
    g.today.ears += ears;
    g.today.kills += kills;
  }
  return kills;
}

/**
 * C1: the companions on the roof beside the player, each with their own rounds and aim (as on the
 * hunt; the injured shoot from the back, `MATE.rear` as often). Melee weapons wait for the breach
 * (not counted). Their ears go into a pack and to the stores (they are at home).
 */
function mateRaid(g: Game, state: GameState, seconds: number, alive: number): number {
  const list = companionsOf(state);
  if (list.length === 0 || alive <= 0) return 0;
  const rng = stream(state, 'bot');
  let carry = flag(state, 'mateKillCarry');
  for (const s of list) {
    const cp = s.party!;
    const gun = companionGun(cp);
    const def = gun ? WEAPONS[gun] : undefined;
    const spec = gun ? COMPANION.guns[gun] : undefined;
    if (s.hp <= 0 || !def || !spec) continue;
    const perShot = usesRounds(cp) ? def.ammoPerShot : 0;
    const rate = (seconds / (RAID_AIM_SECONDS + spec.interval)) * (s.status === 'ok' ? 1 : MATE.rear);
    let n = Math.floor(rate) + (chance(rng, rate - Math.floor(rate)) ? 1 : 0);
    if (perShot > 0) n = Math.min(n, Math.floor((cp.ammo + cp.mag * perShot) / perShot));
    if (n <= 0) continue;
    if (perShot > 0) spendRounds(s, n * perShot);
    const aim = Math.max(0.3, COMPANION.skill.base - COMPANION.skill.perAth * s.ath);
    const hit = Math.min(MATE.hitMax, MATE.hit / aim);
    const body = ZOMBIES.walker.torso * def.damageMul * def.torsoMul >= ZOMBIES.walker.hp ? 1 : 0.5;
    carry += n * hit * (spec.head + (1 - spec.head) * body) * 0.8; // night
  }
  const kills = Math.min(alive, Math.floor(carry));
  setFlag(state, 'mateKillCarry', Math.min(carry - kills, 1));
  if (kills > 0) {
    const cp = list[0]!.party!;
    cp.carry.ears = (cp.carry.ears ?? 0) + Math.round(kills * BALANCE.combat.ears.perCorpse * MATE.collect);
    g.today.mateKills += kills;
    g.m.mateKills += kills;
  }
  return kills;
}

/** Search one building of the cell the player is in (the land table; rooms differ, the sum is close). */
function searchSpot(g: Game): void {
  const { state, grid } = g;
  const cell = state.player.cell;
  const land = grid.cells[cell]?.land;
  const cells = state.world.cells;
  if (!land || (cells.loot[cell] ?? 0) * BALANCE.world.lootSpots[land] < 1) return;
  const rng = stream(state, 'bot');
  for (const [res, expected] of lootYield(land, COLONY.search.points)) {
    const x = expected * (COLONY.search.spread[0] + rand(rng) * (COLONY.search.spread[1] - COLONY.search.spread[0]));
    const n = Math.floor(x) + (rand(rng) < x - Math.floor(x) ? 1 : 0);
    if (n > 0) state.player.inv[res] = (state.player.inv[res] ?? 0) + n;
  }
  cells.loot[cell] = Math.max(0, (cells.loot[cell] ?? 0) - 1 / BALANCE.world.lootSpots[land]);
}

/** People hiding in the cell the player hunts in (colony/encounters.ts ensureHideouts, without the map). */
function meetPeople(g: Game): void {
  const { state, grid } = g;
  const cell = state.player.cell;
  const key = String(cell);
  const E = COLONY.encounter;
  const first = cell === state.world.homeCell && !state.flags.firstContact;
  const last = state.colony.metCells[key];
  if (!first && last !== undefined && state.time.day - last < E.cooldownDays) return;
  const H = state.world.cells.H;
  if (first) {
    state.flags.firstContact = true;
    if ((H[cell] ?? 0) < 1) H[cell] = 1;
  }
  const want = Math.min(E.maxPerArea, Math.max(first ? 1 : 0, Math.round(Math.log10(1 + Math.max(0, H[cell] ?? 0)))));
  state.colony.metCells[key] = state.time.day;
  const rng = stream(state, 'bot');
  const c = ctxNow(state, grid, (e) => g.sim.events.emit(e));
  // Not every hideout is reached on the day (they are a walk away, and the dead are in between).
  // V1: away from the base and the outposts they come under the player's protection instead.
  const station = isStation(state, cell);
  for (let i = 0; i < want; i++) {
    if (!first && !chance(rng, 0.7)) continue;
    if (station) addCandidates(c, cell, hideoutGroup(state), 'player');
    else addRescued(c, cell, hideoutGroup(state));
  }
}

/**
 * V1: the people under protection (colony/rescue.ts), without the map: those left waiting in the cell
 * the player is in walk with the party again, and at the base or an outpost where the jeep stands
 * they are let off it (E at the jeep).
 */
function tendRescued(g: Game): void {
  const { state, grid } = g;
  const cell = state.player.cell;
  for (const s of waitingIn(state, cell)) {
    s.party!.order = 'follow';
    delete s.rescued!.left;
  }
  if (jeepHere(state) && (state.player.inv.fuel ?? 0) > 0) pourFuel(ctxNow(state, grid, (e) => g.sim.events.emit(e)));
  if (followers(state).length > 0 && isStation(state, cell) && jeepHere(state)) useJeep(ctxNow(state, grid, (e) => g.sim.events.emit(e)));
}

// ---------------------------------------------------------------------------------------------
// The colony's orders
// ---------------------------------------------------------------------------------------------

const wagesPerDay = (state: GameState): number => state.colony.survivors.reduce((s, x) => s + (x.job === 'farming' ? 0 : x.wage), 0);

function hirePeople(g: Game): void {
  const { state, policy } = g;
  const colony = state.colony;
  const d = dayOf(state);
  const target = Math.min(policy.pop(d), populationCap(state));
  if (policy.idle && d > 3) return;
  // G1: the grow bot hires the residents on top of the home's people (they do not take room at home).
  const full = (): boolean => (policy.grow ? colony.survivors.length >= policy.pop(d) + residentsWanted(g) || homePopulation(state) >= populationCap(state) : colony.survivors.length >= target);
  const list = [...colony.candidates].sort((a, b) => statSum(b) / b.wage - statSum(a) / a.wage || a.id - b.id);
  for (const s of list) {
    if (full()) break;
    const fee = signingFee(s, state);
    const purse = colony.stock.ears + (atHome(state) ? state.player.inv.ears ?? 0 : 0);
    // Three days of everyone's wages stay in the box (a week for the people hired for the outposts).
    const days = colony.survivors.length >= target ? 7 : 3;
    if (purse < fee + (wagesPerDay(state) + s.wage) * days) continue;
    g.sim.dispatch({ type: 'hire', candidate: s.id });
    g.sim.applyCommands(state);
  }
}

function pendingBlueprints(state: GameState): number {
  return state.build.structures.reduce((n, s) => n + (s.progress < 1 ? 1 : 0), 0);
}

/** Everything for the declaration is in place except the materials of the capitol: nothing else may eat them. */
function capitolWaits(g: Game): boolean {
  const vp = victoryProgress(g.state, g.grid);
  return vp.ready && vp.canBuild && !vp.capitol && !g.state.build.structures.some((s) => s.def === 'capitol' && s.progress >= 1);
}

function assignJobs(g: Game): void {
  const { state, policy } = g;
  const people = state.colony.survivors.filter((s) => s.location.kind === 'home' && s.status !== 'dead');
  const n = people.length;
  if (n === 0) return;
  const want: Partial<Record<JobId, number>> = {};
  const plots = plotInfo(state).plots;
  if (policy.idle) {
    want.farming = Math.min(2, n);
  } else {
    const damaged = state.build.structures.some((s) => isBuilt(s) && BUILDINGS[s.def]!.hp > 0 && s.hp < BUILDINGS[s.def]!.hp * 0.9);
    want.farming = Math.min(Math.round(plots * COLONY.farm.workersPerPlot), Math.max(1, Math.round(n * policy.jobs.farming)));
    want.construction = pendingBlueprints(state) > 0 || damaged ? Math.max(1, Math.round(n * policy.jobs.construction)) : 0;
    want.research = policy.research ? (n >= 2 ? Math.max(n >= 5 ? 2 : 1, Math.round(n * policy.jobs.research)) : 0) : 0;
    want.defense = n >= 4 ? Math.round(n * policy.jobs.defense) : 0;
    // Ammunition is made while the stores are short of it — not from the metal a blueprint is waiting for.
    const owe = owed(state);
    const ammoGoal = Math.min(state.colony.capacity.ammo * 0.8, 300 + n * 5);
    const canCraft = state.colony.stock.metal - (owe.metal ?? 0) >= 2 && state.colony.stock.parts >= 0.4 && state.colony.stock.ammo < ammoGoal && !capitolWaits(g);
    want.crafting = canCraft ? Math.max(n >= 3 ? 1 : 0, Math.round(n * policy.jobs.crafting)) : 0;
    want.medical = techDone(state, 'S4') && people.some((s) => s.status === 'injured' || s.status === 'infected') ? 1 : 0;
  }
  const free = new Set(people);
  const set = (s: Survivor, job: JobId): void => {
    free.delete(s);
    if (s.job !== job) g.sim.dispatch({ type: 'assignJob', survivor: s.id, job });
  };
  for (const job of ['farming', 'research', 'construction', 'defense', 'crafting', 'medical'] as const) {
    for (let k = want[job] ?? 0; k > 0 && free.size > 0; k--) {
      let best: Survivor | null = null;
      for (const s of free) if (!best || aptitude(s, job) > aptitude(best, job) || (aptitude(s, job) === aptitude(best, job) && s.id < best.id)) best = s;
      set(best!, job);
    }
  }
  for (const s of [...free]) set(s, policy.idle ? 'idle' : 'scavenging');
  g.sim.applyCommands(state);
}

// --- building -----------------------------------------------------------------------------------

const HQ = BUILD.start.hq;
const CX = HQ[0] + 1;
const CY = HQ[1] + 1;
const KEEP = 3;
const OUTER = 14;
const ringTiles = (half: number): [number, number][] => {
  const out: [number, number][] = [];
  for (let x = CX - half; x <= CX + half; x++) out.push([x, CY - half]);
  for (let y = CY - half + 1; y <= CY + half; y++) out.push([CX + half, y]);
  for (let x = CX + half - 1; x >= CX - half; x--) out.push([x, CY + half]);
  for (let y = CY + half - 1; y > CY - half; y--) out.push([CX - half, y]);
  return out;
};
const KEEP_RING = ringTiles(KEEP);
const OUTER_RING = ringTiles(OUTER);
const onRing = (x: number, y: number, half: number): boolean => Math.max(Math.abs(x - CX), Math.abs(y - CY)) === half;

type Res = Exclude<ResourceId, 'ears'>;

/** Materials still owed to the blueprints already placed. */
function owed(state: GameState): Partial<Record<Res, number>> {
  const out: Partial<Record<Res, number>> = {};
  for (const st of state.build.structures) {
    if (st.progress >= 1) continue;
    const cost = BUILDINGS[st.def]!.cost;
    for (const res of Object.keys(cost) as Res[]) out[res] = (out[res] ?? 0) + Math.max(0, (cost[res] ?? 0) - (st.delivered[res] ?? 0));
  }
  return out;
}

function affordable(state: GameState, defId: string, owe: Partial<Record<Res, number>>): boolean {
  const cost = BUILDINGS[defId]!.cost;
  for (const res of Object.keys(cost) as Res[]) if (state.colony.stock[res] - (owe[res] ?? 0) < (cost[res] ?? 0)) return false;
  return true;
}

/**
 * P2: the base's own area, as the game generates it (without the real-map data, which the headless
 * runs do not load): outside the small clearing the bot has to see the trees and the slopes.
 */
const homeMaps = new Map<string, TacticalMap>();
function homeMap(g: Game): TacticalMap | null {
  const cell = g.state.world.homeCell;
  if (cell === null) return null;
  const key = `${g.state.seed}:${cell}:${g.state.world.homeFlat ?? ''}`;
  let map = homeMaps.get(key);
  if (!map) {
    const params = areaParams(g.state, g.grid, cell);
    if (!params) return null;
    map = generateTacticalMap(params);
    homeMaps.set(key, map);
    while (homeMaps.size > 8) homeMaps.delete(homeMaps.keys().next().value!);
  }
  syncGround(g.state, map);
  return map;
}

/** Why something cannot go there — trees do not count: the bot fells whatever stands in the way (P2). */
function siteError(g: Game, defId: string, tx: number, ty: number): string | null {
  const err = placementError(g.state, homeMap(g), defId, tx, ty, 0);
  return err === 'tree' ? null : err;
}

function place(g: Game, defId: string, tx: number, ty: number, owe: Partial<Record<Res, number>>): boolean {
  const { state } = g;
  if (siteError(g, defId, tx, ty) !== null) return false;
  const map = homeMap(g);
  if (map) {
    // P2: "if there is no room, fell the trees nearby": those on the footprint come down, their wood goes to the stores.
    const [w, d] = footprint(BUILDINGS[defId]!, 0);
    for (const ti of treesIn(map, tx * 4, ty * 4, (tx + w) * 4, (ty + d) * 4)) {
      const wood = fellTree(state, map, ti);
      const kept = Math.min(wood, Math.max(0, state.colony.capacity.wood - state.colony.stock.wood));
      state.colony.stock.wood += kept;
      g.m.felled++;
      g.m.felledWood += kept;
    }
  }
  if (placeBlueprint(state, map, () => {}, defId, tx, ty, 0) !== null) return false;
  const cost = BUILDINGS[defId]!.cost;
  for (const res of Object.keys(cost) as Res[]) owe[res] = (owe[res] ?? 0) + (cost[res] ?? 0);
  return true;
}

/** A free place for a building: inside the outer ring (not on a ring, not inside the keep), or south of it for fields. */
function findSpot(g: Game, defId: string, zone: 'inside' | 'fields'): [number, number] | null {
  const def = BUILDINGS[defId]!;
  const [w, d] = footprint(def, 0);
  let best: [number, number] | null = null;
  let bestD = Infinity;
  const lo = zone === 'inside' ? -OUTER + 1 : -30;
  const hi = zone === 'inside' ? OUTER - 1 : 30;
  for (let ty = CY + lo; ty + d - 1 <= CY + hi; ty++) {
    for (let tx = CX + lo; tx + w - 1 <= CX + hi; tx++) {
      let ok = true;
      for (let y = ty - 1; y <= ty + d && ok; y++) {
        for (let x = tx - 1; x <= tx + w && ok; x++) {
          const r = Math.max(Math.abs(x - CX), Math.abs(y - CY));
          // Clear of the keep, of both rings, and (fields) outside the outer ring.
          if (zone === 'inside' ? r <= KEEP + 1 || r >= OUTER - 1 : r <= OUTER + 1) ok = false;
        }
      }
      if (!ok) continue;
      const dist = Math.hypot(tx + w / 2 - CX, ty + d / 2 - CY);
      if (dist >= bestD || siteError(g, defId, tx, ty) !== null) continue;
      // One tile of room round every building so that people (and the dead) can walk between them.
      let clear = true;
      for (const st of g.state.build.structures) {
        if (isRuin(st)) continue;
        const [sw, sd] = footprint(BUILDINGS[st.def]!, st.rot);
        if (tx - 1 < st.tx + sw && st.tx < tx + w + 1 && ty - 1 < st.ty + sd && st.ty < ty + d + 1) clear = false;
      }
      if (!clear) continue;
      best = [tx, ty];
      bestD = dist;
    }
  }
  return best;
}

const count = (state: GameState, defId: string): number => state.build.structures.reduce((n, s) => n + (s.def === defId && !isRuin(s) ? 1 : 0), 0);

function bestWall(state: GameState): string {
  // Earth costs nothing but work; steel and concrete only once the stores can spare them.
  if (isUnlocked('concreteWall', state) && state.colony.stock.cement > 150 && state.colony.stock.metal > 60) return 'concreteWall';
  if (isUnlocked('steelWall', state) && state.colony.stock.metal > 80) return 'steelWall';
  if (isUnlocked('earthwork', state)) return 'earthwork';
  return 'palisade';
}

function buildRing(g: Game, ring: [number, number][], half: number, owe: Partial<Record<Res, number>>, budget: number): number {
  const { state } = g;
  const taken = new Set<number>();
  for (const st of state.build.structures) if (!isRuin(st) && onRing(st.tx, st.ty, half) && BUILDINGS[st.def]!.size[0] === 1) taken.add(st.ty * 1000 + st.tx);
  const wall = bestWall(state);
  const gateOf: Record<string, string> = { palisade: 'gateWood', earthwork: 'gateEarth', steelWall: 'gateSteel', concreteWall: 'gateConcrete' };
  for (const [x, y] of ring) {
    if (budget <= 0) break;
    if (taken.has(y * 1000 + x)) continue;
    const isGate = x === CX && y === CY + half;
    const def = isGate ? gateOf[wall]! : wall;
    if (!affordable(state, def, owe)) break;
    if (place(g, def, x, y, owe)) budget--;
  }
  return budget;
}

function build(g: Game): void {
  const { state, policy } = g;
  if (policy.idle) return;
  const d = dayOf(state);
  const colony = state.colony;
  const owe = owed(state);
  let budget = 6 - pendingBlueprints(state);
  if (budget <= 0) return;
  const one = (defId: string, zone: 'inside' | 'fields' = 'inside'): boolean => {
    if (budget <= 0 || !isUnlocked(defId, state) || !affordable(state, defId, owe)) return false;
    const spot = findSpot(g, defId, zone);
    if (!spot || !place(g, defId, spot[0], spot[1], owe)) return false;
    budget--;
    return true;
  };

  // The capitol comes before everything once it may be built.
  const vp = victoryProgress(state, g.grid);
  if (vp.ready && vp.canBuild && count(state, 'capitol') === 0) {
    const spot = findSpot(g, 'capitol', 'inside');
    if (spot) place(g, 'capitol', spot[0], spot[1], owe);
  }
  if (capitolWaits(g)) return;

  // Beds for everyone who is here and the next two.
  const pending = (id: string): number => state.build.structures.reduce((n, s) => n + (s.def === id && s.progress < 1 ? 1 : 0), 0);
  const bedsComing = bedsTotal(state) + pending('tent') * 2 + pending('hut') * 4 + pending('house') * 6 + pending('apartment') * 16;
  if (bedsComing < Math.min(policy.pop(d), colony.survivors.length + 2)) {
    if (!one('apartment') && !one('house') && !one('hut')) one('tent');
  }
  // Fields for the farmers the policy wants.
  const farmers = Math.max(1, Math.round(Math.max(colony.survivors.length, 2) * policy.jobs.farming));
  const plots = plotInfo(state).plots + pending('farm') + pending('ranch') + pending('greenhouse');
  if (plots * COLONY.farm.workersPerPlot < farmers) {
    if (!one('ranch', 'fields') && !one('greenhouse')) one('farm', 'fields');
  }
  // The fence round the headquarters, then towers in its corners.
  if (policy.keepDay >= 0 && d >= policy.keepDay) budget = buildRing(g, KEEP_RING, KEEP, owe, budget);
  const corners: [number, number][] = [[CX - 2, CY - 2], [CX + 2, CY - 2], [CX - 2, CY + 2], [CX + 2, CY + 2]];
  for (let i = count(state, 'tower'); i < (techDone(state, 'W4') ? policy.towers : Math.min(1, policy.towers)) && budget > 0 && isUnlocked('tower', state) && affordable(state, 'tower', owe); i++) {
    const spot = corners.find(([x, y]) => siteError(g, 'tower', x, y) === null);
    if (!spot || !place(g, 'tower', spot[0], spot[1], owe)) break;
    budget--;
  }
  // Workplaces, one of each as they are unlocked.
  for (const id of ['storehouse', 'workshop', 'lab', 'canteen', 'clinic', 'market', 'barracks', 'tavern', 'monument', 'school', 'hospital', 'radio']) {
    if (count(state, id) === 0) one(id);
  }
  if (colony.stock.fuel > 20) for (const id of ['generator', 'powerPlant']) if (count(state, id) === 0) one(id);
  if (colony.stock.fuel > 30 && count(state, 'turret') < 2) one('turret');
  if (count(state, 'storehouse') === 1 && colony.survivors.length >= 20) one('storehouse');
  // The outer ring last: it is long.
  if (policy.outerDay >= 0 && d >= policy.outerDay && budget > 0) buildRing(g, OUTER_RING, OUTER, owe, Math.min(budget, 4));
}

// --- research -----------------------------------------------------------------------------------

function research(g: Game): void {
  const { state, policy } = g;
  if (!policy.research) return;
  const r = state.research;
  // T1: the current era's nodes first (they open the next era), then what is left of the earlier ones.
  const all = techOrder(policy);
  const order = [...all.filter((id) => TECHS[id]?.era === r.era), ...all.filter((id) => TECHS[id]?.era !== r.era)];
  for (const id of order) {
    const t = TECHS[id];
    if (!t || r.active[t.cat] || startError(state, id) !== null) continue;
    g.sim.dispatch({ type: 'startResearch', id });
    g.sim.applyCommands(state);
  }
  // From the rebuilding era on the society branch (the goal) gets the larger share.
  const goalWeight = r.era >= 2 ? 3 : 1;
  const want: Record<TechCategory, number> = { F: 1, W: 1, A: 1, S: 1, C: goalWeight };
  const total = 4 + goalWeight;
  if (Math.abs(r.allocation.C - (goalWeight * 100) / total) > 0.5) {
    g.sim.dispatch({ type: 'setAllocation', allocation: want });
    g.sim.applyCommands(state);
  }
}

// --- scavenging parties -------------------------------------------------------------------------

const VALUE: Partial<Record<ResourceId, number>> = { food: 0.4, ammo: 1.2, wood: 1, metal: 1.5, cement: 1.5, parts: 2, medicine: 1, fuel: 0.6 };

function sendParty(g: Game): void {
  const { state, grid, policy } = g;
  if (policy.party <= 0) return;
  const pool = state.colony.survivors.filter((s) => s.job === 'scavenging' && isFit(s) && s.hp >= 80).sort((a, b) => aptitude(b, 'scavenging') - aptitude(a, 'scavenging') || a.id - b.id);
  const size = Math.max(COLONY.expedition.minMembers, Math.min(COLONY.expedition.maxMembers, policy.party));
  const busy = new Set(state.world.expeditions.map((e) => e.target));
  const targets = expeditionTargets(state, grid);
  sendSweep(g, pool, size, targets.map((t) => t.cell), busy);
  // Several parties a day while there are people for them, each to a cell of its own.
  for (let sent = state.world.expeditions.length; sent < 4 && pool.length >= size; sent++) {
    const members = pool.splice(0, size);
    const weapon = [...EXPEDITION_WEAPONS].reverse().find((w) => {
      const need = expeditionAmmo(state, w, members.length);
      return weaponAvailable(state, w) && (need === 0 || state.colony.stock.ammo >= need + 60);
    });
    if (!weapon) return;
    let best: CellId | null = null;
    let bestScore = 0;
    for (const t of targets) {
      const land = grid.cells[t.cell]?.land;
      if (!land || busy.has(t.cell) || t.danger - weapon.bonus > policy.partyDanger) continue;
      let value = 0;
      for (const res of Object.keys(LOOT_TABLE[land]) as ResourceId[]) value += (LOOT_TABLE[land][res] ?? 0) * (VALUE[res] ?? 0);
      const score = (value * Math.max(0, state.world.cells.loot[t.cell] ?? 0)) / (1 + t.totalMinutes / 1440);
      if (score > bestScore) {
        bestScore = score;
        best = t.cell;
      }
    }
    if (best === null) return;
    busy.add(best);
    g.sim.dispatch({ type: 'sendExpedition', members: members.map((s) => s.id), target: best, weapon: weapon.id });
    g.sim.applyCommands(state);
  }
}

/** E1: one sweep party at a time, to the cell the next outpost will go to (taken from the scavenging pool). */
function sendSweep(g: Game, pool: Survivor[], size: number, reachable: CellId[], busy: Set<CellId>): void {
  const { state, policy } = g;
  if (!policy.sweep || pool.length < size || state.colony.survivors.length < policy.sweep.minPeople) return;
  if (state.world.expeditions.some((e) => e.purpose === 'sweep')) return;
  if (state.world.outposts.length >= policy.outposts(dayOf(state) + policy.sweep.leadDays)) return;
  // The best outpost site that is not cleared yet (the cleared ones need no sweep).
  const target = outpostTarget(g, policy.sweep.maxZ, new Set(reachable), true);
  if (target === null || busy.has(target)) return;
  const members = pool.slice(0, size);
  // The strongest weapon whose rounds the stores can spare (a bow or a pipe needs none).
  const weapon = [...EXPEDITION_WEAPONS].reverse().find((w) => {
    if (!weaponAvailable(state, w) || !canSweepWith(w)) return false;
    const plan = expeditionPlan(state, w, members.length, target, 'sweep');
    return plan.ammo === 0 || state.colony.stock.ammo >= plan.ammo + 60;
  });
  if (!weapon) return;
  pool.splice(0, size);
  busy.add(target);
  g.sim.dispatch({ type: 'sendExpedition', members: members.map((s) => s.id), target, weapon: weapon.id, purpose: 'sweep' });
  g.sim.applyCommands(state);
}

// --- G1: growing the outposts -------------------------------------------------------------------

/** The work the grow bot sets at its outposts (the screen's "育てる" preset), and the order it builds in. */
const GROW_ROLES: Record<OutpostRole, number> = { defense: 20, food: 30, scavenge: 25, build: 25 };
const GROW_ORDER: readonly FacilityId[] = ['field', 'bunk', 'wall', 'store', 'watchtower', 'workshop'];

/** People the grow bot means its outposts to hold: residents(d) each, up to what each houses. */
function residentsWanted(g: Game): number {
  const grow = g.policy.grow;
  if (!grow || dayOf(g.state) >= (grow.until ?? Infinity)) return 0;
  const per = grow.residents(dayOf(g.state));
  return g.state.world.outposts.reduce((n, o) => n + Math.min(per, outpostCap(o, g.state)), 0);
}

/** Every morning: people from home to the outposts that hold fewer than wanted (a fed outpost first). */
function postResidents(g: Game): void {
  const { state, policy } = g;
  const grow = policy.grow;
  if (!grow || policy.idle || dayOf(state) >= (grow.until ?? Infinity)) return;
  const per = grow.residents(dayOf(state));
  const home = state.colony.survivors.filter((s) => s.location.kind === 'home' && s.status === 'ok');
  const keep = Math.max(grow.minHome, Math.ceil(Math.min(policy.pop(dayOf(state)), populationCap(state)) * grow.homeShare));
  let spare = home.length - keep;
  // Whoever the base misses least: good on guard and in the fields, not at the bench.
  const worth = (s: Survivor): number => aptitude(s, 'defense') + aptitude(s, 'farming') - aptitude(s, 'research');
  const outposts = [...state.world.outposts].sort((a, b) => outpostFoodDays(state, b) - outpostFoodDays(state, a) || a.id - b.id);
  for (const o of outposts) {
    let want = Math.min(per - garrisonOf(state, o).length - inbound(state, o), outpostRoom(state, o));
    while (want > 0 && spare > 0) {
      let best: Survivor | null = null;
      for (const s of home) if (s.location.kind === 'home' && (!best || worth(s) > worth(best) || (worth(s) === worth(best) && s.id < best.id))) best = s;
      if (!best) return;
      g.sim.dispatch({ type: 'assignGarrison', survivor: best.id, outpost: o.id });
      g.sim.applyCommands(state);
      if (best.location.kind !== 'transit') break; // refused (no route): the next outpost
      want--;
      spare--;
    }
  }
}

/** Whether the next tier of the outpost is researched, garrisoned and paid for (presence aside). */
function canUpgrade(g: Game, o: Outpost): boolean {
  const { state } = g;
  if (o.tier >= 3) return false;
  const T: { ears: number; cost: Partial<Record<ResourceId, number>>; garrison: number; tech?: string } = BUILD.outpost.tiers[(o.tier as number) % 3]!;
  if (T.tech && !techDone(state, T.tech)) return false;
  if (garrisonOf(state, o).length < T.garrison) return false;
  const stock = state.colony.stock;
  if (stock.ears < T.ears + wagesPerDay(state) * 3) return false;
  return Object.entries(T.cost).every(([res, n]) => stock[res as ResourceId] >= (n ?? 0));
}

/** The outpost the grow bot goes to this morning: never visited yet, an upgrade due, or not seen for a while. */
function visitTarget(g: Game): Outpost | null {
  const { state, grid, policy } = g;
  const grow = policy.grow;
  if (!grow || grow.visitEvery <= 0 || dayOf(state) >= (grow.until ?? Infinity)) return null;
  const home = state.world.homeCell!;
  let best: Outpost | null = null;
  let bestMinutes = Infinity;
  for (const o of state.world.outposts) {
    const last = flag(state, `visit.${o.id}`);
    const since = state.time.day - last;
    const due = last === 0 || since >= grow.visitEvery || (since >= 3 && canUpgrade(g, o));
    if (!due || garrisonOf(state, o).length === 0) continue;
    const route = findRoute(grid, home, o.cell);
    if (route && route.minutes < bestMinutes) {
      bestMinutes = route.minutes;
      best = o;
    }
  }
  return best;
}

/** At the outpost: the tier, the work, the build order, and anyone waiting nearby who would live there. */
function visitOutpost(g: Game, o: Outpost): void {
  const { state, grid } = g;
  setFlag(state, `visit.${o.id}`, state.time.day);
  if (canUpgrade(g, o)) g.sim.dispatch({ type: 'upgradeOutpost', id: o.id });
  g.sim.dispatch({ type: 'outpostRoles', id: o.id, roles: { ...GROW_ROLES } });
  g.sim.dispatch({ type: 'outpostPriority', id: o.id, order: GROW_ORDER.filter((f) => facilityError(state, o, f) !== 'locked') });
  g.sim.applyCommands(state);
  const near = state.colony.candidates.filter((s) => s.fromCell !== undefined && cellDistance(grid, s.fromCell, o.cell) <= Math.max(1, watchRange(o)));
  for (const s of near) {
    if (outpostRoom(state, o) <= 0) break;
    if (state.colony.stock.ears + (state.player.inv.ears ?? 0) < signingFee(s, state) + (wagesPerDay(state) + s.wage) * 3) continue;
    g.sim.dispatch({ type: 'outpostHire', id: o.id, candidate: s.id });
    g.sim.applyCommands(state);
  }
}

// --- trips: outposts, caches, hunting grounds ---------------------------------------------------

const TRIP_OUTPOST = 1;
const TRIP_HUNT = 2;
const TRIP_VISIT = 3;
/** V1: out for the people under protection who were left waiting. */
const TRIP_FETCH = 4;
/** B1: out to a prefecture boss's capital. */
const TRIP_BOSS = 5;

// --- B1: prefecture bosses, fought by the numbers ------------------------------------------------

/**
 * The bot's model of a boss fight (not the game's numbers: those are in src/data/bosses/). The
 * player sets out once the colony stands (`fromDay`, `minEra`, and `minPeople` fit people at home
 * to hold it meanwhile: a base of three is not left alone for days), with rounds for the whole fight
 * (`margin`), to the nearest capital whose boss still stands (`maxRoute` game minutes of road at
 * most), and rests `restDays` at home between two trips; not when the horde meter, rising as it
 * did the last days, would pass `horde` of its threshold before the player is back. A share of the hits finds a weak point
 * (skill.head x `weakAim`); the guard it summons costs skill.maxShots x `minionShots` rounds each.
 * The chance of being killed is `risk` for the average skill (risk 0.02), scaled by the skill's risk
 * and the cover of the armed companions; a fight without the rounds to finish it is given up (the
 * boss heals). The prefectures whose boss B2–B7 have not made yet are fought with the numbers of
 * the average of those made (the founding is measured as it will be once all 47 stand).
 */
export const BOT_BOSS = { fromDay: 25, minEra: 1, minPeople: 8, restDays: 4, weakAim: 0.45, minionShots: 0.6, risk: 0.1, margin: 1.2, maxRoute: 2 * 1440, horde: 0.95 };

interface BossNumbers {
  def: BossDef;
  hp: number;
  weakMul: number;
  minions: number;
}
// The bot fights stand-ins for the bosses not made yet, so the founding asks for the full number.
CONQUEST_NEED.allBosses = true;
let standIn: BossNumbers | null = null;
function numbersOf(def: BossDef): BossNumbers {
  const hp = def.bodies.reduce((n, b) => n + b.hp, 0);
  const weak = def.bodies.flatMap((b) => b.parts.filter((p) => p.weak).map((p) => p.mul));
  return { def, hp, weakMul: weak.length > 0 ? weak.reduce((a, b) => a + b, 0) / weak.length : 1, minions: def.minions.max };
}
/** The boss of a prefecture as the bot fights it (a stand-in for those not made yet). */
function bossNumbers(pref: number): BossNumbers {
  const id = BOSS_BY_PREF[pref];
  if (id) return numbersOf(BOSSES[id]!);
  if (!standIn) {
    const all = Object.values(BOSSES).map(numbersOf);
    const avg = (f: (n: BossNumbers) => number): number => all.reduce((a, n) => a + f(n), 0) / all.length;
    standIn = { def: BOSSES.kuma!, hp: Math.round(avg((n) => n.hp)), weakMul: avg((n) => n.weakMul), minions: Math.round(avg((n) => n.minions)) };
  }
  return { ...standIn, def: { ...standIn.def, pref } };
}

/** Rounds the player spends on a boss (its guard included), alone or with the party. */
function bossRounds(g: Game, pref: number): number {
  const { state, policy } = g;
  const b = bossNumbers(pref);
  const w = weaponOf(state);
  const k = policy.skill;
  const weak = k.head * BOT_BOSS.weakAim;
  const perRound = k.hit * BOSS.hitBase * w.damageMul * (weak * b.weakMul + (1 - weak));
  // The others in the party do their share of the damage (the companions at MATE.share of a player's pace).
  const armed = companionsOf(state).filter((s) => s.status === 'ok' && (s.party?.gun ?? s.party?.issued)).length;
  const share = 1 + fieldMates(state).length + armed * MATE.share;
  const hp = b.hp * byPlayers(state, 'bossHp');
  return Math.ceil((hp / (perRound * share) + (b.minions * k.maxShots * BOT_BOSS.minionShots) / share) * Math.max(1, Math.round(w.ammoPerShot)));
}

/**
 * The capital of the nearest prefecture whose boss still stands, reached on foot from home or from
 * a station fast travel goes to (an outpost, a revival base), and the station to set out from. The
 * home's own prefecture comes last: its zombies are the rifle's living (a conquered one has none).
 */
function bossTarget(g: Game): { pref: number; via: CellId; minutes: number } | null {
  const { state, grid } = g;
  const home = state.world.homeCell!;
  const homePref = grid.cells[home]?.pref ?? 0;
  const stations = [home, ...state.world.outposts.map((o) => o.cell), ...(state.bosses?.bases ?? []).map((b) => b.cell)];
  const hop = new Map<CellId, number>(stations.map((c) => [c, c === home ? 0 : (findRoute(grid, home, c, true)?.minutes ?? Infinity)]));
  let best: { pref: number; via: CellId; minutes: number } | null = null;
  let bestMin = Infinity;
  for (let pref = 1; pref <= 47; pref++) {
    const lair = BOSS_LAIRS[pref];
    if (!lair || isBeaten(state, pref) || flag(state, `bossBad.${pref}`) > 0) continue;
    for (const via of stations) {
      const walk = findRoute(grid, via, lair.cell);
      if (!walk || walk.minutes > BOT_BOSS.maxRoute) continue;
      const minutes = hop.get(via)! + walk.minutes + (pref === homePref ? 100_000 : 0);
      if (minutes < bestMin) {
        bestMin = minutes;
        best = { pref, via, minutes: hop.get(via)! + walk.minutes };
      }
    }
  }
  return best;
}

/**
 * Whether the horde meter will still be under its threshold when the player is back: its rise of
 * the last three days (the daily rows) over the days of the trip there and back.
 */
function hordeHolds(g: Game, minutes: number): boolean {
  const { state } = g;
  const rows = g.rows.slice(-3).map((r) => Number(r.horde));
  const rise = rows.length > 1 ? Math.max(0, ...rows.slice(1).map((v, i) => v - rows[i]!)) : 0;
  const days = (2 * minutes) / 1440 + 0.5;
  return state.world.hordeMeter + rise * days < hordeThreshold(state) * BOT_BOSS.horde;
}

function bossReady(g: Game): { pref: number; via: CellId } | null {
  const { state, policy } = g;
  if (policy.idle || policy.noBosses || dayOf(state) < BOT_BOSS.fromDay || state.research.era < BOT_BOSS.minEra) return null;
  if (state.colony.survivors.filter((x) => isFit(x) && x.location.kind === 'home').length < BOT_BOSS.minPeople) return null;
  if (state.time.day - flag(state, 'lastBoss') < BOT_BOSS.restDays) return null;
  const target = bossTarget(g);
  if (target === null || !hordeHolds(g, target.minutes)) return null;
  const need = bossRounds(g, target.pref) * BOT_BOSS.margin;
  // Rounds from the stores fill the pouch before setting out (`go` resupplies): what fits is what goes.
  return Math.min(playerAmmoMax(state), carried(state) + state.colony.stock.ammo) >= need ? target : null;
}

/** The fight at the capital: won (the game's own fall of a boss), given up, or the player killed. */
function bossFight(g: Game, pref: number): void {
  const { state, grid, policy, m } = g;
  const rng = stream(state, 'bot');
  const need = bossRounds(g, pref);
  const have = carried(state);
  const spent = Math.min(have, need);
  state.player.inv.ammo = have - spent;
  state.player.stats.shots += spent;
  g.today.shots += spent;
  const armed = companionsOf(state).filter((s) => s.status === 'ok' && (s.party?.gun ?? s.party?.issued)).length;
  const cover = Math.max(0, 1 - MATE.cover * armed);
  if (chance(rng, BOT_BOSS.risk * (policy.skill.risk / SKILLS.average.risk) * cover * (spent / need))) {
    m.bossDeaths = (m.bossDeaths ?? 0) + 1;
    state.player.aim.deadT = 0.001; // colony/morale.ts takes it from here
    return;
  }
  if (spent < need) {
    m.bossFled = (m.bossFled ?? 0) + 1;
    return;
  }
  const b = bossNumbers(pref);
  const lair = BOSS_LAIRS[pref]!;
  bossDefeated(state, { dt: 0, input: idle, emit: (e) => g.sim.events.emit(e), prevEvents: [], grid, warn: () => {} }, b.def, lair.cell, [lair.x, lair.z]);
  m.bossWins = (m.bossWins ?? 0) + 1;
}

function regionsHeld(g: Game): Set<number> {
  const out = new Set<number>();
  const add = (c: CellId | null): void => {
    const r = c === null ? undefined : g.grid.cells[c]?.region;
    if (r !== undefined) out.add(r);
  };
  add(g.state.world.homeCell);
  for (const o of g.state.world.outposts) add(o.cell);
  return out;
}

/** The next cell to plant an outpost on: near, quiet, and on the way to a region the colony does not hold yet. */
function outpostTarget(g: Game, maxZ = 160, only?: Set<CellId>, uncleared = false): CellId | null {
  const { state, grid } = g;
  const home = state.world.homeCell!;
  const stations = [home, ...state.world.outposts.map((o) => o.cell)];
  const held = regionsHeld(g);
  const needRegion = held.size < 3;
  // Cells of other regions, to steer toward.
  const foreign = needRegion ? grid.landIds.filter((c) => !held.has(grid.cells[c]!.region)) : [];
  let best: CellId | null = null;
  let bestScore = Infinity;
  const seen = new Set<CellId>();
  for (const s of stations) {
    for (const cell of cellsWithin(grid, s, BUILD.outpost.reach)) {
      if (seen.has(cell)) continue;
      seen.add(cell);
      const z = state.world.cells.Z[cell] ?? -1;
      if (z < 0 || z > maxZ || stations.includes(cell) || flag(state, `bad.${cell}`) > 0 || (only && !only.has(cell)) || (uncleared && isCleared(z))) continue;
      if (stations.some((t) => cellDistance(grid, t, cell) < 3)) continue; // spread them out
      const route = findRoute(grid, home, cell);
      if (!route) continue;
      let score = route.minutes + z * 12;
      if (needRegion) {
        if (!held.has(grid.cells[cell]!.region)) score -= 100000;
        else {
          let near = Infinity;
          for (const f of foreign) near = Math.min(near, cellDistance(grid, cell, f));
          score += near * 400;
        }
      }
      if (score < bestScore) {
        bestScore = score;
        best = cell;
      }
    }
  }
  return best;
}

function huntTarget(g: Game, why: 'cache' | 'ears' | 'loot'): CellId | null {
  const { state, grid, policy } = g;
  const home = state.world.homeCell!;
  let best: CellId | null = null;
  let bestScore = 0;
  // B1: a conquered prefecture has no zombies left: when the near cells are empty, further afield.
  const near = cellsWithin(grid, home, 2);
  const empty = why === 'ears' && near.every((c) => (state.world.cells.Z[c] ?? 0) < 60);
  for (const cell of empty ? cellsWithin(grid, home, 4) : near) {
    if (cell === home) continue;
    const z = state.world.cells.Z[cell] ?? -1;
    const land = grid.cells[cell]?.land;
    if (z < 0 || !land || !findRoute(grid, home, cell)) continue;
    const danger = dangerOf(z);
    const spots = (state.world.cells.loot[cell] ?? 0) * BALANCE.world.lootSpots[land];
    // What the trip is for comes first; the rest is a bonus. Danger the skill cannot take counts against.
    const gain = why === 'cache' ? cachesIn(g, cell) * 3 + spots : why === 'ears' ? (z >= 60 ? Math.min(z, 600) : 0) + cachesIn(g, cell) : spots * 10 + cachesIn(g, cell);
    const score = gain / (cellDistance(grid, home, cell) * (1 + danger * policy.skill.risk * 400));
    if (score > bestScore) {
      bestScore = score;
      best = cell;
    }
  }
  return best;
}

/** Set out for `to`; MP4: the host proposes, everyone else agrees (sim/world/proposals.ts). */
function travel(g: Game, to: CellId, fast = false): void {
  const { state, grid, policy } = g;
  // V1: by jeep when the policy drives, it stands here, the fuel reaches and everyone has a seat.
  // Only where the fuel also reaches home again (a jeep left dry out there has to be walked a can).
  const route = !fast && policy.jeep && jeepHere(state) ? findRoute(grid, state.player.cell, to, 'jeep') : null;
  const jeep = route !== null && cannotDrive(state, grid, route.path) === null && fuelAfter(state, grid, route.path) >= fuelToPump(state, grid, to);
  const fuel = state.world.jeep?.fuel ?? 0;
  const stock = state.colony.stock.fuel;
  const packs = (): number => [state.player, ...others(state)].reduce((n, p) => n + (p.inv.fuel ?? 0), 0);
  const carried0 = packs();
  g.sim.dispatch(fast ? { type: 'travel', to, fast: true } : jeep ? { type: 'travel', to, jeep: true } : { type: 'travel', to });
  g.sim.applyCommands(state);
  const count = (): void => {
    if (!state.world.travel) return;
    if (state.world.travel.jeep) {
      g.m.drives = (g.m.drives ?? 0) + 1;
      // What the journey burnt: out of the tank, the stores and the packs.
      g.m.jeepFuel = Math.round(((g.m.jeepFuel ?? 0) + (fuel + stock + carried0) - ((state.world.jeep?.fuel ?? 0) + state.colony.stock.fuel + packs())) * 10) / 10;
    } else g.m.walks = (g.m.walks ?? 0) + 1;
  };
  const p = state.mp?.proposal;
  if (p) {
    for (const o of others(state)) if (!o.away) g.sim.dispatch({ type: 'mpVote', id: p.id, yes: true, pid: o.id });
    g.sim.applyCommands(state);
  }
  count();
}

function trips(g: Game): void {
  const { state, grid, policy } = g;
  if (state.world.travel || policy.idle) return;
  const home = state.world.homeCell!;
  const kind = flag(state, 'trip');
  const d = dayOf(state);
  const go = (to: CellId, tripKind: number, fast = false): void => {
    g.sim.dispatch({ type: 'resupply' });
    g.sim.applyCommands(state);
    for (const p of others(state)) withPlayer(state, p, () => {
      g.sim.dispatch({ type: 'resupply' });
      g.sim.applyCommands(state);
    });
    travel(g, to, fast);
    if (state.world.travel) {
      setFlag(state, 'trip', tripKind);
      setFlag(state, 'tripDay', state.time.day);
    }
  };
  const back = (): void => {
    setFlag(state, 'trip', 0);
    if (state.player.cell !== home) travel(g, home);
  };
  // A horde is coming (or about to form): the player belongs at home.
  const hordeNear = state.world.pendingHorde?.warned === true || state.world.hordeMeter >= hordeThreshold(state) * 0.75;
  if (kind === 0) {
    if (state.player.cell !== home) return back();
    if (state.time.minute !== 6 * 60 || hordeNear) return; // trips start in the morning
    const colony = state.colony;
    const T = BUILD.outpost.tiers[0];
    if (state.world.outposts.length < policy.outposts(d) && colony.stock.ears >= T.ears + wagesPerDay(state) * 3 && colony.stock.wood >= (T.cost.wood ?? 0) && colony.survivors.filter(isFit).length >= 3 && carried(state) + colony.stock.ammo >= 60) {
      const target = outpostTarget(g);
      if (target !== null) return go(target, TRIP_OUTPOST);
    }
    // V1: a jeep left out there is walked a can of fuel (the pack holds one at the base) and driven home.
    const jeep = state.world.jeep;
    if (policy.jeep && jeep && jeep.cell !== home && (state.player.inv.fuel ?? 0) > 0 && findRoute(grid, home, jeep.cell)) return go(jeep.cell, TRIP_FETCH);
    // V1: people left waiting (no seat, a fall) are fetched before they give up.
    const waiting = waitingCells(state).filter((w) => findRoute(grid, home, w.cell) !== null).sort((a, b) => a.days - b.days || a.cell - b.cell)[0];
    const fetch = waiting && (policy.jeep || cellDistance(grid, home, waiting.cell) <= 2) ? waiting : null;
    if (fetch && fetch.days <= 1) return go(fetch.cell, TRIP_FETCH);
    // B1: the nearest prefecture boss, once the colony stands and the rounds are there. Before the
    // outposts' visits (a bot with six of them always has one due) and before the people waiting
    // who are not about to give up (a jeep full of companions leaves some behind at every fetch, so
    // there is always one): `restDays` between two fights leave room for them.
    const boss = bossReady(g);
    if (boss !== null) {
      setFlag(state, 'bossPref', boss.pref);
      g.m.bossTrips = (g.m.bossTrips ?? 0) + 1;
      // From a station further on: fast travel there first (the walk follows on arrival).
      return boss.via === home ? go(BOSS_LAIRS[boss.pref]!.cell, TRIP_BOSS) : go(boss.via, TRIP_BOSS, true);
    }
    if (fetch) return go(fetch.cell, TRIP_FETCH);
    // G1: an outpost to look after.
    const visit = visitTarget(g);
    if (visit) {
      setFlag(state, 'visitId', visit.id);
      return go(visit.cell, TRIP_VISIT);
    }
    // A few days in a neighbouring cell: for ears when the home cell has run dry, for the caches
    // when the rounds have, for its buildings when the ones at home are searched out.
    const ct = cellTactical(state, grid, home);
    const land = grid.cells[home]!.land;
    const noZ = !!ct && Math.min(ct.z, ct.active) < FULL_MAP * 0.3 && earsWanted(g);
    const noAmmo = carried(state) + colony.stock.ammo < 80;
    const noLoot = (state.world.cells.loot[home] ?? 0) * BALANCE.world.lootSpots[land] < 1;
    if (policy.roam && (noZ || noAmmo || noLoot) && state.time.day - flag(state, 'lastTrip') >= (noAmmo ? 1 : 2)) {
      const target = huntTarget(g, noAmmo ? 'cache' : noZ ? 'ears' : 'loot');
      if (target !== null) return go(target, TRIP_HUNT);
    }
    return;
  }
  // Out there.
  if (hordeNear && kind === TRIP_HUNT) return back();
  const cell = state.player.cell;
  const days = state.time.day - flag(state, 'tripDay');
  setFlag(state, 'lastTrip', state.time.day);
  if (kind === TRIP_FETCH) return back(); // they joined on arrival (tendRescued)
  if (kind === TRIP_BOSS) {
    const pref = flag(state, 'bossPref');
    const lair = BOSS_LAIRS[pref];
    const hour = state.time.minute / 60;
    if (lair && cell === lair.cell && !isBeaten(state, pref)) {
      if (hour < 7 || hour > 17) return; // by daylight
      bossFight(g, pref);
    } else if (lair && cell !== lair.cell && days < 6) {
      // Fast-travelled to a station on the way: the rest on foot.
      if (isStation(state, cell) && cell !== home) travel(g, lair.cell);
      return;
    } else if (lair && cell !== lair.cell) setFlag(state, `bossBad.${pref}`, 1); // could not get there
    setFlag(state, 'bossPref', 0);
    setFlag(state, 'lastBoss', state.time.day);
    // Home by fast travel from the revival base the fall left (or a station on the way).
    if (isStation(state, cell) && cell !== home) {
      setFlag(state, 'trip', 0);
      return travel(g, home, true);
    }
    return back();
  }
  if (kind === TRIP_VISIT) {
    const o = state.world.outposts.find((x) => x.id === flag(state, 'visitId'));
    if (o && o.cell === cell) visitOutpost(g, o);
    else if (o) setFlag(state, `visit.${o.id}`, state.time.day); // did not get there: not again today
    setFlag(state, 'visitId', 0);
    return back();
  }
  if (kind === TRIP_OUTPOST) {
    if (isCleared(state.world.cells.Z[cell] ?? 0)) {
      if (foundError(state, grid, cell) === null) {
        g.sim.dispatch({ type: 'foundOutpost', cell });
        g.sim.applyCommands(state);
        return back();
      }
      if (days >= 2) return back(); // the colony cannot pay for it after all
    }
    if (days >= 7 || (carried(state) < 3 && cachesIn(g, cell) === 0)) {
      setFlag(state, `bad.${cell}`, 1);
      return back();
    }
    return;
  }
  if (days >= 2 || (carried(state) < 3 && cachesIn(g, cell) === 0) || (state.player.inv.ears ?? 0) >= 150) back();
}

// ---------------------------------------------------------------------------------------------
// One game hour of decisions, one game day of bookkeeping
// ---------------------------------------------------------------------------------------------

function botHour(g: Game): void {
  const { state, policy } = g;
  if (state.flags.defeat || state.world.homeCell === null) return;
  const hour = state.time.minute / 60;
  const travelling = state.world.travel !== null;
  // C1: the companions are wherever the player is (on the road: nowhere near the stores).
  for (const s of companionsOf(state)) s.party!.cell = travelling ? -1 : state.player.cell;
  // MP4: so are the other players (on the map the tactical layer puts them beside the host).
  for (const p of others(state)) p.cell = travelling ? -1 : state.player.cell;
  if (!travelling) {
    tendRescued(g);
    // MP4: each player's own hour, the host first (the others without the companions, who follow the host).
    const players = [null, ...fieldMates(state)];
    for (const p of players) {
      const turn = (): void => {
        if (hour >= 7 && hour < 7 + policy.huntHours) {
          if (hour === 7 && p === null) meetPeople(g);
          huntHour(g, p === null);
          // Searching is spread over the hunting hours.
          const per = policy.searchPerDay / policy.huntHours;
          const n = Math.floor(per) + (chance(stream(state, 'bot'), per - Math.floor(per)) ? 1 : 0);
          for (let i = 0; i < n; i++) searchSpot(g);
          // Away from home the caches are what the trip is for.
          if (!atHome(state) && carried(state) < playerAmmoMax(state) - 20) takeCache(g);
        }
        // Rounds for the night watch.
        if (hour === 21 && atHome(state) && carried(state) < 60 && state.colony.stock.ammo >= 1) {
          g.sim.dispatch({ type: 'resupply' });
          g.sim.applyCommands(state);
        }
      };
      if (p === null) {
        if (state.player.aim.deadT <= 0 || !state.mp) turn(); // MP4: a fallen host waits for the return like the others
      } else withPlayer(state, p, turn);
    }
  }
  hirePeople(g);
  if (hour === 6) postResidents(g); // G1: before the day's jobs are handed out
  if (hour === 6 || hour === 13) assignJobs(g);
  if (hour === 6) pickCompanions(g);
  if (hour === 6 || hour === 12 || hour === 18) build(g);
  research(g);
  if (hour === 6) sendParty(g);
  if (hour === 7) buySupplies(g);
  trips(g);
  if (hour === 6 && !state.colony.policy.autoBuyFood && !policy.idle) {
    g.sim.dispatch({ type: 'setPolicy', autoBuyFood: true });
    g.sim.applyCommands(state);
  }
}

function dayRow(g: Game): void {
  const { state } = g;
  const colony = state.colony;
  const home = state.world.homeCell!;
  const ledger = colony.ledger.find((l) => l.day === state.time.day - 1);
  const walls = state.build.structures.filter((s) => isBuilt(s) && (BUILDINGS[s.def]!.kind === 'wall' || BUILDINGS[s.def]!.kind === 'gate')).length;
  if (g.today.dry) {
    g.m.dryDays++;
    g.m.firstDry ??= dayOf(state) - 1;
  }
  g.rows.push({
    day: dayOf(state),
    pop: colony.survivors.length,
    ears: Math.round(colony.stock.ears),
    food: Math.round(colony.stock.food * 10) / 10,
    foodNeed: Math.round(foodNeedPerDay(state) * 10) / 10,
    ammo: Math.round(colony.stock.ammo + carried(state)),
    wood: Math.round(colony.stock.wood),
    metal: Math.round(colony.stock.metal),
    cement: Math.round(colony.stock.cement),
    parts: Math.round(colony.stock.parts),
    era: state.research.era,
    techs: state.research.done.length,
    outposts: state.world.outposts.length,
    residents: state.world.outposts.reduce((n, o) => n + garrisonOf(state, o).length, 0),
    outpostCap: state.world.outposts.reduce((n, o) => n + outpostCap(o, g.state), 0),
    facilities: state.world.outposts.reduce((n, o) => n + FACILITY_IDS.reduce((k, f) => k + (o.facilities?.[f] ?? 0), 0), 0),
    outpostTiers: state.world.outposts.reduce((n, o) => n + o.tier, 0),
    homePop: homePopulation(state),
    walls,
    wallsLost: g.m.wallsLost,
    dead: g.m.dead,
    deserted: g.m.deserted,
    rifleEars: g.today.ears,
    kills: g.today.kills,
    shots: g.today.shots,
    income: Math.round(ledger?.income ?? 0),
    wages: Math.round(ledger?.wages ?? 0),
    homeZ: Math.round(state.world.cells.Z[home] ?? 0),
    horde: Math.round(state.world.hordeMeter),
    raids: g.m.raids,
    beds: bedsTotal(state),
    morale: colony.survivors.length ? Math.round(colony.survivors.reduce((s, x) => s + x.morale, 0) / colony.survivors.length) : 0,
    away: atHome(state) ? 0 : 1,
    mates: companionsOf(state).length,
    mateKills: g.today.mateKills,
    fuel: Math.round(colony.stock.fuel * 10) / 10,
    tank: state.world.jeep?.fuel ?? 0,
    jeepAway: state.world.jeep && state.world.jeep.cell !== home ? 1 : 0,
    protected: (colony.rescued ?? []).length,
    candidates: colony.candidates.length,
  });
  // V1: of the people taken under protection, those who became candidates.
  g.m.delivered = (g.m.rescued ?? 0) - (g.m.rescuedLost ?? 0) - (colony.rescued ?? []).length;
  g.today = { ears: 0, kills: 0, shots: 0, dry: false, mateKills: 0 };
}

/** Advance the game by `minutes` game minutes with the bot at the controls. */
export function play(g: Game, minutes: number, onDay?: (g: Game) => void): void {
  const { state, sim } = g;
  awayPlayer.gun = raidGun(g);
  try {
    for (let i = 0; i < minutes; i++) {
      if (state.flags.defeat) break;
      if (state.time.minute % 60 === 0 && state.flags.skipping !== true) botHour(g);
      const before = state.time.day;
      sim.tick(state, 1, idle);
      if (state.time.day !== before) {
        // A time skip (the player laid up) can pass several midnights in one tick.
        dayRow(g);
        onDay?.(g);
      }
    }
  } finally {
    awayPlayer.gun = null;
  }
}

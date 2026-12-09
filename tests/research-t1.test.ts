// T1: the research tree doubled (56 -> 111 nodes). Every new node does something the simulation reads;
// these tests take each new effect to the place that owns the number and check it moves.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stream } from '../src/core/rng.ts';
import { deserialize, serialize } from '../src/core/save.ts';
import { createInitialState, TECH_CATEGORIES, type GameState, type Outpost, type StaticGrid, type Survivor } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { BUILD, BUILDINGS } from '../src/data/buildings.ts';
import { COLONY, EXPEDITION_WEAPONS } from '../src/data/colony.ts';
import { COMPANION } from '../src/data/companions.ts';
import { JEEP } from '../src/data/jeep.ts';
import { FACILITIES, FACILITY_IDS, OUTPOST } from '../src/data/outposts.ts';
import { REST } from '../src/data/rest.ts';
import { FLAGS, MOD_KEYS, RESEARCH, TECH_LIST, TECHS } from '../src/data/techs.ts';
import { LOADOUT } from '../src/data/weapons.ts';
import { buildNow, buildRadius } from '../src/sim/build/blueprints.ts';
import { workOf } from '../src/sim/build/construction.ts';
import { towerHitBonus } from '../src/sim/build/defense.ts';
import { dailyFuel } from '../src/sim/build/index.ts';
import { warningHours } from '../src/sim/build/raids.ts';
import { bedsTotal, isUnlocked, maxHp, moraleBonus, refreshCapacity, wireDps, wireSlow } from '../src/sim/build/structures.ts';
import { companionAmmoMax, issuedWeapons } from '../src/sim/colony/companions.ts';
import { companionWageMul, supplyDailyEars, supplyPrice, villageCap } from '../src/sim/colony/economy.ts';
import { expeditionKills, returnChance, sweepKillMul, sweepRelief, weaponAvailable } from '../src/sim/colony/expeditions.ts';
import { gardenHour, jobMul, producersOf, workMinute } from '../src/sim/colony/jobs.ts';
import { dailyMorale, desertThreshold, healthHour } from '../src/sim/colony/morale.ts';
import { rescueWaitDays } from '../src/sim/colony/rescue.ts';
import { sleepHealPerHour } from '../src/sim/colony/rest.ts';
import { ctxNow, playerAmmoMax } from '../src/sim/colony/stock.ts';
import { candidateMax, candidateWait, generateSurvivor, hire, signingFee, teach } from '../src/sim/colony/survivors.ts';
import { completeTech, eraCount, grantTech, nodesForEra, startError } from '../src/sim/research/index.ts';
import { getMod, hasFlag } from '../src/sim/research/modifiers.ts';
import { companionAimError } from '../src/sim/tactical/companions.ts';
import { dropArrow, quiverMax } from '../src/sim/tactical/loadout.ts';
import { weaponOf } from '../src/sim/tactical/weapon.ts';
import { foodMade, outpostFoodNeed } from '../src/sim/world/autonomy.ts';
import { facilityMorale, facilityMul, outpostCap, outpostDefense } from '../src/sim/world/garrison.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { jeepSeats, jeepTank } from '../src/sim/world/jeep.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt, findStartCandidates } from '../src/sim/world/start.ts';
import { TREE_ERA_COLS, TREE_LANES, TREE_LAYOUT } from '../src/ui/command/research.tsx';

const noop = (): void => {};

/** The 56 nodes of the tree before T1: a save that has them must find every one of them still there. */
const OLD_IDS = (
  'F1 F2 F3 F4a F4b F5 F6a F6b F7a F7b F8 F9 W1 W2 W3 W4 W5a W5b W6a W6b W7 W8 W9 A1 A2 A3 A4a A4b A5 A6a A6b A7 A8 ' +
  'S1 S2 S3 S4 S5a S5b S6a S6b S7a S7b S8 S9 C1 C2 C3 C4a C4b C5 C6a C6b C7 C8 C9'
).split(' ');
const NEW_IDS = TECH_LIST.map((t) => t.id).filter((id) => !OLD_IDS.includes(id));

function bare(): GameState {
  const state = createInitialState(11, 1);
  state.world.homeCell = 0;
  return state;
}
/** A state with these nodes done (and what they need). */
function withTech(...ids: string[]): GameState {
  const state = bare();
  grantTech(state, ids);
  return state;
}
function person(state: GameState, over: Partial<Survivor> = {}): Survivor {
  const s: Survivor = { ...generateSurvivor(state, 'rural', stream(state, 'test.people')), ath: 5, kno: 5, spd: 5, sta: 5, trait: 'none', wage: 4, job: 'idle', morale: 50, hp: 100, ...over };
  state.colony.survivors.push(s);
  return s;
}
function outpost(state: GameState, over: Partial<Outpost> = {}): Outpost {
  const o: Outpost = { id: 900 + state.world.outposts.length, cell: 1, tier: 2, ammo: 0, garrison: [], defense: 0, facilities: {}, ...over };
  state.world.outposts.push(o);
  return o;
}

describe('T1: the doubled tree', () => {
  it('has 111 nodes: every old id is still there (old saves keep their research) and the categories are the same five', () => {
    expect(TECH_LIST.length).toBe(111);
    expect(OLD_IDS.length).toBe(56);
    for (const id of OLD_IDS) expect(TECHS[id], id).toBeDefined();
    expect(NEW_IDS.length).toBe(55);
    expect([...new Set(TECH_LIST.map((t) => t.cat))].sort()).toEqual([...TECH_CATEGORIES].sort());
    // Each category's last nodes (the goal and the one before it) are the ones they were.
    for (const id of ['F8', 'F9', 'W8', 'W9', 'A7', 'A8', 'S8', 'S9', 'C8', 'C9']) expect(OLD_IDS).toContain(id);
    for (const id of NEW_IDS) {
      const t = TECHS[id]!;
      // New nodes sit in the middle: never in the last era, never needed by the last two nodes of a category.
      expect(t.era, id).toBeLessThan(3);
      expect(t.effects.length, `${id} does nothing`).toBeGreaterThan(0);
    }
    for (const id of ['F8', 'F9', 'W8', 'W9', 'A7', 'A8', 'S8', 'S9', 'C8', 'C9']) {
      for (const r of [...TECHS[id]!.req, ...(TECHS[id]!.any ?? [])]) expect(OLD_IDS, `${id} needs ${r}`).toContain(r);
    }
  });

  it('a save made before T1 loads with its nodes, its era and its locked branches', () => {
    const state = bare();
    grantTech(state, ['W5a', 'F4b', 'C4a', 'A3', 'S3']);
    const before = { done: [...state.research.done], locked: [...state.research.locked], era: state.research.era };
    expect(before.done.every((id) => OLD_IDS.includes(id))).toBe(true);
    const back = deserialize(serialize(state));
    expect(back.research.done).toEqual(before.done);
    expect(back.research.locked).toEqual(before.locked);
    expect(back.research.era).toBe(before.era);
    // The new nodes of an era it has reached are open to it.
    expect(startError(back, 'F10')).toBeNull();
    expect(startError(back, 'W11')).toBeNull();
  });

  it('opens each era after a set number of nodes of the one before, at most half of what that era offers', () => {
    expect([0, 1, 2].map(nodesForEra)).toEqual(RESEARCH.nodesPerEra);
    expect(nodesForEra(5)).toBe(RESEARCH.nodesPerEra.at(-1));
    for (const era of [0, 1, 2]) {
      const offered = TECH_LIST.filter((t) => t.era === era);
      // A branch closes one side: count what is left whichever side is taken.
      const takeable = offered.length - offered.filter((t) => t.excludes && t.id > t.excludes!).length;
      expect(nodesForEra(era), `era ${era}`).toBeGreaterThan(0);
      expect(nodesForEra(era) * 2, `era ${era}: ${takeable} takeable`).toBeLessThanOrEqual(takeable);
    }
    // Opening happens at exactly the threshold.
    const state = bare();
    const era0 = TECH_LIST.filter((t) => t.era === 0 && !t.excludes);
    for (const t of era0) {
      if (eraCount(state, 0) >= nodesForEra(0) - 1) break;
      if (startError(state, t.id) === null) completeTech(state, t.id, noop);
    }
    expect(state.research.era).toBe(0);
    const next = era0.find((t) => startError(state, t.id) === null)!;
    completeTech(state, next.id, noop);
    expect(eraCount(state, 0)).toBe(nodesForEra(0));
    expect(state.research.era).toBe(1);
  });

  it('lays every node out inside its era\'s columns, right of what it needs, with no two boxes overlapping', () => {
    for (const t of TECH_LIST) {
      const [col, lane] = TREE_LAYOUT[t.id]!;
      expect(col, t.id).toBeGreaterThanOrEqual(TREE_ERA_COLS[t.era]!);
      expect(col, t.id).toBeLessThan(TREE_ERA_COLS[t.era + 1]!);
      expect(lane, t.id).toBeGreaterThanOrEqual(0);
      expect(lane, t.id).toBeLessThanOrEqual(TREE_LANES - 1);
      for (const r of [...t.req, ...(t.any ?? [])]) {
        if (TECHS[r]!.cat === t.cat) expect(TREE_LAYOUT[r]![0], `${t.id} after ${r}`).toBeLessThan(col);
      }
    }
    for (const cat of TECH_CATEGORIES) {
      const nodes = TECH_LIST.filter((t) => t.cat === cat);
      for (const a of nodes) {
        for (const b of nodes) {
          if (a.id >= b.id) continue;
          const [ca, la] = TREE_LAYOUT[a.id]!;
          const [cb, lb] = TREE_LAYOUT[b.id]!;
          if (ca === cb) expect(Math.abs(la - lb), `${a.id} / ${b.id}`).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it('every modifier key and flag is read by the code it names (no effect exists only as a name)', () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const f of readdirSync(dir)) {
        const p = `${dir}/${f}`;
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && !p.endsWith('data/techs.ts')) files.push(readFileSync(p, 'utf8'));
      }
    };
    walk(new URL('../src/sim', import.meta.url).pathname);
    walk(new URL('../src/ui', import.meta.url).pathname);
    const src = files.join('\n');
    for (const key of Object.keys(MOD_KEYS)) {
      const [scope, field] = key.split('.') as [string, string];
      // Weapon modifiers are read scope by scope (weapon.ts weaponMod: m('field', ...)); jobs by `job.${job}`.
      const read = src.includes(`'${key}'`) || (['weapon', 'rifle', 'bolt', 'knife'].includes(scope) && (src.includes(`m('${field}'`) || src.includes(`'${scope}.${field}'`))) || (scope === 'job' && src.includes('`job.${'));
      expect(read, key).toBe(true);
    }
    for (const flag of Object.keys(FLAGS)) expect(src.includes(`'${flag}'`), flag).toBe(true);
  });

  it('outpost facilities (four of them new) are opened by the node they name, and only by it', () => {
    const unlocks = TECH_LIST.flatMap((t) => t.effects.filter((e) => e.kind === 'unlock' && e.what === 'facility').map((e) => ({ tech: t.id, id: (e as { id: string }).id })));
    // Every facility a node opens names that node (the four new ones and the six of G1 that already had one).
    expect(unlocks.map((u) => u.id).sort()).toEqual(FACILITY_IDS.filter((id) => FACILITIES[id].tech).sort());
    for (const id of ['hall', 'infirmary', 'kitchen', 'rampart'] as const) expect(NEW_IDS).toContain(FACILITIES[id].tech);
    for (const u of unlocks) expect(FACILITIES[u.id as keyof typeof FACILITIES].tech, u.id).toBe(u.tech);
    for (const id of FACILITY_IDS) if (FACILITIES[id].tech) expect(TECHS[FACILITIES[id].tech!], id).toBeDefined();
  });
});

describe('T1: fortification', () => {
  it('F10 stakes are a wooden wire; F18 makes wire slow more and hurt more', () => {
    const state = bare();
    expect(isUnlocked('stakes', state)).toBe(false);
    grantTech(state, ['F10']);
    expect(isUnlocked('stakes', state)).toBe(true);
    expect(BUILDINGS.stakes!.kind).toBe('wire');
    expect(wireSlow(state)).toBe(BUILD.wireSlow);
    expect(wireDps(state)).toBe(BUILD.wireDps);
    grantTech(state, ['F18']);
    expect(wireSlow(state)).toBeCloseTo(BUILD.wireSlow * 0.7, 9);
    expect(wireDps(state)).toBeCloseTo(BUILD.wireDps * 2, 9);
  });

  it('F11 repairs faster and walls hold more; F19 more again and a wider base', () => {
    const a = withTech('F1');
    const b = withTech('F11');
    expect(maxHp(b, BUILDINGS.palisade!)).toBeCloseTo(maxHp(a, BUILDINGS.palisade!) * 1.1, 6);
    expect(getMod(b, 'repair.speed', 1)).toBeCloseTo(1.3, 9);
    const c = withTech('F5');
    const d = withTech('F19');
    expect(maxHp(d, BUILDINGS.palisade!)).toBeCloseTo(maxHp(c, BUILDINGS.palisade!) * 1.15, 6);
    expect(buildRadius(d)).toBe(buildRadius(c) + 30);
  });

  it('F12 the alarm bell gives two more hours of warning; F15 the firing step helps those on towers', () => {
    const state = withTech('F12');
    const blind = warningHours(state);
    expect(blind).toBe(BUILD.raid.warnBlindHours);
    buildNow(state, 'bell', 100, 100, 0);
    expect(warningHours(state)).toBe(BUILD.raid.warnBlindHours + 2);
    expect(towerHitBonus(state)).toBe(BUILD.raid.towerHit);
    grantTech(state, ['F15']);
    expect(towerHitBonus(state)).toBeCloseTo(BUILD.raid.towerHit + 0.06, 9);
  });

  it('F13 steel towers and F16 pillboxes are towers that take far more; F17 floodlights help the defenders and burn fuel', () => {
    for (const [id, tech] of [['steelTower', 'F13'], ['bunker', 'F16'], ['floodlight', 'F17']] as const) {
      const state = bare();
      expect(isUnlocked(id, state), id).toBe(false);
      grantTech(state, [tech]);
      expect(isUnlocked(id, state), id).toBe(true);
    }
    expect(BUILDINGS.steelTower!.kind).toBe('tower');
    expect(BUILDINGS.bunker!.kind).toBe('tower');
    expect(BUILDINGS.steelTower!.hp).toBeGreaterThan(BUILDINGS.tower!.hp * 2);
    expect(BUILDINGS.bunker!.hp).toBeGreaterThan(BUILDINGS.steelTower!.hp * 2);
    const state = withTech('F17');
    expect(getMod(state, 'defender.hit', 0)).toBe(0);
    buildNow(state, 'floodlight', 100, 100, 0);
    expect(getMod(state, 'defender.hit', 0)).toBeCloseTo(0.05, 9);
    expect(dailyFuel(state)).toBeCloseTo(0.2, 9);
  });

  it('F14 an iron rampart at an outpost; F20 the outposts fortified', () => {
    const state = withTech('F14');
    const o = outpost(state);
    const d0 = outpostDefense(state, o);
    o.facilities = { rampart: 1 };
    expect(outpostDefense(state, o)).toBeCloseTo(d0 + FACILITIES.rampart.defense!, 9);
    grantTech(state, ['F20']);
    expect(outpostDefense(state, o)).toBeCloseTo((d0 + FACILITIES.rampart.defense!) * 1.3, 9);
  });
});

describe('T1: weapons', () => {
  it('W10 reloads every firearm faster; W13 silencers make them quieter; the bow is neither', () => {
    const a = bare();
    const b = withTech('W10', 'W13');
    for (const id of ['rifle', 'pistol', 'shotgun']) {
      expect(weaponOf(b, id).reloadTime, id).toBeCloseTo(weaponOf(a, id).reloadTime * 0.8, 9);
      expect(weaponOf(b, id).noise, id).toBeCloseTo(weaponOf(a, id).noise * 0.7, 9);
    }
    expect(weaponOf(b, 'bow').reloadTime).toBe(weaponOf(a, 'bow').reloadTime);
    expect(weaponOf(b, 'bow').noise).toBe(weaponOf(a, 'bow').noise);
  });

  it('W11 the bandolier carries 50 rounds more; W14 more arrows and more of them found again', () => {
    expect(playerAmmoMax(bare())).toBe(BALANCE.player.maxAmmo);
    expect(playerAmmoMax(withTech('W11'))).toBe(BALANCE.player.maxAmmo + 50);
    expect(quiverMax(bare())).toBe(LOADOUT.maxArrows);
    const state = withTech('W14');
    expect(quiverMax(state)).toBe(LOADOUT.maxArrows + 15);
    // Arrows that land: about arrowSurvive of them can be picked up, 15 points more with W14.
    const count = (s: GameState): number => {
      s.tactical = { ...(s.tactical ?? {}), arrows: [] } as unknown as GameState['tactical'];
      for (let i = 0; i < 2000; i++) dropArrow(s, [0, 0, 0]);
      return s.tactical!.arrows!.length / 2000;
    };
    const base = count(bare());
    const better = count(state);
    expect(base).toBeCloseTo(LOADOUT.arrowSurvive, 1);
    expect(better).toBeCloseTo(Math.min(1, LOADOUT.arrowSurvive + 0.15), 1);
  });

  it('W12 shotguns and W18 automatic rifles go out with expeditions', () => {
    const shotgun = EXPEDITION_WEAPONS.find((w) => w.id === 'shotgun')!;
    const auto = EXPEDITION_WEAPONS.find((w) => w.id === 'rifleAuto')!;
    expect(weaponAvailable(bare(), shotgun)).toBe(false);
    expect(weaponAvailable(withTech('W12'), shotgun)).toBe(true);
    expect(weaponAvailable(bare(), auto)).toBe(false);
    expect(weaponAvailable(withTech('W18'), auto)).toBe(true);
    const rifle = EXPEDITION_WEAPONS.find((w) => w.id === 'rifleArmor')!;
    expect(auto.kills).toBeGreaterThan(rifle.kills);
    // Companions are issued them too, the automatic rifle first (best first).
    expect(issuedWeapons(bare())).toEqual(['melee']);
    expect(issuedWeapons(withTech('W12'))).toEqual(['shotgun', 'melee']);
    expect(issuedWeapons(withTech('W12', 'W18'))[0]).toBe('rifleAuto');
    expect(COMPANION.issued.rifleAuto).toBe('marksman');
    expect(COMPANION.issued.shotgun).toBe('shotgun');
  });

  it('W15 shooting lessons: companions aim better and carry more; W19 the shooting range adds to both', () => {
    expect(companionAimError(bare(), 10)).toBe(10);
    expect(companionAmmoMax(bare())).toBe(COMPANION.maxAmmo);
    const state = withTech('W15');
    expect(companionAimError(state, 10)).toBeCloseTo(7.5, 9);
    expect(companionAmmoMax(state)).toBe(COMPANION.maxAmmo + 30);
    grantTech(state, ['W19']);
    buildNow(state, 'shootingRange', 100, 100, 0);
    expect(companionAimError(state, 10)).toBeCloseTo(7.5 * 0.9, 9);
    expect(getMod(state, 'defender.hit', 0)).toBeCloseTo(0.04, 9);
  });

  it('W16 the magazine stores ammunition; W20 the production line makes it cheaper and faster', () => {
    const state = withTech('W16');
    refreshCapacity(state);
    const cap = state.colony.capacity.ammo;
    buildNow(state, 'magazine', 100, 100, 0);
    refreshCapacity(state);
    expect(state.colony.capacity.ammo).toBe(cap + 900);
    const a = withTech('W16');
    const b = withTech('W20');
    expect(getMod(b, 'craft.cost', 1)).toBeCloseTo(getMod(a, 'craft.cost', 1) * 0.8, 9);
    expect(jobMul(b, 'crafting')).toBeCloseTo(jobMul(a, 'crafting') * 1.15, 9);
  });

  it('W17 sweep tactics: more kills, and more of the sweepers come back', () => {
    const w = EXPEDITION_WEAPONS.find((x) => x.id === 'rifleArmor')!;
    const s = { ath: 5, spd: 5, trait: 'none' as const };
    const a = withTech('W4');
    const b = withTech('W17');
    expect(sweepKillMul(a)).toBe(1);
    expect(sweepRelief(a)).toBe(0);
    expect(sweepKillMul(b)).toBeCloseTo(1.3, 9);
    expect(expeditionKills(w, 4, 0.5, 'sweep', sweepKillMul(b))).toBeGreaterThan(expeditionKills(w, 4, 0.5, 'sweep', sweepKillMul(a)));
    expect(expeditionKills(w, 4, 0.5, 'scavenge', sweepKillMul(b))).toBe(expeditionKills(w, 4, 0.5, 'scavenge', 1));
    const before = returnChance(s, w, 3, 0.5, 0, 'sweep', sweepRelief(a));
    const after = returnChance(s, w, 3, 0.5, 0, 'sweep', sweepRelief(b));
    expect(after - before).toBeCloseTo(0.07, 9);
    expect(returnChance(s, w, 3, 0.5, 0, 'scavenge', sweepRelief(b))).toBe(returnChance(s, w, 3, 0.5, 0, 'scavenge', 0));
  });
});

describe('T1: agriculture', () => {
  const stockAfterGardenHour = (state: GameState): [number, number] => {
    const f0 = state.colony.stock.food;
    const m0 = state.colony.stock.medicine;
    gardenHour(ctxNow(state, null, noop));
    return [state.colony.stock.food - f0, state.colony.stock.medicine - m0];
  };

  it('A10 the kitchen garden gives more; A15 hens and S10 herbs make food and medicine by themselves, each kind once', () => {
    const a = withTech('A1');
    a.colony.stock.food = 0;
    expect(stockAfterGardenHour(a)[0]).toBeCloseTo(COLONY.garden.foodPerDay / 24, 9);
    const b = withTech('A10');
    b.colony.stock.food = 0;
    expect(stockAfterGardenHour(b)[0]).toBeCloseTo((COLONY.garden.foodPerDay * 1.6) / 24, 9);

    const c = withTech('A15', 'S10');
    c.colony.stock.food = 0;
    c.colony.stock.medicine = 0;
    expect(producersOf(c)).toEqual([]);
    buildNow(c, 'coop', 100, 100, 0);
    buildNow(c, 'coop', 110, 100, 0);
    buildNow(c, 'herbGarden', 100, 110, 0);
    expect(producersOf(c).sort()).toEqual([[0, 0.3], [2, 0]]);
    const [food, medicine] = stockAfterGardenHour(c);
    expect(food).toBeCloseTo((getMod(c, 'garden.food', COLONY.garden.foodPerDay) + 2) / 24, 9);
    expect(medicine).toBeCloseTo(0.3 / 24, 9);
  });

  it('A11 the well, A12 the smokehouse, A16 the orchard and A19 / A17 raise what the fields and stores do', () => {
    const state = withTech('A11', 'A12', 'A16');
    const farm = (): number => getMod(state, 'farm.yield', 1);
    const f0 = farm();
    buildNow(state, 'well', 100, 100, 0);
    expect(farm()).toBeCloseTo(f0 * 1.1, 9);
    const use0 = getMod(state, 'food.use', 1);
    refreshCapacity(state);
    const cap0 = state.colony.capacity.food;
    buildNow(state, 'smokehouse', 110, 100, 0);
    refreshCapacity(state);
    expect(getMod(state, 'food.use', 1)).toBeCloseTo(use0 * 0.95, 9);
    expect(state.colony.capacity.food).toBeGreaterThan(cap0 + 100);
    expect(BUILDINGS.orchard!.kind).toBe('field');
    expect(BUILDINGS.orchard!.yieldMul).toBe(1.5);
    const before = getMod(withTech('A12'), 'capacity.food', 100);
    expect(getMod(withTech('A19'), 'capacity.food', 100)).toBeCloseTo(before * 1.25, 9);
    expect(getMod(withTech('A17'), 'farm.yield', 1)).toBeCloseTo(getMod(withTech('A5'), 'farm.yield', 1) * 1.15, 9);
  });

  it('A13 foragers bring more home (and at the outposts); A20 the outposts\' fields give more', () => {
    const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('../public/data/grid.json', import.meta.url), 'utf8')) as GridFile);
    const buf = readFileSync(new URL('../public/data/infection_0.bin', import.meta.url));
    const scenario = decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
    const forage = (ids: string[]): number => {
      const state = createInitialState(7, 1);
      initWorld(state, grid, scenario);
      beginAt(state, grid, findStartCandidates(state.world.cells, grid, stream(state, 'world.start'))[0]!.cell);
      grantTech(state, ids);
      state.colony.survivors = [];
      for (let i = 0; i < 3; i++) person(state, { job: 'scavenging' });
      state.time.minute = 10 * 60;
      const total = (): number => (['wood', 'metal', 'food', 'medicine', 'parts', 'fuel', 'ammo'] as const).reduce((n, r) => n + (state.colony.stock[r] ?? 0), 0);
      const t0 = total();
      for (let i = 0; i < 10; i++) workMinute(ctxNow(state, grid, noop));
      return total() - t0;
    };
    const a = forage(['A1']);
    expect(a).toBeGreaterThan(0);
    expect(forage(['A13'])).toBeCloseTo(a * 1.5, 6);

    const state = withTech('A1');
    const o = outpost(state, { facilities: { field: 1 } });
    const workers = [person(state, { location: { kind: 'outpost', id: o.id } }), person(state, { location: { kind: 'outpost', id: o.id } }), person(state, { location: { kind: 'outpost', id: o.id } })];
    const base = foodMade(state, o, workers, 120);
    const more = withTech('A13', 'A20');
    expect(foodMade(more, o, workers, 120)).toBeGreaterThan(base * 1.3);
    const onlyA20 = withTech('A14', 'A20');
    const onlyA14 = withTech('A14');
    expect(foodMade(onlyA20, o, workers, 120)).toBeCloseTo(foodMade(onlyA14, o, workers, 120) * 1.3, 9);
  });

  it('A14 a field kitchen at an outpost feeds the residents on less; A18 the village sells more for less', () => {
    const state = withTech('A14');
    const o = outpost(state);
    for (let i = 0; i < 4; i++) o.garrison.push(person(state, { location: { kind: 'outpost', id: o.id } }).id);
    const need = outpostFoodNeed(state, o);
    expect(need).toBeGreaterThan(0);
    o.facilities = { kitchen: 1 };
    expect(outpostFoodNeed(state, o)).toBeCloseTo(need * 0.8, 9);
    expect(villageCap(bare())).toBe(COLONY.economy.villageDailyCap);
    const a = withTech('A2');
    const b = withTech('A18');
    expect(villageCap(b)).toBe(COLONY.economy.villageDailyCap + 12);
    expect(getMod(b, 'food.price', 10)).toBeCloseTo(getMod(a, 'food.price', 10) * 0.9, 9);
  });
});

describe('T1: science', () => {
  it('S11 a night\'s sleep heals twice as much and resting more; S12 library, S13 quarantine, S19 battery', () => {
    expect(sleepHealPerHour(bare())).toBe(REST.bed.healPerHour);
    const a = withTech('S1');
    const b = withTech('S11');
    expect(sleepHealPerHour(b)).toBe(REST.bed.healPerHour * 2);
    expect(getMod(b, 'heal.rest', 1)).toBeCloseTo(getMod(a, 'heal.rest', 1) * 1.25, 9);
    const state = withTech('S12', 'S13', 'S19');
    const research = jobMul(state, 'research');
    buildNow(state, 'library', 100, 100, 0);
    expect(jobMul(state, 'research')).toBeCloseTo(research * 1.1, 9);
    expect(getMod(state, 'infection.hours', 10)).toBe(10);
    buildNow(state, 'quarantine', 110, 100, 0);
    expect(getMod(state, 'infection.hours', 10)).toBeCloseTo(15, 9);
    buildNow(state, 'generator', 120, 100, 0);
    const fuel = dailyFuel(state);
    expect(fuel).toBeGreaterThan(0);
    buildNow(state, 'battery', 130, 100, 0);
    expect(dailyFuel(state)).toBeCloseTo(fuel * 0.8, 9);
  });

  it('S14 the engines tuned burn less fuel', () => {
    const a = withTech('S3');
    const b = withTech('S14');
    for (const s of [a, b]) buildNow(s, 'generator', 100, 100, 0);
    expect(dailyFuel(a)).toBeGreaterThan(0);
    expect(dailyFuel(b)).toBeCloseTo(dailyFuel(a) * 0.7, 9);
  });

  it('S15 field medicine: companions out with the player heal every hour, those at home do not get it twice', () => {
    const run = (ids: string[]): [number, number] => {
      const state = withTech(...ids);
      state.player.cell = 999_999; // away from home
      const out = person(state, { hp: 50, location: { kind: 'party' } });
      const home = person(state, { hp: 50 });
      healthHour(ctxNow(state, null, noop));
      return [out.hp, home.hp];
    };
    const [outA, homeA] = run(['S4']);
    const [outB, homeB] = run(['S15']);
    expect(outA).toBe(50);
    expect(outB).toBe(52);
    expect(homeB).toBe(homeA);
    expect(getMod(withTech('S15'), 'expedition.bonus', 0) - getMod(withTech('S4'), 'expedition.bonus', 0)).toBeCloseTo(0.03, 9);
  });

  it('S16 an infirmary at an outpost heals twice as fast and halves the injuries', () => {
    const state = withTech('S16');
    const o = outpost(state);
    expect(facilityMul(o, 'healMul')).toBe(1);
    expect(facilityMul(o, 'hurtMul')).toBe(1);
    o.facilities = { infirmary: 1 };
    expect(facilityMul(o, 'healMul')).toBe(2);
    expect(facilityMul(o, 'hurtMul')).toBe(0.5);
    o.facilities = { infirmary: 1, kitchen: 1 };
    expect(facilityMul(o, 'eatMul')).toBe(0.8);
    expect(facilityMul(o, 'healMul')).toBe(2); // a factor counts once per kind
  });

  it('S17 two more seats and a bigger tank in the jeep; S18 rescues wait longer and the jeep burns less', () => {
    expect(jeepSeats(bare())).toBe(JEEP.seats);
    expect(jeepTank(bare())).toBe(JEEP.tank);
    const state = withTech('S17');
    expect(jeepSeats(state)).toBe(JEEP.seats + 2);
    expect(jeepTank(state)).toBe(JEEP.tank + 10);
    expect(rescueWaitDays(bare())).toBe(JEEP.waitDays);
    const a = withTech('S15');
    const b = withTech('S18');
    expect(rescueWaitDays(b)).toBe(JEEP.waitDays + 3);
    expect(getMod(b, 'jeep.fuel', 1)).toBeCloseTo(getMod(a, 'jeep.fuel', 1) * 0.9, 9);
  });

  it('S20 the cure takes less medicine and the medics work faster', () => {
    const a = withTech('S5a');
    const b = withTech('S20');
    expect(getMod(b, 'cure.medicine', 1)).toBeCloseTo(getMod(a, 'cure.medicine', 1) * 0.7, 9);
    expect(jobMul(b, 'medical')).toBeCloseTo(jobMul(a, 'medical') * 1.2, 9);
  });
});

describe('T1: community', () => {
  it('C10 more candidates wait longer; C13 the pedlars take more ears for less', () => {
    expect(candidateMax(bare())).toBe(COLONY.encounter.maxCandidates);
    expect(candidateWait(bare())).toBe(COLONY.encounter.waitDays);
    const state = withTech('C10');
    expect(candidateMax(state)).toBe(COLONY.encounter.maxCandidates + 4);
    expect(candidateWait(state)).toBe(COLONY.encounter.waitDays + 3);
    const a = withTech('C2');
    const b = withTech('C13');
    expect(supplyDailyEars(b)).toBe(supplyDailyEars(a) + 8);
    expect(supplyPrice(b, 'metal')).toBeCloseTo(supplyPrice(a, 'metal') * 0.9, 9);
  });

  it('C11 cooks: a fed day lifts morale one more; C14 contracts: companions cost less and mind the road less', () => {
    const day = (ids: string[]): [number, number] => {
      const state = withTech(...ids);
      const home = person(state, { morale: 50 });
      const out = person(state, { morale: 50, location: { kind: 'party' } });
      for (const s of [home, out]) {
        s.meals = 3;
        s.missed = 0;
      }
      dailyMorale(ctxNow(state, null, noop));
      return [home.morale, out.morale];
    };
    const [homeA, outA] = day(['C1']);
    const [homeB, outB] = day(['C11']);
    expect(homeB - homeA).toBeCloseTo(1, 9);
    expect(outB - outA).toBeCloseTo(1, 9);
    const [homeC, outC] = day(['C2']);
    const [homeD, outD] = day(['C14']);
    expect(homeD).toBeCloseTo(homeC, 9);
    expect(outD - outC).toBeCloseTo(1, 9);
    expect(companionWageMul(bare())).toBe(COMPANION.wageMul);
    expect(companionWageMul(withTech('C14'))).toBeCloseTo(COMPANION.wageMul * 0.8, 9);
  });

  it('C12 the bathhouse lifts morale; C15 the inn has beds and makes hiring cheaper', () => {
    const state = withTech('C12', 'C15');
    const m0 = moraleBonus(state);
    buildNow(state, 'bathhouse', 100, 100, 0);
    expect(moraleBonus(state)).toBeCloseTo(m0 + 3, 9);
    const beds = bedsTotal(state);
    const p = person(state, { wage: 6 });
    const fee = signingFee(p, state);
    buildNow(state, 'inn', 110, 100, 0);
    expect(bedsTotal(state)).toBe(beds + 4);
    expect(signingFee(p, state)).toBeLessThan(fee);
  });

  it('C16 a meeting hall at an outpost: beds and a better mood; C17 every outpost holds three more', () => {
    const state = withTech('C16');
    const o = outpost(state);
    const cap = outpostCap(o, state);
    expect(cap).toBe(OUTPOST.popCap[1]);
    o.facilities = { hall: 1 };
    expect(outpostCap(o, state)).toBe(cap + 3);
    expect(facilityMorale(o)).toBe(1);
    const other = withTech('C17');
    const p = outpost(other);
    expect(outpostCap(p, other)).toBe(OUTPOST.popCap[1]! + 3);
  });

  it('C18 the social contract: people put up with more before leaving, and cost a little less', () => {
    expect(desertThreshold(bare())).toBe(COLONY.morale.desertBelow);
    const a = withTech('C5');
    const b = withTech('C18');
    expect(desertThreshold(b)).toBe(COLONY.morale.desertBelow - 8);
    expect(getMod(b, 'wage', 10)).toBeCloseTo(getMod(a, 'wage', 10) * 0.95, 9);
    // Fed and homeless (+2 - 3): someone at 16 ends the day at 15 — below 20 but not below 12.
    for (const state of [a, b]) {
      const s = person(state, { morale: 16 });
      s.meals = 3;
      s.missed = 0;
      dailyMorale(ctxNow(state, null, noop));
      expect(s.morale).toBe(15);
      expect(s.lowMoraleDays).toBe(state === a ? 1 : 0);
    }
  });

  it('C19 builders and scavengers work faster; C20 apprenticeship: a new hire learns', () => {
    const a = withTech('C3');
    const b = withTech('C19');
    expect(jobMul(b, 'construction')).toBeCloseTo(jobMul(a, 'construction') * 1.2, 9);
    expect(jobMul(b, 'scavenging')).toBeCloseTo(jobMul(a, 'scavenging') * 1.15, 9);
    expect(workOf(b, BUILDINGS.hut!)).toBe(workOf(a, BUILDINGS.hut!));

    const s = { ath: 4, kno: 6 } as Survivor;
    teach(s);
    expect([s.ath, s.kno]).toEqual([4, 7]);
    const top = { ath: RESEARCH.schoolMax, kno: 2 } as Survivor;
    teach(top);
    expect([top.ath, top.kno]).toEqual([RESEARCH.schoolMax, 2]);

    for (const [ids, gain] of [[['C2'], 0], [['C20'], RESEARCH.apprenticeGain]] as const) {
      const state = withTech(...ids);
      state.colony.stock.ears = 1000;
      const cand = generateSurvivor(state, 'rural', stream(state, 't'));
      cand.ath = 3;
      cand.kno = 5;
      state.colony.candidates.push(cand);
      expect(hasFlag(state, 'apprentice')).toBe(gain > 0);
      expect(hire(ctxNow(state, null, noop), cand.id)).toBeNull();
      const hired = state.colony.survivors.find((x) => x.id === cand.id)!;
      expect(hired.kno).toBe(5 + gain);
      expect(hired.ath).toBe(3);
    }
  });
});

// The technology tree (docs/03_tech_tree.md). Owner: 07 tech & progression.
//
// Everything a node does is declared here as data:
//   unlock    something becomes available (a building, gear for survivors, a job, an outpost tier)
//   modifier  a number somewhere in the game changes: getMod(state, key, base) = (base + adds) * muls
//   flag      a switch that one piece of logic asks about with hasFlag(state, flag)
// sim/research/modifiers.ts compiles the nodes the colony has (plus standing buildings and the
// difficulty) into one table. MOD_KEYS and FLAGS list every key with the place that reads it; the
// integrity test (tests/research.test.ts) rejects a node that uses a key nobody reads.
//
// Names and descriptions are in ui/i18n/ja.ts under `tech.<id>` / `tech.<id>.desc`.

import type { TechCategory } from '../core/types.ts';

/** Every modifier key and where it is read. */
export const MOD_KEYS = {
  // --- the player's weapons (sim/tactical/weapon.ts `weaponOf`). W1: `weapon.*` reaches every firearm,
  // `rifle.*` the rifles (data/weapons.ts cls 'rifle'), `bolt.*` the bolt-action rifles (hunting, sniper, anti-materiel). ---
  'weapon.velocity': 'muzzle velocity of every firearm',
  'weapon.drag': 'air drag per km of every firearm',
  'weapon.sway': 'sway amplitude of every weapon (difficulty) — weapon.ts swayTarget',
  'rifle.zoomMax': 'highest magnification of every rifle scope',
  'rifle.pierce': 'bodies one rifle bullet passes through',
  'bolt.damage': 'damage table factor of the bolt-action rifles',
  'bolt.torso': 'extra factor on torso hits of the bolt-action rifles',
  'bolt.pierce': 'bodies one bolt-action bullet passes through',
  'bolt.velocity': 'muzzle velocity of the bolt-action rifles',
  'bolt.bolt': 'seconds between shots of the bolt-action rifles',
  'bolt.mag': 'magazine size of the bolt-action rifles',
  'bolt.range': 'distance a bolt-action bullet flies (m)',
  'bolt.recoil': 'recoil kick of the bolt-action rifles',
  'bolt.ammoPerShot': 'stock rounds one bolt-action cartridge costs',
  'bolt.sway': 'sway amplitude of the bolt-action rifles — weapon.ts swayTarget',
  'knife.damage': 'knife damage — tactical/combat.ts',
  // --- structures (sim/build) ---
  'moat.work': 'work to dig a moat tile — construction.ts',
  'repair.speed': 'repair work efficiency — construction.ts',
  'wall.hp': 'durability of walls and gates — structures.ts maxHp',
  'defense.hp': 'durability of every defensive structure — structures.ts maxHp',
  'wall.selfRepair': 'share of a wall restored per quiet hour — build/index.ts',
  'build.radius': 'buildable radius around the headquarters (m) — blueprints.ts',
  'tower.range': 'range factor of defenders on towers — defense.ts',
  'capacity.food': 'food storage — structures.ts refreshCapacity',
  // --- defence and raids ---
  'defender.hit': 'hit chance of defenders — defense.ts / raids.ts',
  'ammo.issue': 'rounds defenders and expeditions draw from the stores — defense.ts / expeditions.ts',
  'raid.hordeGain': 'how fast the horde meter fills — world/index.ts',
  'raid.hordeMax': 'largest horde — raids.ts',
  'raid.nightSize': 'size of the nightly approach — raids.ts',
  'zombie.active': 'zombies on a tactical map at once — world/derive.ts',
  // --- colony ---
  'job.all': 'output of every job — jobs.ts jobMul',
  'job.farming': 'farming output', 'job.defense': 'defence output', 'job.scavenging': 'scavenging output',
  'job.construction': 'construction output', 'job.research': 'research output', 'job.crafting': 'crafting output', 'job.medical': 'medical output',
  'farm.yield': 'food per farming point — jobs.ts',
  'farm.seasonMin': 'floor of the season factor — jobs.ts',
  'food.use': 'food eaten per meal — economy.ts',
  'food.price': 'price of food from farmers and villages — economy.ts',
  'food.priceMax': 'upper bound of the price factor — economy.ts',
  wage: 'daily wages — economy.ts payWages',
  'hire.fee': 'signing fee — survivors.ts',
  'colony.popCap': 'people the colony can hold — survivors.ts hire',
  'morale.max': 'upper bound of morale — morale.ts',
  'morale.hungry': 'morale lost to short or missing meals — morale.ts',
  'heal.rest': 'hp regained per hour of rest — morale.ts',
  'cure.medicine': 'medicine per cured infection — morale.ts',
  'infection.chance': 'chance that a bite infects — tactical/zombies.ts, expeditions.ts',
  'infection.hours': 'hours until an infection kills — tactical, expeditions',
  'craft.cost': 'materials per batch of ammunition — economy.ts',
  // --- expeditions and the world ---
  'expedition.radius': 'reach of expeditions in cells — expeditions.ts',
  'expedition.time': 'duration of an expedition — expeditions.ts',
  'expedition.bonus': 'added to the return chance — expeditions.ts',
  'expedition.danger': 'added to the danger of the target — expeditions.ts',
  'travel.time': 'travel time on the strategic map — world/travel.ts',
  'travel.fast': 'fast-travel time — world/travel.ts',
  'jeep.time': 'driving time of the jeep (V1) — world/travel.ts',
  'jeep.fuel': 'fuel the jeep burns per cell (V1) — world/jeep.ts',
  'outpost.supply': 'daily ammunition sent to outposts — outposts.ts',
  // --- T1: the nodes added when the tree was doubled (each read in one place) ---
  'weapon.reload': 'reload time of every firearm of the player — tactical/weapon.ts weaponOf',
  'weapon.noise': 'noise radius of the player\'s shots (W1) — tactical/weapon.ts weaponOf',
  'player.ammoMax': 'rounds the player can carry — colony/stock.ts playerAmmoMax',
  'arrows.max': 'arrows in the player\'s quiver — tactical/loadout.ts quiverMax',
  'arrows.recover': 'share of the arrows that can be used again — tactical/loadout.ts',
  'companion.aim': 'aim error of companions (C1) — tactical/companions.ts',
  'companion.ammo': 'rounds a companion carries at most (C1) — colony/companions.ts',
  'companion.wage': 'wage factor of a companion out with the player (C1) — colony/economy.ts companionWageMul',
  'companion.morale': 'morale a companion gains each day out (C1) — colony/morale.ts',
  'party.heal': 'health companions regain per hour out with the player (C1) — colony/morale.ts healthHour',
  'sweep.kills': 'kills of a sweeping party (E1) — colony/expeditions.ts',
  'sweep.return': 'added to the return chance of a sweeping party (E1) — colony/expeditions.ts',
  'tower.hit': 'hit chance a defender gains on a tower — defense.ts / raids.ts',
  'wire.slow': 'speed factor of a zombie in wire or stakes — tactical/zombies.ts',
  'wire.dps': 'damage per second wire and stakes do — tactical/zombies.ts',
  'raid.warn': 'hours of warning added before a horde — raids.ts warningHours',
  'fuel.use': 'fuel the buildings burn per day — build/index.ts',
  'garden.food': 'food the headquarters\' kitchen garden gives per day — colony/jobs.ts',
  'forage.yield': 'what foragers at home and at outposts gather — colony/jobs.ts, world/autonomy.ts',
  'village.cap': 'food a farming village sells per day — colony/economy.ts',
  'supply.ears': 'ears the pedlars take per day (09b) — colony/economy.ts',
  'supply.price': 'price factor of the pedlars\' goods (09b) — colony/economy.ts',
  'candidate.wait': 'days a candidate waits for an offer — colony/survivors.ts',
  'candidate.max': 'candidates at once — colony/survivors.ts',
  'morale.fed': 'morale for a full meal — colony/morale.ts',
  'desert.below': 'morale below which people start to think of leaving — colony/morale.ts desertThreshold',
  'sleep.heal': 'health the player gets back per hour asleep in a bed (N1) — colony/rest.ts',
  'jeep.seats': 'seats in the jeep (V1) — world/jeep.ts jeepSeats',
  'jeep.tank': 'fuel the jeep\'s tank holds (V1) — world/jeep.ts jeepTank',
  'rescue.wait': 'days rescued people wait where they were left (V1) — colony/rescue.ts rescueWaitDays',
  'outpost.defense': 'defence of every outpost (G1) — world/garrison.ts outpostDefense',
  'outpost.popCap': 'residents every outpost holds (G1) — world/garrison.ts outpostCap',
  'outpost.farm': 'food per point the residents grow (G1) — world/autonomy.ts',
} as const;
export type ModKey = keyof typeof MOD_KEYS;

/** Every flag and where it is read. */
export const FLAGS = {
  'moat.slow': 'zombies beside a moat walk slower — tactical/zombies.ts',
  militia: 'everyone at home fights in a raid — colony/jobs.ts fighters',
  snipers: 'the best defenders on towers shoot far and true — defense.ts',
  'scope.rangefinder': 'distance and hold-over in the scope — ui TacticalLayer',
  'scope.nightVision': 'no night sway penalty, bright scope at night — weapon.ts / render scope',
  'intel.zombies': 'kind and health of the zombie under the reticle; nearby cells are surveyed — ui, research/effects.ts',
  'hire.stats': 'candidates show their stats before hiring — ui Hire',
  'map.forecast': 'seven-day infection forecast on the strategic map — research/forecast.ts',
  'supply.noDelay': 'outpost convoys arrive the same day — outposts.ts',
  'horde.scout': 'a horde is announced a day ahead — raids.ts',
  'intel.scout': 'cells around the base and outposts are fully known — research/effects.ts',
  radio: 'a radio tower calls in a survivor every day — research/effects.ts',
  brewery: 'the tavern turns food into ears — research/effects.ts',
  trade: 'the market earns ears from villages and outposts — research/effects.ts',
  'desert.armed': 'deserters take ammunition with them — morale.ts',
  'ears.receipt': 'half of the ears carried survive the player\'s death — morale.ts',
  'outpost.autonomy': 'outposts grow on their own and pay tax — research/effects.ts',
  federation: 'every outpost adds to all output — jobs.ts jobMul',
  vaccine: 'bites no longer infect; held cells are cleared slowly — research/effects.ts',
  noStarve: 'missing meals no longer cost health — morale.ts',
  'garrison.fed': 'garrisons live off the land: outposts send food home — research/effects.ts',
  education: 'the school teaches: knowledge +1 every 30 days — research/effects.ts',
  turret: 'automatic turrets fire while there is fuel and ammunition — defense.ts',
  apprentice: 'a new hire has been taught: +1 to the better of athletics and knowledge — colony/survivors.ts hire',
} as const;
export type FlagId = keyof typeof FLAGS;

/** T1: `facility` is an outpost facility (data/outposts.ts, G1). */
export type UnlockKind = 'building' | 'gear' | 'job' | 'outpostTier' | 'facility';
export type TechEffect =
  | { kind: 'unlock'; what: UnlockKind; id: string }
  | { kind: 'modifier'; key: ModKey; op: 'add' | 'mul'; value: number }
  | { kind: 'flag'; flag: FlagId };

export interface TechDef {
  id: string;
  cat: TechCategory;
  era: 0 | 1 | 2 | 3;
  /** Research points. */
  cost: number;
  /** All of these must be researched ... */
  req: readonly string[];
  /** ... and at least one of these (when given). */
  any?: readonly string[];
  /** The other side of an exclusive branch: taking this node locks it and whatever needs it. */
  excludes?: string;
  /** One of the three goal technologies (spec §13). */
  goal?: boolean;
  effects: readonly TechEffect[];
}

const B = (id: string): TechEffect => ({ kind: 'unlock', what: 'building', id });
const gear = (id: string): TechEffect => ({ kind: 'unlock', what: 'gear', id });
const mul = (key: ModKey, value: number): TechEffect => ({ kind: 'modifier', key, op: 'mul', value });
const add = (key: ModKey, value: number): TechEffect => ({ kind: 'modifier', key, op: 'add', value });
const flag = (f: FlagId): TechEffect => ({ kind: 'flag', flag: f });
const fac = (id: string): TechEffect => ({ kind: 'unlock', what: 'facility', id });

type Row = [id: string, era: 0 | 1 | 2 | 3, cost: number, req: readonly string[], effects: readonly TechEffect[], extra?: Partial<Pick<TechDef, 'any' | 'excludes' | 'goal'>>];
const rows = (cat: TechCategory, list: Row[]): TechDef[] => list.map(([id, era, cost, req, effects, extra]) => ({ id, cat, era, cost, req, effects, ...extra }));

/**
 * Costs. 07 set them for four researchers on an even allocation without a laboratory; in a played
 * game the researchers multiply and the laboratory, the school and the power plant come on top, so
 * the later eras went by far too fast (09, headless playthroughs: 20 / 35 / 50 days, the declaration
 * around day 90). 09: era 0 x 0.7, era 1 x 2, era 2 x 3, era 3 x 2 — the solid bot on normal now
 * reaches the eras around days 15 / 45 / 90 (docs/balance_log.md has the measurements).
 */
const DEFS: TechDef[] = [
  // ------------------------------------------------------------------ F: fortification
  ...rows('F', [
    ['F1', 0, 210, [], [B('earthwork'), B('gateEarth'), B('moat'), B('hut'), fac('bunk')]],
    ['F2', 0, 280, ['F1'], [B('tower'), fac('watchtower')]],
    // T1: sharpened stakes — cheap wood that holds and hurts what wades through, like wire.
    ['F10', 0, 180, ['F1'], [B('stakes')]],
    ['F11', 0, 220, ['F1'], [mul('repair.speed', 1.3), mul('wall.hp', 1.1)]],
    ['F3', 1, 1200, ['F1'], [B('steelWall'), B('gateSteel'), B('house')]],
    // T1: an alarm bell (two more hours of warning), the watch in shifts, a steel tower, the outposts' rampart, better traps.
    ['F12', 1, 1000, ['F2'], [B('bell')]],
    ['F15', 1, 1000, ['F2'], [add('tower.hit', 0.06)]],
    ['F13', 1, 1400, ['F2', 'F3'], [B('steelTower')]],
    ['F14', 1, 1200, ['F3'], [fac('rampart')]],
    ['F18', 1, 1000, ['F10'], [mul('wire.dps', 2), mul('wire.slow', 0.7)]],
    ['F4a', 1, 2000, ['F2', 'F3'], [mul('moat.work', 0.6), B('drawbridge'), flag('moat.slow')], { excludes: 'F4b' }],
    ['F4b', 1, 2000, ['F2', 'F3'], [B('barbedWire'), mul('wall.hp', 1.25), mul('repair.speed', 1.5)], { excludes: 'F4a' }],
    ['F5', 2, 2700, ['F3'], [B('concreteWall'), B('gateConcrete'), B('apartment'), add('build.radius', 60)]],
    ['F6a', 2, 3600, ['F4a', 'F5'], [B('waterMoat')]],
    ['F6b', 2, 3600, ['F4b', 'F5'], [add('wall.selfRepair', 0.01)]],
    ['F7a', 2, 4800, ['F5'], [B('turret'), flag('turret')], { excludes: 'F7b' }],
    ['F7b', 2, 4800, ['F5'], [flag('militia')], { excludes: 'F7a' }],
    // T1: a concrete pillbox, floodlights, the walls thickened, the outposts turned into forts.
    ['F16', 2, 3000, ['F5'], [B('bunker')]],
    ['F17', 2, 2600, ['F5'], [B('floodlight')]],
    ['F19', 2, 2400, ['F5'], [mul('wall.hp', 1.15), add('build.radius', 30)]],
    ['F20', 2, 2600, ['F14'], [mul('outpost.defense', 1.3)]],
    ['F8', 3, 6000, [], [add('build.radius', 120), mul('tower.range', 1.25)], { any: ['F6a', 'F6b'] }],
    ['F9', 3, 10000, ['F8'], [mul('defense.hp', 1.5)], { any: ['F7a', 'F7b'], goal: true }],
  ]),
  // ------------------------------------------------------------------ W: weapons
  ...rows('W', [
    ['W1', 0, 210, [], [gear('melee'), mul('knife.damage', 1.5)]],
    ['W2', 0, 280, ['W1'], [B('workshop'), fac('workshop')]],
    // T1: the player's guns kept in order (reloads), and a bandolier (more rounds carried).
    ['W10', 0, 180, ['W1'], [mul('weapon.reload', 0.8)]],
    ['W11', 0, 220, ['W1'], [add('player.ammoMax', 50)]],
    ['W3', 1, 1200, ['W1'], [gear('bow')]],
    ['W4', 1, 1600, ['W2'], [gear('pistol'), gear('rifleArmor')]],
    // T1: shotguns for parties and defenders, a suppressor, better arrows, companions who can shoot, a magazine.
    ['W12', 1, 1200, ['W2'], [gear('shotgun')]],
    ['W13', 1, 1000, ['W2'], [mul('weapon.noise', 0.7)]],
    ['W16', 1, 1000, ['W2'], [B('magazine')]],
    ['W14', 1, 1000, ['W3'], [add('arrows.max', 15), add('arrows.recover', 0.15)]],
    ['W15', 1, 1200, ['W3'], [mul('companion.aim', 0.75), add('companion.ammo', 30)]],
    // W1: W5 works on the bolt-action rifles (data/weapons.ts `bolt`), W6a on every rifle scope, W6b on every firearm.
    // One shot, one kill — even through a row of them. Slow, loud on the shoulder, and hungry.
    // 09: 3 -> 2 rounds a shot. Ammunition is what the whole economy is short of; at 3 the large calibre cost
    // twice the rounds per kill of the plain rifle (4.6 against 2.2 for an average shot), at 2 it costs 1.4 times.
    ['W5a', 1, 2000, ['W4'], [mul('bolt.damage', 2), add('bolt.pierce', 2), mul('bolt.velocity', 1.1), mul('bolt.bolt', 1.5), mul('bolt.sway', 1.2), mul('bolt.recoil', 1.5), mul('bolt.ammoPerShot', 2)], { excludes: 'W5b' }],
    // Ten rounds as fast as the trigger goes. Each one does a little less and stops in the first body.
    ['W5b', 1, 2000, ['W4'], [add('bolt.mag', 5), mul('bolt.bolt', 0.35 / 1.2), mul('bolt.torso', 0.85), add('bolt.pierce', -1), add('bolt.range', -100), mul('bolt.recoil', 0.7)], { excludes: 'W5a' }],
    ['W6a', 2, 3600, ['W4'], [mul('rifle.zoomMax', 2), flag('scope.rangefinder')], { excludes: 'W6b' }],
    ['W6b', 2, 3600, ['W4'], [add('rifle.pierce', 2), mul('weapon.velocity', 1.1), mul('weapon.drag', 0.8), mul('craft.cost', 0.6)], { excludes: 'W6a' }],
    ['W7', 2, 4200, [], [flag('scope.nightVision')], { any: ['W6a', 'W6b'] }],
    // T1: sweeping as a drill, automatic rifles, a firing range, ammunition by the crate.
    ['W17', 2, 2600, ['W4'], [mul('sweep.kills', 1.3), add('sweep.return', 0.07)]],
    ['W18', 2, 3000, ['W4'], [gear('rifleAuto')]],
    ['W19', 2, 2400, ['W4'], [B('shootingRange')]],
    ['W20', 2, 2600, ['W16'], [mul('craft.cost', 0.8), mul('job.crafting', 1.15)]],
    ['W8', 3, 6000, ['W7'], [mul('ammo.issue', 0.5), add('expedition.bonus', 0.05)]],
    ['W9', 3, 7000, ['W8'], [flag('snipers')]],
  ]),
  // ------------------------------------------------------------------ A: agriculture
  ...rows('A', [
    ['A1', 0, 210, [], [B('farm'), fac('field')]],
    ['A2', 0, 280, ['A1'], [B('storehouse'), mul('capacity.food', 1.5), fac('store')]],
    // T1: the kitchen garden of the headquarters dug wider, and a well.
    ['A10', 0, 180, ['A1'], [mul('garden.food', 1.6)]],
    ['A11', 0, 220, ['A1'], [B('well')]],
    ['A3', 1, 1200, ['A1'], [mul('farm.yield', 1.3)]],
    // T1: a smokehouse, hunting and gathering, the outposts' kitchen, a hen house, preserves.
    ['A12', 1, 1000, ['A2'], [B('smokehouse')]],
    ['A13', 1, 1000, ['A1'], [mul('forage.yield', 1.5)]],
    ['A14', 1, 1200, ['A3'], [fac('kitchen')]],
    ['A15', 1, 1000, ['A3'], [B('coop')]],
    ['A19', 1, 1200, ['A12'], [mul('capacity.food', 1.25), mul('farm.yield', 1.05)]],
    ['A4a', 1, 2000, ['A3'], [B('ranch')], { excludes: 'A4b' }],
    ['A4b', 1, 2000, ['A3'], [B('greenhouse')], { excludes: 'A4a' }],
    ['A5', 2, 2700, ['A3'], [mul('job.farming', 1.4)]],
    ['A6a', 2, 3600, ['A2'], [add('expedition.radius', 2), mul('expedition.time', 0.8), flag('garrison.fed')], { any: ['A4a', 'A4b'], excludes: 'A6b' }],
    ['A6b', 2, 3600, ['A2'], [B('tavern'), flag('brewery')], { any: ['A4a', 'A4b'], excludes: 'A6a' }],
    // T1: an orchard, irrigation, an agreement with the farming villages, the outposts' fields cleared.
    ['A16', 2, 2600, ['A5'], [B('orchard')]],
    ['A17', 2, 2400, ['A5'], [mul('farm.yield', 1.15), mul('job.farming', 1.1)]],
    ['A18', 2, 2400, ['A2'], [add('village.cap', 12), mul('food.price', 0.9)]],
    ['A20', 2, 2600, ['A14'], [mul('outpost.farm', 1.3)]],
    ['A7', 3, 6000, ['A5'], [mul('farm.yield', 1.5), add('farm.seasonMin', 0.7)]],
    ['A8', 3, 7000, ['A7'], [mul('food.priceMax', 1.2 / 2.5), flag('noStarve')]],
  ]),
  // ------------------------------------------------------------------ S: science & medicine
  ...rows('S', [
    ['S1', 0, 210, [], [mul('heal.rest', 2)]],
    ['S2', 0, 280, ['S1'], [flag('intel.zombies')]],
    // T1: a herb garden (a little medicine every day), and sleep that heals (N1's bed).
    ['S10', 0, 180, ['S1'], [B('herbGarden')]],
    ['S11', 0, 220, ['S1'], [mul('sleep.heal', 2), mul('heal.rest', 1.25)]],
    ['S3', 1, 1200, [], [B('lab')]],
    ['S4', 1, 1600, ['S1'], [B('clinic'), { kind: 'unlock', what: 'job', id: 'medical' }]],
    // P1: S5a and S5b are no longer one or the other (the owner: no reason to choose between the serum and the power grid).
    ['S5a', 1, 2000, ['S3', 'S4'], [mul('infection.chance', 0.4), mul('cure.medicine', 0.5)]],
    ['S5b', 1, 2000, ['S3', 'S4'], [B('generator'), mul('job.crafting', 1.3), mul('job.all', 1.1)]],
    // T1: a reading room, a quarantine hut, saving fuel, a first-aid kit for the party, the outposts' sick bay.
    ['S12', 1, 1200, ['S3'], [B('library')]],
    ['S14', 1, 1000, ['S3'], [mul('fuel.use', 0.7)]],
    ['S13', 1, 1000, ['S4'], [B('quarantine')]],
    ['S15', 1, 1000, ['S4'], [add('party.heal', 2), add('expedition.bonus', 0.03)]],
    ['S16', 1, 1200, ['S4'], [fac('infirmary')]],
    ['S6a', 2, 3600, ['S5a'], [B('hospital'), mul('infection.hours', 3.5)]],
    ['S6b', 2, 3600, ['S5b'], [B('powerPlant')]],
    ['S7a', 2, 4200, ['S6a'], [flag('map.forecast')]],
    // V1: the workshop also keeps the jeep in trim (walking and fast travel have their own factors: a car is not made faster by them).
    ['S7b', 2, 4200, ['S6b'], [mul('travel.time', 0.4), mul('travel.fast', 0.5), mul('jeep.time', 0.7), mul('jeep.fuel', 0.7), flag('supply.noDelay')]],
    // T1: the jeep rebuilt (two more seats, a larger tank), rescue drills, batteries, medicine made at home.
    ['S17', 2, 2600, ['S5b'], [add('jeep.seats', 2), add('jeep.tank', 10)]],
    ['S18', 2, 2400, ['S15'], [add('rescue.wait', 3), mul('jeep.fuel', 0.9)]],
    ['S19', 2, 3000, ['S6b'], [B('battery')]],
    ['S20', 2, 2400, ['S5a'], [mul('cure.medicine', 0.7), mul('job.medical', 1.2)]],
    ['S8', 3, 6000, [], [B('school'), flag('education')], { any: ['S6a', 'S6b'] }],
    ['S9', 3, 10000, ['S7a', 'S8'], [mul('infection.chance', 0), flag('vaccine')], { goal: true }],
  ]),
  // ------------------------------------------------------------------ C: society & economy
  ...rows('C', [
    ['C1', 0, 210, [], [B('canteen'), mul('food.use', 0.95), mul('morale.hungry', 0.7)]],
    ['C2', 0, 280, ['C1'], [mul('hire.fee', 0.7), flag('hire.stats')]],
    // T1: a call for people (candidates wait longer, more of them), and living together (meals cheer more).
    ['C10', 0, 180, ['C1'], [add('candidate.wait', 3), add('candidate.max', 4)]],
    ['C11', 0, 220, ['C1'], [add('morale.fed', 1), mul('morale.hungry', 0.85)]],
    ['C3', 1, 1200, [], [{ kind: 'unlock', what: 'outpostTier', id: '2' }, mul('outpost.supply', 1.5)]],
    ['C4a', 1, 2000, ['C1', 'C3'], [B('market'), flag('trade'), mul('food.price', 0.8), mul('wage', 1.1)], { excludes: 'C4b' }],
    ['C4b', 1, 2000, ['C1', 'C3'], [B('barracks'), mul('wage', 0.75), mul('job.all', 1.1), mul('morale.max', 0.8), flag('desert.armed')], { excludes: 'C4a' }],
    // T1: a bathhouse, regular pedlars, rules for danger money, an inn, apprentices.
    ['C12', 1, 1000, ['C1'], [B('bathhouse')]],
    ['C13', 1, 1000, ['C2'], [add('supply.ears', 8), mul('supply.price', 0.9)]],
    ['C14', 1, 1000, ['C2'], [mul('companion.wage', 0.8), add('companion.morale', 1)]],
    ['C20', 1, 1200, ['C2'], [flag('apprentice')]],
    ['C15', 1, 1200, ['C3'], [B('inn')]],
    ['C5', 2, 2700, ['C3'], [{ kind: 'unlock', what: 'outpostTier', id: '3' }, B('monument'), add('colony.popCap', 1000)]],
    ['C6a', 2, 3600, ['C5'], [B('radio'), flag('radio'), mul('raid.hordeGain', 1.5)], { excludes: 'C6b' }],
    ['C6b', 2, 3600, ['C5'], [flag('horde.scout'), flag('intel.scout'), add('expedition.danger', -0.1)], { excludes: 'C6a' }],
    ['C7', 2, 4200, [], [mul('wage', 0.9), flag('ears.receipt')], { any: ['C4a', 'C4b'] }],
    // T1: the outposts' meeting hall, settlers encouraged, law and order, work organised.
    ['C16', 2, 2600, ['C5'], [fac('hall')]],
    ['C17', 2, 2400, ['C3'], [add('outpost.popCap', 3)]],
    ['C18', 2, 2400, ['C5'], [add('desert.below', -8), mul('wage', 0.95)]],
    ['C19', 2, 2600, ['C3'], [mul('job.construction', 1.2), mul('job.scavenging', 1.15)], { any: ['C4a', 'C4b'] }],
    ['C8', 3, 6000, ['C5'], [flag('outpost.autonomy')]],
    ['C9', 3, 10000, ['C8', 'C7'], [flag('federation')], { goal: true }],
  ]),
];

export const TECHS: Readonly<Record<string, TechDef>> = Object.fromEntries(DEFS.map((d) => [d.id, d]));
export const TECH_LIST: readonly TechDef[] = DEFS;
export const GOAL_TECHS: readonly string[] = DEFS.filter((d) => d.goal).map((d) => d.id);

/** Numbers of the research system and of the tech effects that are behaviour rather than a modifier. */
export const RESEARCH = {
  /**
   * Nodes of the current era (all categories together) that open the next one: survival, settlement,
   * rebuilding. T1: the tree was doubled (56 -> 111 nodes, 20 / 42 / 39 of them in these eras) and the
   * figures went from six of every era to these, at most half of what each era offers; the eras still
   * come around the days of 09 (docs/balance_log.md §17).
   */
  nodesPerEra: [10, 12, 12] as readonly number[],
  /** People the colony can hold before C5 (administration) lifts the limit. */
  popCap: 30,
  /** Sway factor at night without night-vision gear (W7), below this share of daylight. */
  nightSway: 1.25,
  nightBelow: 0.3,
  /** F4a: speed factor of zombies on a tile next to a moat. */
  moatSlow: 0.8,
  /** F7a: a turret fires like a defender with this weapon, this skill and this range; rounds per shot. */
  turret: { range: 45, interval: 1.5, hit: 0.45, damage: 55, headshot: 0.15, ammo: 1 },
  /** F7b: militia fight at this share of their defence output. */
  militiaShare: 0.5,
  /** W9: this many of the best defenders on towers become snipers. */
  snipers: { count: 3, range: 2.5, hit: 0.3, headshot: 0.6 },
  /** S2 / C6b: cells around the base (and outposts) that are surveyed every day, and how well. */
  surveyRadius: 4,
  scoutRadius: 6,
  /** S7a: days the forecast looks ahead. */
  forecastDays: 7,
  /** S8: days between lessons, and the ceiling. */
  schoolDays: 30,
  schoolMax: 10,
  /** T1 apprenticeship (C20): a new hire gains this on the better of athletics and knowledge, up to schoolMax. The wage stays what was agreed. */
  apprenticeGain: 1,
  /** S9: share of the zombies in held cells (home, outposts) that dies every day. */
  vaccineClear: 0.05,
  /** A6a: food an outpost sends home per garrison member and day. */
  garrisonFood: 0.5,
  /** A6b: the tavern turns this share of the day's food need into drink, sold at this many ears per food. */
  brewShare: 0.1,
  brewEars: 1, // 07e: ear amounts in this block are one sixth of the 07 values (6 / 4 / 3 / 5)
  /** C4a: ears per day from each trading partner (a village in reach, every outpost), with a market standing. */
  tradeEars: 0.7,
  /** C4b: rounds a deserter takes along. */
  desertAmmo: 20,
  /** C6a: how far the radio reaches for people in hiding (cells). */
  radioRadius: 6,
  /** C7: share of the carried ears that survives the player's death. */
  receiptShare: 0.5,
  /** C8: days between an outpost's free upgrades, and ears of tax per tier and day. */
  autonomyDays: 10,
  taxPerTier: 0.5,
  /** C9: morale for everyone when the charter is signed, and output per outpost (capped). */
  federationMorale: 15,
  federationPerOutpost: 0.02,
  federationMax: 0.2,
  /** Outposts (spec §8): tier 2+ extends the expedition reach by this; tier n watches n-1 cells around; tier 3 farms and trades. */
  outpostReach: 1,
  outpostFood: 3,
  outpostEars: 0.8,
  /**
   * Victory (spec §13): the era, a goal technology, and B1: this many prefectures conquered (their
   * bosses beaten and every cell cleared). Set from the bot's founding days (docs/balance_log.md §18).
   */
  victory: { era: 3, prefectures: 6 },
} as const;

/** Modifiers by difficulty (low / normal / high), merged into getMod. */
export const DIFFICULTY_MODS: readonly (readonly TechEffect[])[] = [
  [mul('weapon.sway', 0.8), mul('raid.hordeGain', 0.75), mul('raid.nightSize', 0.7), mul('zombie.active', 0.8), mul('raid.hordeMax', 160 / 300)],
  [],
  [mul('weapon.sway', 1.25), mul('raid.hordeGain', 1.3), mul('raid.nightSize', 1.3), mul('zombie.active', 1.2), mul('raid.hordeMax', 500 / 300)],
];

/** Nodes that can never be taken once `id` has been: its exclusive partner and everything that needs a locked node. */
export function locksOf(id: string, done: readonly string[] = []): string[] {
  const start = TECHS[id]?.excludes;
  if (!start) return [];
  const locked = new Set<string>([start]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const t of DEFS) {
      if (locked.has(t.id) || done.includes(t.id) || t.id === id) continue;
      if (t.req.some((r) => locked.has(r)) || (t.any !== undefined && t.any.every((r) => locked.has(r)))) {
        locked.add(t.id);
        changed = true;
      }
    }
  }
  return [...locked];
}

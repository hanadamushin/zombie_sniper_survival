// P2: the smaller clearing of the base, felling its trees (wood, room to build), levelling a building
// site on uneven ground, and saves from before the clearing shrank.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { deserialize, migrate, serialize } from '../src/core/save.ts';
import { createInitialState, emptyInputFrame, STATE_VERSION, type GameState, type InputFrame, type StaticGrid } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { BUILD, BUILDINGS, footprint } from '../src/data/buildings.ts';
import { TACTICAL } from '../src/data/tactical.ts';
import { homeRadii } from '../src/gen/builder.ts';
import { generateTacticalMap, type TacticalMap } from '../src/gen/index.ts';
import { foundBase, homeFlatOf, placeBlueprint, placementError } from '../src/sim/build/blueprints.ts';
import { construct, workOf } from '../src/sim/build/construction.ts';
import { felledOn, fellSeconds, fellTree, fellWood, gradeError, groundRev, siteGrade, stumpsOn, syncGround, treeInReach, treesIn } from '../src/sim/build/ground.ts';
import { ctxNow } from '../src/sim/colony/stock.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { areaOf, areaParams } from '../src/sim/tactical/area.ts';
import { heightAt, pushOut, segmentHitsStatic } from '../src/sim/tactical/collision.ts';
import { fellableTree, fellingId } from '../src/sim/tactical/combat.ts';
import { placePlayer } from '../src/sim/tactical/player.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt } from '../src/sim/world/start.ts';

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const scenario = (() => {
  const buf = readFileSync(new URL('infection_0.bin', DATA));
  return decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
})();
const W = grid.gridW;
const INLAND = grid.landIds.find((id) => ['rural', 'forest'].includes(grid.cells[id]!.land) && grid.cells[id + 1] && grid.cells[id - 1] && grid.cells[id + W] && grid.cells[id - W])!;
const DT = BALANCE.time.fixedStep;
const idle = emptyInputFrame();
const MID = TACTICAL.size / 2;
const TILE = TACTICAL.tile;

interface Game {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  map(): TacticalMap;
}

/** A new game at INLAND, its home area built, no zombies about. `legacy`: a base from before P2. */
function game(seed = 21, legacy = false): Game {
  const state = createInitialState(seed, 1);
  initWorld(state, grid, scenario);
  beginAt(state, grid, INLAND);
  if (legacy) state.world.homeFlat = TACTICAL.homeLegacy.flat;
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  sim.tick(state, DT, idle);
  sim.tick(state, DT, idle);
  state.tactical!.zombies.length = 0;
  areaOf(state)!.dynamic.clear();
  state.tactical!.spawnT = 1e9;
  return { state, sim, events, map: () => areaOf(state)!.map };
}

const homeMap = (land: 'rural' | 'forest' | 'mountain' | 'suburb', seed: number, homeFlat?: number): TacticalMap =>
  generateTacticalMap({ mapSeed: seed, land, isHome: true, lootSpots: 6, ...(homeFlat !== undefined ? { homeFlat } : {}) });

const dist = (x: number, z: number): number => Math.hypot(x - MID, z - MID);

/** The standing tree nearest to the middle of the map. */
function nearestTree(map: TacticalMap): number {
  let best = -1;
  for (let i = 0; i < map.trees.n; i++) {
    if (felledOn(map).has(i)) continue;
    if (best < 0 || dist(map.trees.x[i]!, map.trees.z[i]!) < dist(map.trees.x[best]!, map.trees.z[best]!)) best = i;
  }
  return best;
}

/** Stand the player beside a tree (on the side towards the base). */
function standAt(g: Game, tree: number): void {
  const map = g.map();
  const x = map.trees.x[tree]!, z = map.trees.z[tree]!;
  const d = dist(x, z) || 1;
  placePlayer(g.state.player, map, x - ((x - MID) / d) * 1.2, z - ((z - MID) / d) * 1.2, 0);
}

const hold = (held: boolean): InputFrame => ({ ...idle, interactHeld: held });

describe('P2: the clearing of the base', () => {
  it('is 60 m of level ground with trees right outside it; buildings and roads keep the old 120 m', () => {
    expect(TACTICAL.homeFlatRadius).toBe(60);
    for (const land of ['rural', 'forest', 'mountain', 'suburb'] as const) {
      const map = homeMap(land, 77);
      const R = homeRadii(map.params);
      expect(R).toMatchObject({ flat: 60, keep: 120, legacy: false });
      const level = heightAt(map, MID, MID);
      for (let a = 0; a < 16; a++) for (const r of [10, 30, 56]) expect(Math.abs(heightAt(map, MID + Math.cos(a) * r, MID + Math.sin(a) * r) - level)).toBeLessThan(0.06);
      let inside = 0, belt = 0;
      for (let i = 0; i < map.trees.n; i++) {
        const d = dist(map.trees.x[i]!, map.trees.z[i]!);
        if (d <= R.flat + TACTICAL.homeGrove.gap) inside++;
        else if (d < R.flat + TACTICAL.homeGrove.gap + TACTICAL.homeGrove.width) belt++;
      }
      expect(inside, land).toBe(0);
      // The belt: at least half of what its density asks for over the two thirds of the ring outside the lanes.
      const ring = Math.PI * ((R.flat + 80) ** 2 - (R.flat + 5) ** 2) / 10000;
      expect(belt, land).toBeGreaterThan(ring * TACTICAL.homeGrove.treesPerHa * 0.3);
      // The nearest trees stand within a few steps of the clearing's edge.
      expect(dist(map.trees.x[nearestTree(map)]!, map.trees.z[nearestTree(map)]!), land).toBeLessThan(R.flat + 20);
      for (const b of map.buildings) {
        if (b.kind === 'tower') continue;
        expect(Math.hypot(Math.max(b.x0 - MID, 0, MID - b.x1), Math.max(b.z0 - MID, 0, MID - b.z1)), land).toBeGreaterThanOrEqual(120);
      }
    }
  });

  it('a base founded before P2 has exactly the map it had (120 m, no belt of trees)', () => {
    const old = homeMap('forest', 77, TACTICAL.homeLegacy.flat);
    expect(homeRadii(old.params)).toMatchObject({ flat: 120, blend: 210, keep: 120, legacy: true });
    const level = heightAt(old, MID, MID);
    for (let a = 0; a < 16; a++) expect(Math.abs(heightAt(old, MID + Math.cos(a) * 116, MID + Math.sin(a) * 116) - level)).toBeLessThan(0.05);
    for (let i = 0; i < old.trees.n; i++) expect(dist(old.trees.x[i]!, old.trees.z[i]!)).toBeGreaterThan(128);
    // Another area (not the base) does not change with the clearing at all.
    const away = generateTacticalMap({ mapSeed: 77, land: 'rural', isHome: false, lootSpots: 6 });
    const awayOld = generateTacticalMap({ mapSeed: 77, land: 'rural', isHome: false, lootSpots: 6, homeFlat: 120 });
    expect(Array.from(away.height.subarray(0, 4000))).toEqual(Array.from(awayOld.height.subarray(0, 4000)));
    expect(away.trees.n).toBe(awayOld.trees.n);
    expect(away.roads).toEqual(awayOld.roads);
  });

  it('the buildings of the first days fit on the clearing as they are', () => {
    const state = createInitialState(5, 1);
    state.world.homeCell = 0;
    state.flags.unlockAll = true;
    foundBase(state);
    expect(homeFlatOf(state)).toBe(60);
    for (const st of state.build.structures) {
      const [w, d] = footprint(BUILDINGS[st.def]!, st.rot);
      for (const [x, y] of [[st.tx, st.ty], [st.tx + w, st.ty + d]]) expect(dist(x! * TILE, y! * TILE)).toBeLessThan(60);
    }
    // Without the map (the player away) only the clearing is built on: beds, tents, a hut, a storehouse,
    // a workshop, a tower, a second field and the fence round the headquarters all have room there.
    const [hx, hy] = [BUILD.start.hq[0] + 1, BUILD.start.hq[1] + 1];
    const put = (def: string, tx: number, ty: number): void => {
      expect(placementError(state, null, def, tx, ty, 0), `${def} ${tx},${ty}`).toBeNull();
      expect(placeBlueprint(state, null, () => {}, def, tx, ty, 0)).toBeNull();
    };
    put('bed', hx - 4, hy - 2);
    put('tent', hx - 4, hy);
    put('hut', hx - 7, hy - 5);
    put('storehouse', hx - 7, hy + 2);
    put('workshop', hx + 3, hy - 6);
    put('tower', hx - 2, hy - 2);
    put('farm', hx - 2, hy + 4);
    for (let k = -3; k <= 3; k++) put('palisade', hx + k, hy - 9);
    // Past the edge the map is needed (the trees and the slope have to be known).
    expect(placementError(state, null, 'hut', hx + 15, hy, 0)).toBe('needMap');
    expect(state.build.structures.every((s) => s.pad === undefined)).toBe(true);
  });
});

describe('P2: felling the trees of the base', () => {
  it('hold E beside a tree: wood into the stores, the tree gone from movement, sight and placement, a stump left', () => {
    const g = game();
    const map = g.map();
    expect(map.params.isHome).toBe(true);
    // The nearest tree that stands alone (nothing else within 4 m to bump into).
    const alone = (i: number): boolean => {
      for (let k = 0; k < map.trees.n; k++) if (k !== i && Math.hypot(map.trees.x[k]! - map.trees.x[i]!, map.trees.z[k]! - map.trees.z[i]!) < 4) return false;
      if (map.solids.some((q) => q.x0 < map.trees.x[i]! + 4 && q.x1 > map.trees.x[i]! - 4 && q.z0 < map.trees.z[i]! + 4 && q.z1 > map.trees.z[i]! - 4)) return false; // (a rock, a wall)
      return true;
    };
    let tree = -1;
    for (let i = 0; i < map.trees.n; i++) if (alone(i) && (tree < 0 || dist(map.trees.x[i]!, map.trees.z[i]!) < dist(map.trees.x[tree]!, map.trees.z[tree]!))) tree = i;
    const tx = map.trees.x[tree]!, tz = map.trees.z[tree]!;
    // The trunk stops a walker.
    const feet = map.trees.y[tree]!;
    const bump: [number, number] = [tx - 0.1, tz];
    expect(pushOut(map, bump, 0.35, feet, 1.8)).toBe(true);
    expect(Math.hypot(bump[0] - tx, bump[1] - tz)).toBeGreaterThan(0.35);
    // ... and a bullet.
    const shot = (): boolean => segmentHitsStatic(map, [tx - 3, feet + 1, tz], [tx + 3, feet + 1, tz]);
    expect(shot()).toBe(true);
    standAt(g, tree);
    expect(fellableTree(g.state)).toBe(tree);
    const wood0 = g.state.colony.stock.wood;
    const need = fellSeconds(map, tree);
    expect(need).toBeGreaterThanOrEqual(BUILD.fell.seconds[0]!);
    expect(need).toBeLessThanOrEqual(BUILD.fell.seconds[1]!);
    // Half the time, then letting go, starts over.
    for (let t = 0; t < need / 2; t += DT) g.sim.tick(g.state, DT, hold(true));
    expect(g.state.player.aim.interactId).toBe(fellingId(tree));
    expect(g.state.player.aim.interactT).toBeGreaterThan(need / 2 - 0.2);
    g.sim.tick(g.state, DT, hold(false));
    expect(g.state.player.aim.interactT).toBe(0);
    expect(g.state.build.felled ?? []).toEqual([]);
    for (let t = 0; t < need + 0.1; t += DT) g.sim.tick(g.state, DT, hold(true));
    expect(g.state.build.felled).toEqual([tree]);
    const wood = fellWood(map, tree);
    expect(wood).toBeGreaterThanOrEqual(BUILD.fell.wood[0]!);
    expect(wood).toBeLessThanOrEqual(BUILD.fell.wood[1]!);
    expect(g.state.colony.stock.wood).toBe(Math.min(g.state.colony.capacity.wood, wood0 + wood));
    const ev = g.events.find((e) => e.type === 'treeFelled');
    expect(ev).toMatchObject({ tree, wood });
    // Gone from the map: nothing to bump into, nothing within reach, its stump shows.
    expect(felledOn(map).has(tree)).toBe(true);
    expect(stumpsOn(map)).toEqual([tree]);
    expect(groundRev(map)).toBeGreaterThan(0);
    const through: [number, number] = [tx - 0.1, tz];
    pushOut(map, through, 0.35, feet, 1.8);
    expect(through).toEqual([tx - 0.1, tz]);
    expect(shot()).toBe(false);
    expect(treeInReach(map, tx, feet, tz, 0.5)).toBe(-1);
    expect(fellableTree(g.state)).not.toBe(tree);
    // The same tree is not felled twice.
    expect(fellTree(g.state, map, tree)).toBe(0);
    expect(g.state.build.felled).toEqual([tree]);
  });

  it('a bigger tree takes longer and gives more', () => {
    const map = homeMap('forest', 5);
    let small = 0, big = 0;
    for (let i = 0; i < map.trees.n; i++) {
      if (map.trees.h[i]! < map.trees.h[small]!) small = i;
      if (map.trees.h[i]! > map.trees.h[big]!) big = i;
    }
    expect(fellSeconds(map, big)).toBeGreaterThan(fellSeconds(map, small));
    expect(fellWood(map, big)).toBeGreaterThan(fellWood(map, small));
  });

  it('only at the base: not in another area', () => {
    const g = game();
    const map = g.map();
    const tree = nearestTree(map);
    standAt(g, tree);
    g.state.flags.range = true;
    expect(fellableTree(g.state)).toBe(-1);
    delete g.state.flags.range;
    const home = g.state.world.homeCell;
    g.state.world.homeCell = home! + 1; // (as if this were not the base)
    expect(fellableTree(g.state)).toBe(-1);
    g.state.world.homeCell = home;
    expect(fellableTree(g.state)).toBe(tree);
  });

  it('felled trees survive save and load, and a second game on the same map gets its trees back', () => {
    const g = game(21);
    const map = g.map();
    const a = nearestTree(map);
    fellTree(g.state, map, a);
    const b = nearestTree(map);
    fellTree(g.state, map, b);
    expect(serialize(g.state)).toContain('"felled"');
    const loaded = deserialize(serialize(g.state));
    expect(loaded.version).toBe(STATE_VERSION);
    expect(loaded.build.felled).toEqual([a, b]);
    const sim = createSim({ grid });
    sim.tick(loaded, DT, idle);
    const again = areaOf(loaded)!.map;
    expect(felledOn(again).has(a) && felledOn(again).has(b)).toBe(true);
    expect(treeInReach(again, again.trees.x[a]!, again.trees.y[a]!, again.trees.z[a]!, 0.5)).toBe(-1);
    // A new game with the same seed shares the cached map: its trees all stand again.
    const fresh = game(21);
    expect(fresh.map()).toBe(again);
    syncGround(fresh.state, fresh.map());
    expect(felledOn(fresh.map()).size).toBe(0);
    expect(treeInReach(again, again.trees.x[a]!, again.trees.y[a]!, again.trees.z[a]!, 0.5)).toBe(a);
  });
});

describe('P2: building on what was cleared', () => {
  /** A hut-sized site outside the clearing with trees on it and a slope that can be levelled. */
  function woodedSite(g: Game, def = 'hut'): { tx: number; ty: number; trees: number[] } {
    const map = g.map();
    const [w, d] = footprint(BUILDINGS[def]!, 0);
    for (let r = 17; r < 26; r++) {
      for (let k = 0; k < 64; k++) {
        const a = (k / 64) * Math.PI * 2;
        const tx = Math.round(MID / TILE + Math.cos(a) * r), ty = Math.round(MID / TILE + Math.sin(a) * r);
        const trees = treesIn(map, tx * TILE, ty * TILE, (tx + w) * TILE, (ty + d) * TILE);
        if (trees.length === 0) continue;
        if (placementError(g.state, map, def, tx, ty, 0) !== 'tree') continue;
        const grade = siteGrade(map, tx, ty, w, d);
        if (grade.span > BUILD.grade.free + 0.2 && grade.span < BUILD.grade.maxSpan && grade.slope < BUILD.grade.maxSlope) return { tx, ty, trees };
      }
    }
    throw new Error('no wooded site');
  }

  it('trees have to go first; then the ground is levelled, which costs some more work', () => {
    const g = game(21);
    g.state.flags.unlockAll = true;
    const map = g.map();
    const site = woodedSite(g);
    const [w, d] = footprint(BUILDINGS.hut!, 0);
    expect(placementError(g.state, map, 'hut', site.tx, site.ty, 0)).toBe('tree');
    for (const ti of site.trees) expect(fellTree(g.state, map, ti)).toBeGreaterThan(0);
    expect(placementError(g.state, map, 'hut', site.tx, site.ty, 0)).toBeNull();
    const before = siteGrade(map, site.tx, site.ty, w, d);
    const outside = heightAt(map, (site.tx - 3) * TILE, (site.ty - 3) * TILE);
    g.sim.dispatch({ type: 'placeBlueprint', def: 'hut', tx: site.tx, ty: site.ty, rot: 0 });
    g.sim.tick(g.state, DT, idle);
    const st = g.state.build.structures.find((s) => s.def === 'hut')!;
    expect(st).toBeDefined();
    expect(st.pad).toBeCloseTo(before.level, 1);
    expect(st.padWork).toBeCloseTo(before.span * w * d * BUILD.grade.work, 0);
    // The ground under it is flat now, the ground away from it is as it was.
    const after = siteGrade(map, site.tx, site.ty, w, d);
    expect(after.span).toBeLessThan(1e-6);
    expect(after.level).toBeCloseTo(st.pad!, 5);
    expect(heightAt(map, (site.tx - 3) * TILE, (site.ty - 3) * TILE)).toBe(outside);
    // Stumps under the building are not drawn.
    expect(stumpsOn(map).some((ti) => site.trees.includes(ti))).toBe(false);
    // The levelling is paid for in construction output.
    const c = ctxNow(g.state, grid, () => {});
    g.state.colony.stock.wood = 100;
    const own = workOf(g.state, BUILDINGS.hut!);
    construct(c, own);
    expect(st.progress).toBeLessThan(1);
    expect(st.progress).toBeCloseTo(own / (own + st.padWork!), 5);
    construct(c, st.padWork! + 0.01);
    expect(st.progress).toBe(1);
    // Saved and loaded: the same flat ground.
    const loaded = deserialize(serialize(g.state));
    expect(loaded.build.structures.find((s) => s.def === 'hut')!.pad).toBe(st.pad);
    // Pulled down: the ground goes back.
    g.sim.dispatch({ type: 'cancelStructure', id: st.id });
    g.sim.tick(g.state, DT, idle);
    expect(siteGrade(map, site.tx, site.ty, w, d).span).toBeCloseTo(before.span, 5);
  });

  it('a slope of 25 degrees or more is not built on, and says so', () => {
    const map = homeMap('mountain', 11);
    const state = createInitialState(5, 1);
    state.world.homeCell = 0;
    state.flags.unlockAll = true;
    foundBase(state);
    const reasons = new Set<string>();
    // Within reach of the headquarters: whatever is refused for the slope is steeper than the limit, and nothing steeper is allowed.
    for (let ty = 100; ty < 156; ty++) {
      for (let tx = 100; tx < 156; tx++) {
        const err = placementError(state, map, 'palisade', tx, ty, 0);
        if (err) reasons.add(err);
        const g = siteGrade(map, tx, ty, 1, 1);
        if (err === 'steep') expect(g.slope).toBeGreaterThan(BUILD.grade.maxSlope);
        else if (err === null) expect(g.slope).toBeLessThanOrEqual(BUILD.grade.maxSlope);
      }
    }
    // Over the whole mountain area: steep tiles exist, and a levelled building also minds the height it spans.
    let steep = 0, tooTall = 0;
    for (let ty = 4; ty < 250; ty += 2) {
      for (let tx = 4; tx < 250; tx += 2) {
        if (gradeError(map, BUILDINGS.palisade!, tx, ty, 1, 1) === 'steep') steep++;
        const g = siteGrade(map, tx, ty, 4, 4);
        if (g.slope <= BUILD.grade.maxSlope && g.span > BUILD.grade.maxSpan) {
          tooTall++;
          expect(gradeError(map, BUILDINGS.farm!, tx, ty, 4, 4)).toBe('steep');
          expect(gradeError(map, BUILDINGS.palisade!, tx, ty, 4, 4)).toBeNull();
        }
      }
    }
    expect(tooTall).toBeGreaterThan(0);
    expect(BUILD.grade.maxSlope).toBeCloseTo(Math.tan((25 * Math.PI) / 180), 2);
    expect(steep).toBeGreaterThan(0);
    for (const r of reasons) expect(['steep', 'tree', 'blocked', 'occupied', 'tooFar']).toContain(r);
  });
});

describe('P2: saves from before the clearing shrank', () => {
  it('a version-15 save with a base keeps its 120 m clearing; one without a base gets the new one', () => {
    const g = game(21);
    const raw = JSON.parse(serialize(g.state)) as Record<string, unknown>;
    raw.version = 15;
    delete (raw.world as Record<string, unknown>).homeFlat;
    const up = migrate(structuredClone(raw));
    expect(up.version).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(16);
    expect(up.world.homeFlat).toBe(120);
    expect(homeFlatOf(up)).toBe(120);
    expect(areaParams(up, grid, up.world.homeCell!)!.homeFlat).toBe(120);
    // Its area: level out to 120 m, no tree inside, and what could be built there still can.
    const sim = createSim({ grid });
    up.tactical = null;
    sim.tick(up, DT, idle);
    const map = areaOf(up)!.map;
    expect(homeRadii(map.params).legacy).toBe(true);
    for (let i = 0; i < map.trees.n; i++) expect(dist(map.trees.x[i]!, map.trees.z[i]!)).toBeGreaterThan(128);
    up.flags.unlockAll = true;
    expect(placementError(up, null, 'hut', 128 + 22, 128, 0)).toBeNull();
    // The new game's own area is another map (60 m).
    g.state.flags.unlockAll = true;
    expect(areaParams(g.state, grid, g.state.world.homeCell!)!.homeFlat).toBeUndefined();
    expect(g.map()).not.toBe(map);
    expect(placementError(g.state, null, 'hut', 128 + 22, 128, 0)).toBe('needMap');
    // No base yet: nothing to keep.
    const blank = JSON.parse(serialize(createInitialState(3, 1))) as Record<string, unknown>;
    blank.version = 15;
    expect(migrate(blank).world.homeFlat).toBeUndefined();
  });
});

// B1: prefecture bosses on the real map — waking, staying in the territory, healing when the fight
// is abandoned, the phase change, the pair's rage, the fall (revival base, rewards), the clearing
// of the prefecture over ~10 days (nearest the capital first), no infection into a conquered
// prefecture, the new victory condition, saves (version 15 and the migration from 14) and the
// health that grows with the players present.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { deserialize, serialize } from '../src/core/save.ts';
import { emptyInputFrame, STATE_VERSION, type BossBody, type GameState } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { BOSS, BOSS_BY_PREF, BOSS_LAIRS, BOSSES, CONQUEST, REVIVAL } from '../src/data/bosses/index.ts';
import { RESEARCH } from '../src/data/techs.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { prefecturesNeeded, victoryProgress } from '../src/sim/research/victory.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { bossAwake, damageBoss, debugHurtBoss, denOf, partWorld } from '../src/sim/tactical/boss.ts';
import { supportAt } from '../src/sim/tactical/collision.ts';
import { closedCells, conqueredCount, prefCells, revivalAt, sweepInfo } from '../src/sim/world/conquest.ts';
import { isStation, supplyPoints } from '../src/sim/world/outposts.ts';
import { beginAt } from '../src/sim/world/start.ts';
import { SHAPES } from '../src/render/tactical/bosses/index.ts';
import { RigBuilder } from '../src/render/tactical/bosses/rig.ts';
import { gameState, loadGrid, loadRealIndexes, provideAround } from '../tools/real/lib/game.ts';

const DT = BALANCE.time.fixedStep;
const grid = loadGrid();
loadRealIndexes(grid);
/** Where the games below begin (Tokyo's suburbs: far from every boss of B1). */
const HOME = 25912;

interface Fight {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  den: [number, number];
  R: number;
  bodies(): BossBody[];
  /** Stand at (x, z) (on the ground there), unhurt, with no zombie about, for `seconds`. */
  stand(x: number, z: number, seconds: number, each?: () => void): void;
  /** A point `d` m from the den towards the player's arrival. */
  at(d: number): [number, number];
  hurt(share: number): void;
}

function fight(boss: string, setup?: (state: GameState, sim: Sim) => void): Fight {
  const def = BOSSES[boss]!;
  const lair = BOSS_LAIRS[def.pref]!;
  const state = gameState(grid, 12, null);
  beginAt(state, grid, HOME);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  setup?.(state, sim);
  sim.tick(state, DT, emptyInputFrame());
  provideAround(grid, lair.cell);
  state.player.cell = lair.cell;
  state.tactical = null;
  sim.tick(state, DT, emptyInputFrame());
  const map = mapOf(state)!;
  const den = denOf(map, def);
  const p0 = [state.player.pos[0], state.player.pos[2]] as const;
  const away = Math.hypot(p0[0] - den[0], p0[1] - den[1]);
  const f: Fight = {
    state, sim, events, den, R: def.radius,
    bodies: () => state.tactical!.bosses!,
    stand(x, z, seconds, each) {
      const n = Math.round(seconds / DT);
      for (let i = 0; i < n; i++) {
        const p = state.player;
        p.pos = [x, supportAt(map, x, z, Infinity), z];
        p.vel = [0, 0, 0];
        p.hp = BALANCE.player.hp;
        state.tactical!.zombies.length = 0;
        sim.tick(state, DT, emptyInputFrame());
        each?.();
      }
    },
    at(d) {
      return [den[0] + ((p0[0] - den[0]) / away) * d, den[1] + ((p0[1] - den[1]) / away) * d];
    },
    hurt(share) {
      const area = areaOf(state)!;
      debugHurtBoss(state, area, { dt: 0, input: emptyInputFrame(), emit: (e) => sim.events.emit(e), prevEvents: [], grid, warn: () => {} }, share);
      sim.tick(state, DT, emptyInputFrame());
    },
  };
  return f;
}

const distTo = (b: BossBody, x: number, z: number): number => Math.hypot(b.pos[0] - x, b.pos[2] - z);

describe('B1: a prefecture boss in its capital', () => {
  it('every boss of B1 has a lair in its prefecture, and the player arrives outside its territory', () => {
    for (const [pref, id] of Object.entries(BOSS_BY_PREF)) {
      const lair = BOSS_LAIRS[Number(pref)]!;
      expect(grid.cells[lair.cell]!.pref).toBe(Number(pref));
      expect(BOSSES[id]!.pref).toBe(Number(pref));
    }
    const f = fight('dino');
    const p = f.state.player.pos;
    expect(Math.hypot(p[0] - f.den[0], p[2] - f.den[1])).toBeGreaterThan(f.R);
    expect(f.bodies().every((b) => b.state === 'sleep')).toBe(true);
  });

  it('sleeps until someone enters its territory, then wakes (with its name on the bars)', () => {
    const f = fight('kuma');
    const [ox, oz] = f.at(f.R + 40);
    f.stand(ox, oz, 3);
    expect(f.bodies()[0]!.state).toBe('sleep');
    expect(f.events.some((e) => e.type === 'bossWoke')).toBe(false);
    const [ix, iz] = f.at(f.R - 20);
    f.stand(ix, iz, 0.5);
    expect(f.events.filter((e) => e.type === 'bossWoke')).toEqual([{ type: 'bossWoke', boss: 'kuma' }]);
    expect(bossAwake(f.state.tactical)).toBe(true);
    // It summons its guard on waking.
    expect(f.bodies()[0]!.minions.length).toBe(BOSSES.kuma!.minions.onWake);
  });

  it('a round landing near its den wakes it from outside the territory; one landing far off does not', () => {
    const f = fight('udon');
    const [ox, oz] = f.at(f.R + 40);
    f.stand(ox, oz, 1);
    const shot = (d: number): void => {
      const [x, z] = f.at(d);
      f.sim.events.emit({ type: 'bulletHit', zombie: null, part: null, pos: [x, 0, z], surface: 'terrain' });
      f.stand(ox, oz, 0.1);
    };
    shot(BOSS.hearShot + 40);
    expect(f.bodies()[0]!.state).toBe('sleep');
    shot(BOSS.hearShot - 30);
    expect(f.bodies()[0]!.state).not.toBe('sleep');
    expect(f.events.some((e) => e.type === 'bossWoke')).toBe(true);
  });

  it('never leaves its territory, even with the player standing just outside it', () => {
    const f = fight('kuma');
    const [ix, iz] = f.at(f.R - 30);
    f.stand(ix, iz, 0.5);
    expect(bossAwake(f.state.tactical)).toBe(true);
    const [ox, oz] = f.at(f.R + 25);
    const b = f.bodies()[0]!;
    const start = distTo(b, ox, oz);
    let far = 0;
    f.stand(ox, oz, 30, () => {
      far = Math.max(far, distTo(b, f.den[0], f.den[1]));
    });
    expect(far).toBeLessThanOrEqual(f.R);
    expect(distTo(b, ox, oz)).toBeLessThan(start - 60); // it came to the edge nearest the player
    expect(bossAwake(f.state.tactical)).toBe(true);
  });

  it('heals and goes back to sleep in its den when the player stays outside long enough', () => {
    const f = fight('udon');
    const [ix, iz] = f.at(f.R - 30);
    f.stand(ix, iz, 0.5);
    f.hurt(0.3);
    const b = f.bodies()[0]!;
    expect(b.hp).toBeLessThan(b.maxHp);
    const [ox, oz] = f.at(f.R + 60);
    f.stand(ox, oz, BOSS.resetSeconds - 5);
    expect(f.events.some((e) => e.type === 'bossReset')).toBe(false);
    f.stand(ox, oz, 8);
    expect(f.events.filter((e) => e.type === 'bossReset')).toEqual([{ type: 'bossReset', boss: 'udon' }]);
    expect(b.state).toBe('sleep');
    expect(b.hp).toBe(b.maxHp);
    expect(distTo(b, f.den[0], f.den[1])).toBeLessThan(1);
  });

  it('heals at once when the player dies', () => {
    const f = fight('kuma');
    const [ix, iz] = f.at(f.R - 30);
    f.stand(ix, iz, 0.5);
    f.hurt(0.2);
    f.state.player.aim.deadT = 1;
    f.state.player.hp = 0;
    f.sim.tick(f.state, DT, emptyInputFrame());
    expect(f.events.some((e) => e.type === 'bossReset')).toBe(true);
    expect(f.bodies()[0]!.hp).toBe(f.bodies()[0]!.maxHp);
  });

  it('changes its attacks below half its health (phase 2: faster, harder, new attacks)', () => {
    const f = fight('kuma');
    const [ix, iz] = f.at(40);
    f.stand(ix, iz, 0.5);
    const b = f.bodies()[0]!;
    expect(b.phase).toBe(0);
    f.hurt(0.4);
    expect(b.phase).toBe(0);
    f.hurt(0.15);
    expect(b.phase).toBe(1);
    expect(f.events.filter((e) => e.type === 'bossPhase')).toEqual([{ type: 'bossPhase', boss: 'kuma', body: 0, phase: 1, enraged: false }]);
    // The roar (summon) is a phase-2 attack only.
    const roar = BOSSES.kuma!.bodies[0]!.attacks.findIndex((a) => a.id === 'roar');
    expect(BOSSES.kuma!.bodies[0]!.attacks[roar]!.phase).toBe(1);
    const seen = new Set<string>();
    f.stand(ix, iz, 40, () => {
      if (b.attack >= 0) seen.add(BOSSES.kuma!.bodies[0]!.attacks[b.attack]!.id);
    });
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('Okinawa: two shisa, two bars; killing one enrages the other', () => {
    const f = fight('shisa');
    expect(f.bodies().length).toBe(2);
    const [ix, iz] = f.at(f.R - 30);
    f.stand(ix, iz, 0.5);
    const [open, closed] = f.bodies();
    const area = areaOf(f.state)!;
    const ctx = { dt: 0, input: emptyInputFrame(), emit: (e: GameEvent) => f.sim.events.emit(e), prevEvents: [], grid, warn: () => {} };
    // Only the open-mouthed one falls: rounds in its body until it drops.
    const part = BOSSES.shisa!.bodies[0]!.parts.find((p) => p.id === 'body')!;
    for (let i = 0; i < 200 && open!.state !== 'down'; i++) damageBoss(f.state, area, ctx, { body: open!, part, t: 0 }, 4, partWorld(open!, 'body')!, [0, 0, -1]);
    f.sim.tick(f.state, DT, emptyInputFrame());
    expect(open!.state).toBe('down');
    expect(closed!.enraged).toBe(true);
    expect(f.events.some((e) => e.type === 'bossPhase' && e.body === 1 && e.enraged)).toBe(true);
    expect(f.events.some((e) => e.type === 'bossDefeated')).toBe(false);
    f.hurt(1.01);
    expect(f.events.filter((e) => e.type === 'bossDefeated').length).toBe(1);
  });

  it('falls: a revival base in its den (rounds, fast travel), ears and materials, the day remembered', () => {
    const f = fight('dino');
    const ears0 = f.state.colony.stock.ears ?? 0;
    const metal0 = f.state.colony.stock.metal ?? 0;
    const [ix, iz] = f.at(f.R - 30);
    f.stand(ix, iz, 0.5);
    f.hurt(1.01);
    const cell = BOSS_LAIRS[18]!.cell;
    const day = f.state.time.day;
    expect(f.state.bosses!.beaten['18']).toBe(day);
    const base = revivalAt(f.state, cell)!;
    expect(base).toMatchObject({ pref: 18, cell, day, ammo: BOSSES.dino!.reward.ammo });
    expect(Math.hypot(base.pos[0] - f.den[0], base.pos[1] - f.den[1])).toBeLessThan(1);
    expect(isStation(f.state, cell)).toBe(true);
    expect(supplyPoints(f.state).some((s) => s.kind === 'revival' && s.cell === cell)).toBe(true);
    expect((f.state.colony.stock.ears ?? 0) - ears0).toBeGreaterThanOrEqual(BOSSES.dino!.reward.ears * 0.5);
    expect((f.state.colony.stock.metal ?? 0) - metal0).toBe(BOSSES.dino!.reward.stock.metal);
    expect(f.state.colony.log.some((l) => l.text === 'log.bossDefeated')).toBe(true);
    // It does not come back in that area.
    f.state.tactical = null;
    f.sim.tick(f.state, DT, emptyInputFrame());
    expect(f.state.tactical!.bosses).toEqual([]);
    // Resupply at the base takes from its store (no residents, no cost).
    f.state.player.inv.ammo = 0;
    f.sim.dispatch({ type: 'resupply' });
    f.sim.tick(f.state, DT, emptyInputFrame());
    expect(f.state.player.inv.ammo ?? 0).toBeGreaterThan(0);
    expect(base.ammo).toBeLessThan(BOSSES.dino!.reward.ammo);
  });

  it('its health grows with the players present (byPlayers.bossHp)', () => {
    const solo = fight('kuma');
    const [ix, iz] = solo.at(solo.R - 30);
    solo.stand(ix, iz, 0.2);
    const one = solo.bodies()[0]!.maxHp;
    const duo = fight('kuma', (state, sim) => {
      sim.dispatch({ type: 'mpSetup', self: 1, name: 'A' });
      sim.dispatch({ type: 'mpPeer', peer: 2, name: 'B', online: true });
      sim.tick(state, DT, emptyInputFrame());
    });
    duo.stand(ix, iz, 0.2);
    expect(duo.bodies()[0]!.maxHp).toBe(Math.round(one * BALANCE.multiplayer.byPlayers.bossHp[2]!));
  });
});

describe('B1: conquering a prefecture', () => {
  /** A game whose Kumamoto boss fell on day d0 (every cell of Kumamoto holding 500 zombies). */
  function beaten(): { state: GameState; sim: Sim; events: GameEvent[]; d0: number; cells: number[] } {
    const state = gameState(grid, 12, null);
    beginAt(state, grid, HOME);
    const sim = createSim({ grid });
    const events: GameEvent[] = [];
    sim.events.tap((e) => events.push(e));
    sim.tick(state, DT, emptyInputFrame());
    const cells = prefCells(grid, 43);
    for (const id of cells) state.world.cells.Z[id] = 500;
    const d0 = state.time.day;
    state.bosses!.beaten['43'] = d0;
    state.bosses!.bases.push({ id: state.nextId++, pref: 43, cell: BOSS_LAIRS[43]!.cell, day: d0, ammo: 0, pos: [0, 0] });
    return { state, sim, events, d0, cells };
  }
  /** One day passes (the day hooks at its start). */
  const day = (state: GameState, sim: Sim): void => {
    state.flags.skipMinutes = 1440;
    sim.tick(state, DT, emptyInputFrame());
  };

  it('clears the prefecture in ~10 days, nearest the capital first, then it is conquered', () => {
    const g = beaten();
    const zeroOn = new Map<number, number>();
    for (let i = 0; i < CONQUEST.days + 1; i++) {
      day(g.state, g.sim);
      for (const id of g.cells) if (g.state.world.cells.Z[id] === 0 && !zeroOn.has(id)) zeroOn.set(id, g.state.time.day);
    }
    expect(zeroOn.size).toBe(g.cells.length);
    const days = g.cells.map((id) => zeroOn.get(id)!);
    expect(Math.min(...days)).toBe(g.d0 + 1);
    expect(Math.max(...days)).toBe(g.d0 + CONQUEST.days);
    for (let i = 1; i < days.length; i++) expect(days[i]!).toBeGreaterThanOrEqual(days[i - 1]!);
    expect(g.state.bosses!.conquered['43']).toBe(g.d0 + CONQUEST.days);
    expect(g.events.filter((e) => e.type === 'prefConquered')).toEqual([{ type: 'prefConquered', pref: 43, n: 1 }]);
    expect(conqueredCount(g.state)).toBe(1);
    expect(sweepInfo(g.state, grid, 43)).toMatchObject({ total: g.cells.length, cleared: g.cells.length, conquered: true, daysLeft: 0 });
    // The journal has a line a day and the conquest; cleared cells are known (yellow-green on the map).
    expect(g.state.colony.log.filter((l) => l.text === 'log.prefSweep').length).toBeGreaterThanOrEqual(CONQUEST.days - 1);
    expect(g.state.colony.log.some((l) => l.text === 'log.prefConquered')).toBe(true);
    expect(g.cells.every((id) => g.state.world.cells.intel[id]! >= 2)).toBe(true);
    // The revival base's store fills up a little each day.
    expect(g.state.bosses!.bases[0]!.ammo).toBe(Math.min(REVIVAL.ammoCap, REVIVAL.ammoPerDay * (CONQUEST.days + 1)));
  });

  it('no infection flows into a conquered prefecture', () => {
    const g = beaten();
    for (let i = 0; i < CONQUEST.days; i++) day(g.state, g.sim);
    expect(g.state.bosses!.conquered['43']).toBeDefined();
    // Every cell next to Kumamoto (in other prefectures) swarms.
    const W = grid.gridW;
    const mine = new Set(g.cells);
    const around = new Set<number>();
    for (const id of g.cells) for (const n of [id - 1, id + 1, id - W, id + W]) if (grid.cells[n] && !mine.has(n)) around.add(n);
    expect(around.size).toBeGreaterThan(5);
    for (const id of around) g.state.world.cells.Z[id] = 200_000;
    const closed = closedCells(g.state, grid)!;
    expect(g.cells.every((id) => closed[id] === 1)).toBe(true);
    for (let i = 0; i < 6; i++) day(g.state, g.sim);
    expect(g.cells.filter((id) => g.state.world.cells.Z[id]! > 0)).toEqual([]);
    expect([...around].some((id) => g.state.world.cells.Z[id]! > 0)).toBe(true);
  });

  it('the founding asks for N conquered prefectures (era, goal technology and capitol as before)', () => {
    const g = beaten();
    let p = victoryProgress(g.state, grid);
    expect(p).toMatchObject({ conquered: 0, need: prefecturesNeeded() });
    expect(prefecturesNeeded()).toBe(Math.min(RESEARCH.victory.prefectures, Object.keys(BOSS_BY_PREF).length));
    expect(p.met.conquered).toBe(false);
    for (let i = 0; i < CONQUEST.days; i++) day(g.state, g.sim);
    p = victoryProgress(g.state, grid);
    expect(p.conquered).toBe(1);
    expect(p.met.conquered).toBe(prefecturesNeeded() <= 1);
    expect(RESEARCH.victory.prefectures).toBeGreaterThanOrEqual(5);
    expect(RESEARCH.victory.prefectures).toBeLessThanOrEqual(8);
  });

  it('saves keep the bosses beaten, the conquests and the revival bases (version 15); a boss itself is not saved', () => {
    const f = fight('kuma');
    const [ix, iz] = f.at(f.R - 30);
    f.stand(ix, iz, 0.5);
    f.hurt(0.3);
    const json = serialize(f.state);
    const back = deserialize(json);
    expect(back.version).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBe(15);
    expect(back.tactical?.bosses).toBeUndefined();
    expect(back.bosses).toEqual(f.state.bosses);
    // After a load it is back in its den at full health (and wakes again: the player stands in its territory).
    const sim = createSim({ grid });
    sim.tick(back, DT, emptyInputFrame());
    const b = back.tactical!.bosses![0]!;
    expect(b.hp).toBe(b.maxHp);
    expect(distTo(b, f.den[0], f.den[1])).toBeLessThan(1);

    f.hurt(1.01);
    const won = deserialize(serialize(f.state));
    expect(won.bosses!.beaten['43']).toBe(f.state.time.day);
    expect(won.bosses!.bases.length).toBe(1);
    expect(revivalAt(won, BOSS_LAIRS[43]!.cell)).toBeDefined();
  });

  it('a save from before the bosses (version 14): every boss alive, nothing conquered', () => {
    const f = fight('kuma');
    const old = JSON.parse(serialize(f.state)) as { version: number; bosses?: unknown };
    old.version = 14;
    delete old.bosses;
    const up = deserialize(JSON.stringify(old));
    expect(up.version).toBe(STATE_VERSION);
    expect(up.bosses).toEqual({ beaten: {}, conquered: {}, bases: [] });
    expect(conqueredCount(up)).toBe(0);
  });
});

describe('B1: the data of every boss (B2–B7 add theirs: these checks cover them too)', () => {
  it('every prefecture 1..47 has a lair in its own prefecture', () => {
    for (let pref = 1; pref <= 47; pref++) {
      const lair = BOSS_LAIRS[pref];
      expect(lair, `lair of prefecture ${pref}`).toBeDefined();
      expect(grid.cells[lair!.cell]!.pref, `lair of prefecture ${pref}`).toBe(pref);
      expect(lair!.x).toBeGreaterThanOrEqual(0);
      expect(lair!.x).toBeLessThanOrEqual(1024);
    }
  });

  it('each boss is whole: its prefecture, weak points, at least two attacks, minions within the budget', () => {
    const ids = new Set<string>();
    for (const [pref, id] of Object.entries(BOSS_BY_PREF)) {
      const def = BOSSES[id];
      expect(def, id).toBeDefined();
      expect(ids.has(id), `${id} used twice`).toBe(false);
      ids.add(id);
      expect(def!.id).toBe(id);
      expect(def!.pref).toBe(Number(pref));
      expect(def!.radius).toBeGreaterThanOrEqual(200);
      expect(def!.phaseAt).toBeGreaterThan(0);
      expect(def!.phaseAt).toBeLessThan(1);
      expect(def!.minions.max).toBeLessThanOrEqual(14);
      expect(def!.minions.onWake).toBeLessThanOrEqual(def!.minions.max);
      expect(def!.reward.ears).toBeGreaterThan(0);
      expect(def!.reward.ammo).toBeGreaterThan(0);
      for (const bd of def!.bodies) {
        expect(bd.hp).toBeGreaterThan(0);
        expect(bd.parts.some((p) => p.weak), `${id}: a weak point`).toBe(true);
        expect(new Set(bd.parts.map((p) => p.id)).size).toBe(bd.parts.length);
        expect(new Set(bd.attacks.map((a) => a.id)).size).toBe(bd.attacks.length);
        expect(bd.attacks.filter((a) => (a.phase ?? 0) === 0 && a.kind !== 'summon').length, `${id}: two attacks from the start`).toBeGreaterThanOrEqual(2);
        for (const a of bd.attacks) expect(a.range[1]).toBeGreaterThanOrEqual(a.range[0]);
        // Something to shoot at from 200 m: big enough to see in the scope.
        expect(bd.height).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('every body has a registered shape within the triangle budget (2 draw calls, 8,000 triangles)', () => {
    const lit = new THREE.MeshBasicMaterial();
    const glow = new THREE.MeshBasicMaterial();
    for (const id of Object.values(BOSS_BY_PREF)) {
      for (const bd of BOSSES[id]!.bodies) {
        const shape = SHAPES[bd.shape];
        expect(shape, `${id}: shape ${bd.shape}`).toBeDefined();
        const r = new RigBuilder();
        shape!.build(r);
        const rig = r.build(lit, glow);
        const geo = rig.mesh.geometry;
        const tris = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
        expect(tris, `${id}: ${bd.shape}`).toBeLessThanOrEqual(8000);
        expect(geo.groups.length).toBeLessThanOrEqual(2);
      }
    }
  });
});

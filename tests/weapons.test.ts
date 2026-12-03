// W1: weapon variety — data sanity, switching, ammunition, pellets, stances, gunshot noise,
// finds, pickups, technology scopes and the save migration.

import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { migrate, serialize } from '../src/core/save.ts';
import { createInitialState, emptyInputFrame, type GameState, type InputFrame, type Zombie } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { LOADOUT, NOISE, WEAPON_FINDS, WEAPON_IDS, WEAPONS } from '../src/data/weapons.ts';
import { addBuilding, createFlatBuilder } from '../src/gen/builder.ts';
import { finishMap, type TacticalMap } from '../src/gen/index.ts';
import { invalidateMods } from '../src/sim/research/modifiers.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { areaOf, type TacticalArea } from '../src/sim/tactical/area.ts';
import { dropItem, freshItem, pickupInReach, switchSeconds, takePickup, weaponAtSpot } from '../src/sim/tactical/loadout.ts';
import { RANGE_SPOTS } from '../src/sim/tactical/range.ts';
import { swayTarget, weaponOf } from '../src/sim/tactical/weapon.ts';
import { addZombie, hearShot } from '../src/sim/tactical/zombies.ts';

const DT = BALANCE.time.fixedStep;
const input = (over: Partial<InputFrame> = {}): InputFrame => ({ ...emptyInputFrame(), ...over });

interface Rig {
  state: GameState;
  sim: Sim;
  area: TacticalArea;
  events: GameEvent[];
  run(seconds: number, frame?: InputFrame): void;
}

/** A flat test ground (firing-range game, no world data), the player in the middle, no automatic spawns. */
function arena(build?: (b: ReturnType<typeof createFlatBuilder>) => void, seed = 3): Rig {
  const state = createInitialState(seed, 1);
  state.flags.range = true;
  const sim = createSim({ grid: null });
  const events: GameEvent[] = [];
  sim.events.onAny((e) => events.push(e));
  sim.tick(state, DT, input());
  const area = areaOf(state)!;
  state.tactical!.zombies.length = 0;
  state.tactical!.pickups = [];
  area.dynamic.clear();
  state.tactical!.rangeT = RANGE_SPOTS.map(() => -1e9);
  if (build) {
    const b = createFlatBuilder();
    build(b);
    Object.assign(area, { map: finishMap(b) });
  }
  state.player.pos = [512, 0, 512];
  state.player.yaw = 0;
  state.time.minute = 12 * 60;
  return {
    state, sim, area, events,
    run(seconds, frame = input()) {
      for (let i = 0; i < Math.round(seconds / DT); i++) sim.tick(state, DT, frame);
    },
  };
}

/** Put `id` in its slot and make it the weapon in the hands (no switching time). */
function hold(state: GameState, id: string, mag?: number): void {
  const p = state.player;
  const slot = WEAPONS[id]!.slot === 'side' ? LOADOUT.sideSlot : 0;
  p.loadout.slots[slot] = { ...freshItem(id), mag: mag ?? WEAPONS[id]!.magSize };
  p.loadout.active = slot;
  p.loadout.next = null;
  p.loadout.switchT = 0;
  const it = p.loadout.slots[slot]!;
  p.weapon = { id, mag: it.mag, zeroIdx: it.zeroIdx, zoom: it.zoom, boltT: 0, reloadT: 0 };
}

describe('weapon data', () => {
  it('has eight weapons, every number sane, and each find names a real weapon', () => {
    expect(WEAPON_IDS.length).toBe(8);
    for (const id of WEAPON_IDS) {
      const w = WEAPONS[id]!;
      expect(w.id).toBe(id);
      expect(w.muzzleVelocity).toBeGreaterThan(0);
      expect(w.magSize).toBeGreaterThanOrEqual(1);
      expect(w.zoomMin).toBeLessThanOrEqual(w.zoomMax);
      expect(w.zeroes.length).toBeGreaterThan(0);
      expect(w.drawTime + LOADOUT.holster).toBeGreaterThanOrEqual(0.5);
      expect(w.drawTime + LOADOUT.holster).toBeLessThanOrEqual(1.8);
      for (const s of ['stand', 'crouch', 'prone'] as const) {
        expect(w.sway[s]).toBeGreaterThan(0);
        expect(w.recoilStance[s]).toBeGreaterThan(0);
      }
    }
    for (const f of WEAPON_FINDS) {
      for (const id of [...(f.seq ?? []), ...Object.keys(f.weights)]) expect(WEAPONS[id], id).toBeDefined();
    }
    // Loudness order of the spec: anti-materiel > rifles / shotgun > pistol > suppressed > bow.
    const n = (id: string): number => WEAPONS[id]!.noise;
    expect(n('antimat')).toBeGreaterThan(n('sniper'));
    expect(Math.min(n('rifle'), n('sniper'), n('marksman'), n('shotgun'))).toBeGreaterThan(n('pistol'));
    expect(n('pistol')).toBeGreaterThan(n('carbine'));
    expect(n('carbine')).toBeGreaterThan(n('bow'));
    expect(n('bow')).toBe(0);
    // Ammunition per shot.
    expect(WEAPONS.antimat!.ammoPerShot).toBeGreaterThanOrEqual(3);
    expect(WEAPONS.antimat!.ammoPerShot).toBeLessThanOrEqual(5);
    expect(WEAPONS.shotgun!.ammoPerShot).toBe(1);
    expect(WEAPONS.pistol!.ammoPerShot).toBe(0.5);
    expect(WEAPONS.bow!.ammo).toBe('arrows');
  });
});

describe('carrying and switching', () => {
  it('switching takes the holster time plus the draw time, and nothing fires meanwhile', () => {
    const rig = arena();
    const { state } = rig;
    const p = state.player;
    hold(state, 'rifle');
    p.loadout.slots[LOADOUT.sideSlot] = freshItem('pistol');
    p.inv.ammo = 50;
    rig.run(0.1);
    const shots = p.stats.shots;
    rig.sim.tick(state, DT, input({ weaponSlot: LOADOUT.sideSlot }));
    expect(rig.events.some((e) => e.type === 'weaponSwitch')).toBe(true);
    const total = switchSeconds(p, LOADOUT.sideSlot);
    expect(total).toBeCloseTo(LOADOUT.holster + WEAPONS.pistol!.drawTime, 6);
    expect(p.loadout.switchT).toBeGreaterThan(total - 2 * DT);
    // Pull the trigger all through the switch: no shot.
    let t = 0;
    while (p.loadout.switchT > 0 && t < 5) {
      rig.sim.tick(state, DT, input({ fire: t % (4 * DT) < DT }));
      t += DT;
    }
    expect(p.stats.shots).toBe(shots);
    expect(t).toBeCloseTo(total, 1);
    expect(p.weapon.id).toBe('pistol');
    expect(rig.events.some((e) => e.type === 'weaponReady' && e.weapon === 'pistol')).toBe(true);
    // Now it fires.
    rig.sim.tick(state, DT, input({ fire: true }));
    expect(p.stats.shots).toBe(shots + 1);
    // Back to the rifle: its magazine was kept in the slot.
    rig.sim.tick(state, DT, input());
    rig.sim.tick(state, DT, input({ weaponSlot: 0 }));
    rig.run(switchSeconds(p, 0) + 0.1);
    expect(p.weapon.id).toBe('rifle');
    expect(p.weapon.mag).toBe(WEAPONS.rifle!.magSize);
  });

  it('a weapon on the ground swaps with the one in the hands when its slots are full', () => {
    const rig = arena();
    const { state } = rig;
    const p = state.player;
    hold(state, 'rifle');
    p.loadout.slots[1] = freshItem('carbine');
    dropItem(state, freshItem('sniper'), [512.5, 0, 512.5]);
    const reach = pickupInReach(state);
    expect(reach).not.toBeNull();
    takePickup(state, (e) => rig.events.push(e), reach!.index);
    expect(p.loadout.slots.map((s) => s?.id ?? null)).toEqual(['sniper', 'carbine', null]);
    expect(p.weapon.id).toBe('sniper');
    // The rifle now lies where the sniper rifle was.
    expect(state.tactical!.pickups!.map((g) => g.item.id)).toEqual(['rifle']);
    // A pistol goes into the free side slot without dropping anything.
    dropItem(state, freshItem('pistol'), [512.5, 0, 512.5]);
    const i = state.tactical!.pickups!.findIndex((g) => g.item.id === 'pistol');
    takePickup(state, (e) => rig.events.push(e), i);
    expect(p.loadout.slots[LOADOUT.sideSlot]?.id).toBe('pistol');
    expect(state.tactical!.pickups!.map((g) => g.item.id)).toEqual(['rifle']);
  });
});

describe('ammunition, pellets and stances', () => {
  it('a pistol cartridge is half a stock round; the anti-materiel rifle takes four', () => {
    const rig = arena();
    const { state } = rig;
    const p = state.player;
    hold(state, 'pistol', 0);
    p.inv.ammo = 10;
    rig.sim.tick(state, DT, input({ reload: true }));
    rig.run(WEAPONS.pistol!.reloadTime + 0.2);
    expect(p.weapon.mag).toBe(8);
    expect(p.inv.ammo).toBeCloseTo(6, 6);
    hold(state, 'antimat', 0);
    p.inv.ammo = 10;
    rig.sim.tick(state, DT, input({ reload: true }));
    rig.run(WEAPONS.antimat!.reloadTime + 0.2);
    expect(p.weapon.mag).toBe(2); // 10 rounds of stock -> 2 cartridges
    expect(p.inv.ammo).toBeCloseTo(2, 6);
  });

  it('the shotgun throws nine pellets per shot', () => {
    const rig = arena();
    const { state } = rig;
    hold(state, 'shotgun');
    rig.run(0.1);
    const before = state.tactical!.bullets.length;
    rig.sim.tick(state, DT, input({ fire: true }));
    expect(state.tactical!.bullets.length - before).toBe(WEAPONS.shotgun!.pellets);
    expect(state.player.weapon.mag).toBe(WEAPONS.shotgun!.magSize - 1);
  });

  it('the anti-materiel rifle only holds steady lying down', () => {
    const rig = arena();
    const { state } = rig;
    hold(state, 'antimat');
    const p = state.player;
    p.stance = 'stand';
    const stand = swayTarget(state);
    p.stance = 'prone';
    const prone = swayTarget(state);
    hold(state, 'rifle');
    p.stance = 'stand';
    const rifleStand = swayTarget(state);
    expect(stand).toBeGreaterThan(rifleStand * 2.5);
    expect(prone).toBeLessThan(stand / 3);
  });
});

describe('gunshot noise', () => {
  it('draws zombies within earshot towards the shot; not past the radius, not the silent bow', () => {
    const rig = arena();
    const { state, area } = rig;
    const near = addZombie(state, area, 'walker', 512 + 55, 512 - 15)!;
    const far = addZombie(state, area, 'walker', 512 + 200, 512)!;
    const shot: [number, number, number] = [512, 1.6, 512];
    expect(hearShot(state, area, shot, WEAPONS.bow!.noise)).toBe(0);
    expect(near.state).toBe('wander');
    const n = hearShot(state, area, shot, WEAPONS.rifle!.noise);
    expect(n).toBe(1);
    expect(near.state).toBe('alert');
    expect(far.state).toBe('wander');
    // The goal is near the shot (off by at most NOISE.error of the distance).
    const d0 = Math.hypot(near.pos[0] - 512, near.pos[2] - 512);
    expect(Math.hypot(near.goal[0] - 512, near.goal[1] - 512)).toBeLessThanOrEqual(NOISE.error * d0 + 1e-6);
    // ... and it walks there. The player is out of its sight (behind it, crouched far away).
    state.player.pos = [512 - 300, 0, 512 + 300];
    rig.run(10);
    const d1 = Math.hypot(near.pos[0] - 512, near.pos[2] - 512);
    expect(d1).toBeLessThan(d0 - 5);
  });

  it('walls muffle a shot heard from the outer part of the radius', () => {
    // A long wall between the shot and the listeners east of it.
    const rig = arena((b) => addBuilding(b, 'office', 516, 440, 522, 590, 4));
    const { state, area } = rig;
    const shot: [number, number, number] = [512, 1.6, 512];
    const r = WEAPONS.rifle!.noise;
    const behindFar = addZombie(state, area, 'walker', 512 + r * 0.8, 512)!; // past the muffled radius, wall in between
    const behindNear = addZombie(state, area, 'walker', 512 + r * NOISE.muffled * 0.8, 512)!; // inside it
    const openFar = addZombie(state, area, 'walker', 512 - r * 0.8, 512)!; // same distance, open ground
    hearShot(state, area, shot, r);
    expect(behindFar.state).toBe('wander');
    expect(behindNear.state).toBe('alert');
    expect(openFar.state).toBe('alert');
  });

  it('does not pull zombies into the home keep-out ring', () => {
    const rig = arena();
    const { state, area } = rig;
    Object.assign(area.map.params, { isHome: true });
    const c = area.map.size / 2;
    const keep = BALANCE.zombie.homeKeepOut;
    // A shot inside the ring, 100 m from the centre; a zombie 90 m beyond it, outside the ring.
    const shot: [number, number, number] = [c + 100, 1.6, c];
    const z = addZombie(state, area, 'walker', c + keep + 40, c)!;
    hearShot(state, area, shot, WEAPONS.antimat!.noise);
    expect(z.state).toBe('alert');
    expect(Math.hypot(z.goal[0] - c, z.goal[1] - c)).toBeGreaterThanOrEqual(keep - 1e-6);
    // Ones already inside the ring may come to the shot.
    const inner = addZombie(state, area, 'walker', c + 60, c)!;
    hearShot(state, area, shot, WEAPONS.antimat!.noise);
    expect(Math.hypot(inner.goal[0] - c, inner.goal[1] - c)).toBeLessThan(keep);
  });

  it('dummies and raiders ignore it, and a full crowd is capped', () => {
    const rig = arena();
    const { state, area } = rig;
    const dummy = addZombie(state, area, 'walker', 540, 512)!;
    dummy.dummy = 1;
    const raider = addZombie(state, area, 'walker', 545, 512)!;
    (raider as Zombie & { raid?: unknown }).raid = 1 as never;
    const crowd: Zombie[] = [];
    for (let i = 0; i < NOISE.maxHeard + 10; i++) crowd.push(addZombie(state, area, 'walker', 470 + (i % 10) * 2, 470 + Math.floor(i / 10) * 2)!);
    const n = hearShot(state, area, [512, 1.6, 512], WEAPONS.rifle!.noise);
    expect(n).toBe(NOISE.maxHeard);
    expect(dummy.state).toBe('wander');
    expect(raider.state).toBe('wander');
  });
});

describe('weapon finds', () => {
  /** A fake map with one building of `def` holding `n` search points on the given table. */
  function fakeMap(def: string, n: number, table: string): TacticalMap {
    return {
      buildings: [{ enter: 0 }],
      placements: [{ def }],
      lootSpots: Array.from({ length: n }, (_, id) => ({ id, building: 0, table })),
    } as unknown as TacticalMap;
  }

  it('the police armory gives a pistol, then a shotgun; each shelf once per game', () => {
    const rig = arena();
    const { state } = rig;
    state.flags.range = false; // finds are only recorded outside the range
    const map = fakeMap('public.police', 3, 'weapons');
    expect(weaponAtSpot(state, map, { id: 0, table: 'weapons' })).toBe('pistol');
    expect(weaponAtSpot(state, map, { id: 1, table: 'weapons' })).toBe('shotgun');
    expect(weaponAtSpot(state, map, { id: 0, table: 'weapons' })).toBeNull();
  });

  it('hands the sequence out in the order the racks are opened; other shelves do not count', () => {
    const rig = arena();
    const { state } = rig;
    state.flags.range = false;
    const map = fakeMap('public.police', 4, 'weapons');
    (map.lootSpots[3] as { table: string }).table = 'office';
    weaponAtSpot(state, map, { id: 3, table: 'office' }); // a desk first
    expect(weaponAtSpot(state, map, { id: 2, table: 'weapons' })).toBe('pistol');
    expect(weaponAtSpot(state, map, { id: 0, table: 'weapons' })).toBe('shotgun');
    expect(weaponAtSpot(state, map, { id: 1, table: 'weapons' })).toBe('carbine');
  });

  it('the JGSDF armory holds the sniper rifle', () => {
    const rig = arena();
    const { state } = rig;
    state.flags.range = false;
    state.tactical!.cell = 1234;
    const map = fakeMap('base.jgsdf.hq', 2, 'armory');
    expect(weaponAtSpot(state, map, { id: 0, table: 'armory' })).toBe('sniper');
    expect(weaponAtSpot(state, map, { id: 1, table: 'armory' })).toBe('marksman');
  });
});

describe('technology scopes', () => {
  it('W5 changes the bolt-action rifles only; W6b reaches every firearm', () => {
    const state = createInitialState(1, 1);
    const base = (id: string) => ({ ...weaponOf(state, id) });
    const before = { sniper: base('sniper'), marksman: base('marksman'), antimat: base('antimat'), pistol: base('pistol'), bow: base('bow') };
    state.research.done.push('W5b');
    invalidateMods(state);
    expect(weaponOf(state, 'sniper').magSize).toBe(before.sniper.magSize + 5);
    expect(weaponOf(state, 'rifle').boltTime).toBeLessThan(WEAPONS.rifle!.boltTime);
    expect(weaponOf(state, 'marksman').magSize).toBe(before.marksman.magSize);
    expect(weaponOf(state, 'antimat').magSize).toBe(before.antimat.magSize);
    state.research.done.push('W6b');
    invalidateMods(state);
    expect(weaponOf(state, 'pistol').muzzleVelocity).toBeCloseTo(before.pistol.muzzleVelocity * 1.1, 6);
    expect(weaponOf(state, 'bow').muzzleVelocity).toBe(before.bow.muzzleVelocity);
    expect(weaponOf(state, 'antimat').pierce).toBe(before.antimat.pierce + 2);
  });
});

describe('save', () => {
  it('migrates a version-7 save: the weapon in the hands becomes the first slot', () => {
    const state = createInitialState(9, 1);
    state.player.weapon.mag = 3;
    state.player.weapon.zeroIdx = 2;
    const raw = JSON.parse(serialize(state)) as Record<string, unknown> & { player: Record<string, unknown> };
    raw.version = 7;
    delete raw.player.loadout;
    const loaded = migrate(raw);
    expect(loaded.player.loadout.slots[0]).toMatchObject({ id: 'rifle', mag: 3, zeroIdx: 2 });
    expect(loaded.player.loadout.slots[1]).toBeNull();
    expect(loaded.player.loadout.active).toBe(0);
    expect(loaded.player.loadout.arrows).toBe(0);
  });
});

// W1: what the player carries — two long guns and a sidearm (data/weapons.ts LOADOUT) — switching
// between them, picking weapons up and putting them down, the weapons found in a search, and spent
// arrows lying about. The weapon in the hands is PlayerState.weapon (as before W1); the loadout's
// active slot names the same weapon and receives its magazine and sight settings when it is put away.

import { rand, stream } from '../../core/rng.ts';
import type { EventBus } from '../../core/events.ts';
import type { GameState, PlayerState, WeaponItem } from '../../core/types.ts';
import { LOADOUT, WEAPON_FINDS, WEAPONS, type WeaponDef } from '../../data/weapons.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { getMod } from '../research/modifiers.ts';
import type { SimContext } from '../system.ts';
import { heightAt } from './collision.ts';

type Emit = EventBus['emit'];

export function weaponDef(id: string): WeaponDef {
  return WEAPONS[id] ?? WEAPONS.rifle!;
}

/** A weapon as it comes off a shelf: magazine full, lowest magnification, nearest zero. */
export function freshItem(id: string): WeaponItem {
  const def = weaponDef(id);
  return { id: def.id, mag: def.magSize, zeroIdx: 0, zoom: def.zoomMin };
}

/** Slots a weapon of this kind may go into. */
export function slotsFor(id: string): number[] {
  return weaponDef(id).slot === 'side' ? [LOADOUT.sideSlot] : [0, 1];
}

/** Write the live state of the weapon in the hands back into its slot. */
export function syncActive(p: PlayerState): void {
  const item = p.loadout.slots[p.loadout.active];
  if (!item) return;
  item.id = p.weapon.id;
  item.mag = p.weapon.mag;
  item.zeroIdx = p.weapon.zeroIdx;
  item.zoom = p.weapon.zoom;
}

/** Take the weapon of `slot` into the hands (no time passes: callers handle the switch). */
export function loadSlot(p: PlayerState, slot: number): void {
  const item = p.loadout.slots[slot];
  if (!item) return;
  p.loadout.active = slot;
  p.weapon.id = item.id;
  p.weapon.mag = item.mag;
  p.weapon.zeroIdx = item.zeroIdx;
  p.weapon.zoom = item.zoom;
  p.weapon.boltT = 0;
  p.weapon.reloadT = 0;
}

/** The next occupied slot after the active one (cyclic), or -1 when there is no other weapon. */
export function nextSlot(p: PlayerState): number {
  const n = p.loadout.slots.length;
  for (let i = 1; i < n; i++) {
    const s = (p.loadout.active + i) % n;
    if (p.loadout.slots[s]) return s;
  }
  return -1;
}

/** Seconds a switch to `slot` takes: put the current one away, bring the next one up. */
export function switchSeconds(p: PlayerState, slot: number): number {
  const item = p.loadout.slots[slot];
  return LOADOUT.holster + (item ? weaponDef(item.id).drawTime : 0);
}

/** Begin switching to `slot` (-1: the next one). Returns false when there is nothing to switch to. */
export function startSwitch(state: GameState, emit: Emit, slot: number): boolean {
  const p = state.player;
  const L = p.loadout;
  const target = slot < 0 ? nextSlot(p) : slot;
  if (target < 0 || target >= L.slots.length || !L.slots[target]) return false;
  if (target === (L.next ?? L.active)) return false;
  syncActive(p);
  // A reload that has not finished is abandoned (the rounds stay in the pouch).
  p.weapon.reloadT = 0;
  const from = L.slots[L.active]?.id ?? '';
  L.next = target;
  L.switchT = switchSeconds(p, target);
  emit({ type: 'weaponSwitch', from, to: L.slots[target]!.id, seconds: L.switchT });
  return true;
}

/**
 * Every step: a switch asked for by the input, and the switch in progress. The old weapon goes down
 * for LOADOUT.holster seconds, then the new one is in the hands and comes up for its drawTime.
 */
export function updateLoadout(state: GameState, ctx: SimContext): void {
  const p = state.player;
  const L = p.loadout;
  if (ctx.input.weaponSlot !== null && ctx.input.weaponSlot !== undefined && p.aim.deadT <= 0) startSwitch(state, ctx.emit, ctx.input.weaponSlot);
  if (L.switchT <= 0) return;
  L.switchT = Math.max(0, L.switchT - ctx.dt);
  const next = L.next;
  if (next !== null) {
    const draw = weaponDef(L.slots[next]?.id ?? p.weapon.id).drawTime;
    if (L.switchT <= draw) {
      loadSlot(p, next);
      L.next = null;
    }
  }
  if (L.switchT === 0) ctx.emit({ type: 'weaponReady', weapon: p.weapon.id });
}

/** A switch is under way: nothing can be fired, raised or reloaded. */
export function switching(p: PlayerState): boolean {
  return p.loadout.switchT > 0;
}

/**
 * Put `item` into the loadout: a free slot of its kind, otherwise in place of the active weapon (when
 * that is of the same kind) or the first slot of the kind. Returns the slot and what came out of it.
 */
export function stowItem(p: PlayerState, item: WeaponItem, prefer?: number): { slot: number; dropped: WeaponItem | null } {
  const kinds = slotsFor(item.id);
  const L = p.loadout;
  let slot = prefer !== undefined && kinds.includes(prefer) ? prefer : kinds.find((s) => !L.slots[s]);
  if (slot === undefined) slot = kinds.includes(L.active) ? L.active : kinds[0]!;
  if (slot === L.active) syncActive(p);
  const dropped = L.slots[slot] ?? null;
  L.slots[slot] = { ...item };
  if (slot === L.active) {
    if (L.next !== null) L.next = null;
    loadSlot(p, slot);
  } else if (!L.slots[L.active]) loadSlot(p, slot);
  return { slot, dropped: dropped ? { ...dropped } : null };
}

/** Free slot for this weapon, or null. */
export function freeSlotFor(p: PlayerState, id: string): number | null {
  return slotsFor(id).find((s) => !p.loadout.slots[s]) ?? null;
}

/** Remove the weapon of a slot (to the rack). The hands move to another weapon at once. False if it is the last one. */
export function removeSlot(p: PlayerState, slot: number): WeaponItem | null {
  const L = p.loadout;
  const item = L.slots[slot];
  if (!item) return null;
  if (L.slots.filter(Boolean).length <= 1) return null;
  if (slot === L.active) syncActive(p);
  const out = { ...item };
  L.slots[slot] = null;
  if (slot === L.active || L.next === slot) {
    L.next = null;
    L.switchT = 0;
    const other = L.slots.findIndex((s) => s !== null);
    loadSlot(p, other);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Weapons and arrows on the ground
// ---------------------------------------------------------------------------------------------

export function dropItem(state: GameState, item: WeaponItem, pos: readonly [number, number, number]): void {
  const t = state.tactical;
  if (!t) return;
  (t.pickups ??= []).push({ id: state.nextId++, pos: [pos[0], pos[1], pos[2]], item: { ...item } });
}

/** The weapon on the ground within reach of the player (same floor), or null. */
export function pickupInReach(state: GameState): { index: number; dist: number } | null {
  const t = state.tactical;
  if (!t?.pickups?.length) return null;
  const [px, py, pz] = state.player.pos;
  let best: { index: number; dist: number } | null = null;
  t.pickups.forEach((g, index) => {
    if (Math.abs(g.pos[1] - py) > 1.4) return;
    const dist = Math.hypot(g.pos[0] - px, g.pos[2] - pz);
    if (dist <= LOADOUT.pickupReach && (!best || dist < best.dist)) best = { index, dist };
  });
  return best;
}

/** E at a weapon on the ground: into a free slot, or in place of the one it would replace (that one is put down). */
export function takePickup(state: GameState, emit: Emit, index: number): void {
  const t = state.tactical;
  const g = t?.pickups?.[index];
  if (!t || !g) return;
  t.pickups!.splice(index, 1);
  const { slot, dropped } = stowItem(state.player, g.item);
  if (dropped) dropItem(state, dropped, g.pos);
  emit({ type: 'weaponTaken', weapon: g.item.id, slot, dropped: dropped?.id ?? null });
}

/** T1: arrows the quiver holds (LOADOUT.maxArrows and the research `arrows.max`). */
export function quiverMax(state: GameState): number {
  return Math.round(getMod(state, 'arrows.max', LOADOUT.maxArrows));
}

/** A spent arrow comes to rest here (some break; research `arrows.recover` saves more of them). */
export function dropArrow(state: GameState, pos: readonly [number, number, number]): void {
  const t = state.tactical;
  if (!t || state.flags.range) return;
  if (rand(stream(state, 'tactical.arrow')) > Math.min(1, getMod(state, 'arrows.recover', LOADOUT.arrowSurvive))) return;
  (t.arrows ??= []).push({ id: state.nextId++, pos: [pos[0], pos[1], pos[2]] });
}

/** Walking over spent arrows picks them up. */
export function collectArrows(state: GameState, emit: Emit): void {
  const t = state.tactical;
  if (!t?.arrows?.length) return;
  const p = state.player;
  let n = 0;
  const max = quiverMax(state);
  for (let i = t.arrows.length - 1; i >= 0; i--) {
    const a = t.arrows[i]!;
    if (p.loadout.arrows >= max) break;
    if (Math.abs(a.pos[1] - p.pos[1]) > 2 || Math.hypot(a.pos[0] - p.pos[0], a.pos[2] - p.pos[2]) > LOADOUT.arrowReach) continue;
    t.arrows.splice(i, 1);
    p.loadout.arrows += 1;
    n++;
  }
  if (n > 0) emit({ type: 'arrowsPicked', n });
}

// ---------------------------------------------------------------------------------------------
// Weapons found in a search
// ---------------------------------------------------------------------------------------------

/** Type id of the enterable building a search point is in, and its placement index (null: none). */
function buildingOfSpot(map: TacticalMap, spotId: number): { def: string; placement: number } | null {
  const b = map.buildings[map.lootSpots[spotId]?.building ?? -1];
  if (!b || b.enter === undefined) return null;
  const pl = map.placements[b.enter];
  return pl ? { def: pl.def, placement: b.enter } : null;
}

function pickWeighted(r: number, weights: Readonly<Record<string, number>>): string | null {
  const entries = Object.entries(weights).filter(([id, w]) => w > 0 && WEAPONS[id]);
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let x = r * total;
  for (const [id, w] of entries) {
    if ((x -= w) < 0) return id;
  }
  return entries.length > 0 ? entries[entries.length - 1]![0] : null;
}

/**
 * What weapon (if any) a search of this point turns up (data/weapons.ts WEAPON_FINDS). The first
 * matching entry decides; `seq` hands out in the order the building's matching shelves are searched
 * (the first rack opened in a JGSDF armory holds the sniper rifle, whichever it is). A shelf gives a
 * weapon once per game (world.weaponsTaken; not recorded on the firing range / in the yards).
 */
export function weaponAtSpot(state: GameState, map: TacticalMap, spot: { id: number; table?: string }): string | null {
  const t = state.tactical;
  if (!t) return null;
  const where = buildingOfSpot(map, spot.id);
  if (!where) return null;
  const e = WEAPON_FINDS.findIndex((f) => where.def.startsWith(f.where) && (f.cell === undefined || f.cell === t.cell) && (!f.tables || f.tables.includes(spot.table ?? '')));
  const entry = WEAPON_FINDS[e];
  if (!entry) return null;
  const taken = state.world.weaponsTaken?.[String(t.cell)] ?? [];
  // "placement:entry:spot" — the sequence counts only the shelves of this entry in this building.
  const prefix = `${where.placement}:${e}:`;
  const key = `${prefix}${spot.id}`;
  if (taken.includes(key)) return null;
  const n = taken.filter((k) => k.startsWith(prefix)).length;
  let id: string | null = null;
  if (entry.seq && n < entry.seq.length) id = entry.seq[n]!;
  else {
    const rng = stream(state, 'tactical.weaponFind');
    if (rand(rng) < entry.chance) id = pickWeighted(rand(rng), entry.weights);
  }
  // A shelf of a sequence counts once searched (so the next one holds the next weapon); others when they gave one.
  if (!state.flags.range && (entry.seq || id)) ((state.world.weaponsTaken ??= {})[String(t.cell)] ??= []).push(key);
  return id;
}

/** A search found `id`: into a free slot, or left on the floor at the shelf. */
export function foundWeapon(state: GameState, emit: Emit, map: TacticalMap | null, id: string, at: { pos: [number, number]; y?: number }): number | null {
  const p = state.player;
  const item = freshItem(id);
  const free = freeSlotFor(p, id);
  if (free !== null) {
    stowItem(p, item, free);
    emit({ type: 'weaponFound', weapon: id, slot: free });
    return free;
  }
  const y = at.y ?? (map ? heightAt(map, at.pos[0], at.pos[1]) : p.pos[1]);
  dropItem(state, item, [at.pos[0], y, at.pos[1]]);
  emit({ type: 'weaponFound', weapon: id, slot: null });
  return null;
}

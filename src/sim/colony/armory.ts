// W1: the weapon rack at home and the workshop. The rack keeps weapons the player is not carrying
// (colony.rack); a weapon kind on the rack also lets expeditions take the matching gear before its
// technology (data/colony.ts EXPEDITION_WEAPONS). The workshop makes the bow and arrows (data/weapons.ts CRAFT).

import type { GameState } from '../../core/types.ts';
import { CRAFT, LOADOUT, WEAPONS, type CraftItem } from '../../data/weapons.ts';
import { isBuilt } from '../build/structures.ts';
import { techAvailable } from '../research/modifiers.ts';
import { freshItem, freeSlotFor, quiverMax, removeSlot, stowItem } from '../tactical/loadout.ts';
import { playerAtHome } from './morale.ts';
import { logEntry, moveStock, type ColonyCtx } from './stock.ts';

/** Put the weapon of a loadout slot on the rack. Home only; the last weapon stays in the hands. */
export function rackStore(c: ColonyCtx, slot: number): string | null {
  const { state } = c;
  if (!playerAtHome(state)) return 'notHome';
  const rack = (state.colony.rack ??= []);
  if (rack.length >= LOADOUT.rackSize) return 'rackFull';
  const item = removeSlot(state.player, slot);
  if (!item) return 'lastWeapon';
  rack.push(item);
  logEntry(c, 'economy', 'log.rackStored', { gun: item.id });
  return null;
}

/** Take a weapon from the rack into a free slot of its kind, or in place of the one in `slot` (which goes on the rack). */
export function rackTake(c: ColonyCtx, index: number, slot?: number): string | null {
  const { state } = c;
  if (!playerAtHome(state)) return 'notHome';
  const rack = state.colony.rack ?? [];
  const item = rack[index];
  if (!item) return 'noWeapon';
  rack.splice(index, 1);
  const free = freeSlotFor(state.player, item.id);
  const { slot: put, dropped } = stowItem(state.player, item, free ?? slot);
  if (dropped) rack.push(dropped);
  c.emit({ type: 'weaponTaken', weapon: item.id, slot: put, dropped: dropped?.id ?? null });
  logEntry(c, 'economy', 'log.rackTaken', { gun: item.id });
  return null;
}

/** Why the workshop cannot make `item` now (null: it can). */
export function craftBlocked(state: GameState, item: string): string | null {
  const r = CRAFT[item as CraftItem];
  if (!r) return 'unknownItem';
  if (!playerAtHome(state)) return 'notHome';
  if (!techAvailable(state, r.tech)) return 'locked';
  if (!state.flags.unlockAll && !state.build.structures.some((s) => s.def === r.building && isBuilt(s))) return 'noWorkshop';
  for (const [res, n] of Object.entries(r.cost)) if ((state.colony.stock[res as 'wood'] ?? 0) < n) return 'noMaterials';
  if (item === 'arrows' && state.player.loadout.arrows >= quiverMax(state)) return 'quiverFull';
  if (item === 'bow' && freeSlotFor(state.player, 'bow') === null && (state.colony.rack?.length ?? 0) >= LOADOUT.rackSize) return 'rackFull';
  return null;
}

export function craft(c: ColonyCtx, item: string): string | null {
  const { state } = c;
  const why = craftBlocked(state, item);
  if (why) return why;
  const r = CRAFT[item as CraftItem];
  for (const [res, n] of Object.entries(r.cost)) moveStock(c, res as 'wood', -n);
  if (item === 'bow') {
    const free = freeSlotFor(state.player, 'bow');
    if (free !== null) stowItem(state.player, freshItem('bow'), free);
    else (state.colony.rack ??= []).push(freshItem('bow'));
    // A new bow comes with a first quiver.
    state.player.loadout.arrows = Math.min(quiverMax(state), state.player.loadout.arrows + CRAFT.arrows.n);
    c.emit({ type: 'crafted', item, n: 1 });
  } else {
    const n = Math.min(CRAFT.arrows.n, quiverMax(state) - state.player.loadout.arrows);
    state.player.loadout.arrows += n;
    c.emit({ type: 'crafted', item, n });
  }
  logEntry(c, 'economy', item === 'bow' ? 'log.craftedBow' : 'log.craftedArrows', { n: item === 'bow' ? 1 : CRAFT.arrows.n });
  return null;
}

/** A weapon of this class (or id) is on the rack. */
export function rackHas(state: GameState, test: (id: string) => boolean): boolean {
  return (state.colony.rack ?? []).some((w) => WEAPONS[w.id] !== undefined && test(w.id));
}

// C1: what a companion carries stays where they fall (as a fallen player's pack does, MP2): the
// player picks it up with E (encounters.ts lootRemains). A rack gun they had lies beside them.

import type { GameState, ResourceId, Survivor } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { WEAPONS } from '../../data/weapons.ts';
import { bodyPos, companionGun, companionPid, usesRounds } from '../tactical/companions.ts';
import { dropItem } from '../tactical/loadout.ts';

/** Rounds a companion holds: carried plus those in the gun (stock rounds). */
export function roundsHeld(s: Survivor): number {
  const cp = s.party;
  if (!cp) return 0;
  const g = companionGun(cp);
  const per = g ? (WEAPONS[g]?.ammoPerShot ?? 1) : 1;
  return cp.ammo + (usesRounds(cp) ? cp.mag * per : 0);
}

/** A companion fell: their pack (and rack gun) is left at the body when it is in this area; otherwise it is lost. */
export function leavePack(state: GameState, s: Survivor): void {
  const cp = s.party;
  const t = state.tactical;
  if (!cp || !t) return;
  const pos = bodyPos(state, s);
  if (!pos) return;
  const inv: Partial<Record<ResourceId, number>> = {};
  for (const [res, n] of Object.entries(cp.carry) as [ResourceId, number][]) if (n > 0) inv[res] = n;
  const rounds = Math.floor(roundsHeld(s) + 1e-9);
  if (rounds > 0) inv.ammo = (inv.ammo ?? 0) + rounds;
  if (Object.keys(inv).length > 0) {
    const list = (t.remains ??= []);
    list.push({ id: state.nextId++, pid: companionPid(s.id), name: s.name, pos, yaw: cp.yaw, inv });
    while (list.length > BALANCE.multiplayer.maxRemains) list.shift();
  }
  if (cp.gun) dropItem(state, cp.gun, [pos[0] + 0.5, pos[1], pos[2]]);
  cp.carry = {};
  cp.ammo = 0;
  cp.mag = 0;
  cp.gun = null;
}

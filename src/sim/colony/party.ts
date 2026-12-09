// MP2: the colony's side of a multiplayer game. Death does not skip three days for everyone (the
// single-player rule, morale.ts): a fallen player leaves what they carried with their body (their
// team-mates can take it) and comes back to the base BALANCE.multiplayer.reviveMinutes later while
// the others play on. When everyone is down: with a colony, time runs on until the last of them is
// due and the whole party wakes up at the base; without one, the game is lost.

import { jeepAfterFall } from '../world/jeep.ts';
import { toAbsMinutes } from '../../core/time.ts';
import type { GameState, PlayerState } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { COLONY } from '../../data/colony.ts';
import { TACTICAL } from '../../data/tactical.ts';
import type { SimContext } from '../system.ts';
import { areaOf } from '../tactical/area.ts';
import { DEATH_HOLD } from '../tactical/combat.ts';
import { asPlayer, party, pidOf } from '../tactical/party.ts';
import { placePlayer } from '../tactical/player.ts';
import { weaponOf } from '../tactical/weapon.ts';
import { clearZombiesNear } from '../tactical/zombies.ts';
import { ctxNow, logEntry, moveStock, playerAmmoMax, type ColonyCtx } from './stock.ts';
import { isAlive } from './survivors.ts';

const M = BALANCE.multiplayer;

/** The same colony context, as another player (their pocket; events tagged with their id). */
export function forOthers(c: ColonyCtx, fn: (c: ColonyCtx) => void): void {
  const { state } = c;
  if (!state.players) return;
  const self = state.player;
  for (const k in state.players) {
    const p = state.players[k]!;
    if (p.away) continue;
    const pid = p.id;
    state.player = p;
    try {
      fn({ ...c, emit: (e) => c.emit(e.pid === undefined ? { ...e, pid } : e) });
    } finally {
      state.player = self;
    }
  }
}

/** The fall: the pack stays with the body, the wait for the return begins. */
function fall(state: GameState, ctx: SimContext, p: PlayerState, now: number): void {
  const c = ctxNow(state, ctx.grid, ctx.emit);
  const inv: PlayerState['inv'] = {};
  for (const [res, n] of Object.entries(p.inv)) if ((n ?? 0) > 0) inv[res as keyof PlayerState['inv']] = n;
  p.inv = { ammo: 0, ears: 0 };
  const t = state.tactical;
  if (t) {
    const list = (t.remains ??= []);
    list.push({ id: state.nextId++, pid: p.id ?? 0, name: p.name ?? '', pos: [p.pos[0], p.pos[1], p.pos[2]], yaw: p.yaw, inv });
    while (list.length > M.maxRemains) list.shift();
  }
  p.reviveAt = now + M.reviveMinutes;
  p.scoped = false;
  logEntry(c, 'death', 'log.mpDown', { name: p.name ?? '', min: M.reviveMinutes });
  ctx.emit({ type: 'mateDown', name: p.name ?? '', pid: pidOf(state, p) });
}

/** Back on their feet: at the base when the area is the base, otherwise where the road comes in. */
function revive(state: GameState, ctx: SimContext, p: PlayerState, wipe: boolean): void {
  const c = ctxNow(state, ctx.grid, ctx.emit);
  const P = BALANCE.player;
  const home = state.world.homeCell;
  const local = p === state.player;
  const area = areaOf(state);
  if (wipe && !local) {
    p.cell = -1; // beside the host on the next step (tactical/peers.ts)
  } else if (wipe && home !== null && (p.cell !== home || !area)) {
    // Everyone was down: the party is carried home (V1: with the jeep that stood there; the rescued stay).
    jeepAfterFall(c, p.cell);
    p.cell = home;
    state.world.travel = null;
    state.tactical = null; // the home area is made and the host placed at its centre
  } else if (area) {
    const map = area.map;
    if (map.params.isHome) placePlayer(p, map, map.spawn.home[0], map.spawn.home[1], 0);
    else placePlayer(p, map, map.spawn.edge[0], map.spawn.edge[1], map.spawn.edgeYaw);
    clearZombiesNear(state, area, p.pos[0], p.pos[2], wipe ? P.reviveClear : TACTICAL.player.radius + 8);
  }
  p.warp = (p.warp ?? 0) + 1;
  p.hp = P.hp;
  p.stamina = P.stamina;
  p.breath = P.breath;
  p.stance = 'stand';
  p.eye = TACTICAL.player.eyeHeight.stand;
  p.infectedUntil = null;
  p.aim.airPeak = null;
  p.aim.deadT = 0;
  p.aim.interactT = 0;
  p.aim.interactId = null;
  delete p.reviveAt;
  // The colony makes sure nobody comes back to an empty armoury (as in single-player).
  const short = COLONY.health.recoverAmmo - state.colony.stock.ammo;
  if (short > 0) moveStock(c, 'ammo', short);
  const give = Math.min(playerAmmoMax(state), state.colony.stock.ammo, Math.max(COLONY.health.recoverAmmo, asPlayer(state, p, ctx, () => weaponOf(state).magSize)));
  p.inv.ammo = (p.inv.ammo ?? 0) + moveStock(c, 'ammo', -give);
  // An empty pack is not left lying about once its owner is up again.
  const t = state.tactical;
  if (t?.remains) t.remains = t.remains.filter((r) => r.pid !== (p.id ?? 0) || Object.keys(r.inv).length > 0);
  logEntry(c, 'death', 'log.mpBack', { name: p.name ?? '' });
  asPlayer(state, p, ctx, (pc) => pc.emit({ type: 'playerRevived' }));
  ctx.emit({ type: 'mateBack', name: p.name ?? '', pid: pidOf(state, p) });
}

/** Every step of a multiplayer game (instead of morale.ts updatePlayerDeath). */
export function updatePartyDeath(state: GameState, ctx: SimContext): void {
  if (state.flags.range || state.flags.defeat) return;
  const now = toAbsMinutes(state.time);
  const all = party(state);
  for (const p of all) {
    const a = p.aim;
    if (a.deadT <= 0 || a.deadT > DEATH_HOLD) continue; // alive, or still on the death screen
    if (p.reviveAt === undefined) fall(state, ctx, p, now);
  }
  const present = all.filter((p) => !p.away);
  const down = present.length > 0 && present.every((p) => p.aim.deadT > 0 && p.reviveAt !== undefined);
  if (down) {
    if (!state.colony.survivors.some(isAlive)) {
      state.flags.defeat = true;
      logEntry(ctxNow(state, ctx.grid, ctx.emit), 'death', 'log.defeat', {});
      ctx.emit({ type: 'defeat', reason: 'noColony' });
      return;
    }
    // Nobody is playing: the clock runs on to the last return, then the whole party wakes at home.
    const last = Math.max(...present.map((p) => p.reviveAt!));
    if (last > now) {
      state.flags.skipMinutes = last - now;
      return;
    }
    // The host first: its area may be remade at home, where the others are then put beside it.
    for (const p of all) if (p.aim.deadT > 0 && p.reviveAt !== undefined) revive(state, ctx, p, true);
    return;
  }
  for (const p of all) if (p.aim.deadT > 0 && p.reviveAt !== undefined && now >= p.reviveAt) revive(state, ctx, p, false);
}

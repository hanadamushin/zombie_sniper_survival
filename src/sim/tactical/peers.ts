// MP2: the other players' bodies in the host's sim. A guest's browser walks its own body, aims,
// fires and reloads (the feel stays local); what it reports arrives here as a PeerFrame per step
// (pose, gear) and as commands (its shots, its falls). The host's sim does everything that touches
// the world for that body: bites, ears, searches, knife, death and revival.

import type { CommandHandlers } from '../system.ts';
import type { SimContext } from '../system.ts';
import { createInitialState, type GameState, type PlayerState } from '../../core/types.ts';

type Vec3Tuple = [number, number, number];
import { BALANCE } from '../../data/balance.ts';
import { TACTICAL } from '../../data/tactical.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { areaOf, type TacticalArea } from './area.ts';
import { spawnBullet } from './ballistics.ts';
import { supportAt } from './collision.ts';
import { hurtPlayer } from './health.ts';
import { others } from './party.ts';
import { weaponOf } from './weapon.ts';
import { hearShot } from './zombies.ts';

const M = BALANCE.multiplayer;

/** A fresh body for a player who joins (the start kit of a new game). */
export function newPeer(state: GameState, id: number, name: string): PlayerState {
  const p = createInitialState(0, state.difficulty).player;
  p.id = id;
  p.name = name;
  p.cell = -1; // placed beside the host on the next step (syncPeers)
  p.warp = 0;
  return p;
}

/** Put `p` on its feet beside `host` (a spot of its own by id), standing still. */
export function placeBeside(p: PlayerState, host: PlayerState, map: TacticalMap): void {
  const a = ((p.id ?? 1) * 2.1) % (Math.PI * 2);
  const x = Math.min(map.size - 2, Math.max(2, host.pos[0] + Math.cos(a) * M.joinOffset));
  const z = Math.min(map.size - 2, Math.max(2, host.pos[2] + Math.sin(a) * M.joinOffset));
  p.pos = [x, supportAt(map, x, z, host.pos[1] + 0.3), z];
  p.vel = [0, 0, 0];
  p.yaw = host.yaw;
  p.pitch = 0;
  p.warp = (p.warp ?? 0) + 1;
}

/** Every step (host of a multiplayer game): take the bodies' reports; bring everyone into this area. */
export function syncPeers(state: GameState, area: TacticalArea, ctx: SimContext): void {
  const t = state.tactical;
  if (!t) return;
  const map = area.map;
  const S = map.size;
  for (const p of others(state)) {
    if (p.cell !== t.cell) {
      // A new area (the party arrived, the host walked over the edge, a new player): beside the host.
      p.cell = t.cell;
      placeBeside(p, state.player, map);
      continue;
    }
    const f = p.id !== undefined ? ctx.peers?.[String(p.id)] : undefined;
    // Reports made before the body was moved by force (or before it fell) are out of date.
    if (!f || (f.warp ?? 0) < (p.warp ?? 0) || p.aim.deadT > 0) continue;
    if (f.pose) {
      const q = f.pose;
      p.pos = [Math.min(S - 1, Math.max(1, q.pos[0])), q.pos[1], Math.min(S - 1, Math.max(1, q.pos[2]))];
      p.yaw = q.yaw;
      p.pitch = q.pitch;
      p.stance = q.stance;
      p.scoped = q.scoped;
      p.eye = TACTICAL.player.eyeHeight[q.stance];
    }
    if (f.gear) {
      const g = f.gear;
      if (g.weapon) p.weapon = { ...g.weapon };
      if (g.loadout) p.loadout = { ...g.loadout, slots: g.loadout.slots.map((s) => (s ? { ...s } : null)), arrows: p.loadout.arrows };
      p.inv.ammo = Math.max(0, (p.inv.ammo ?? 0) - Math.max(0, g.spent));
      p.loadout.arrows = Math.max(0, p.loadout.arrows - Math.max(0, g.spentArrows));
    }
  }
}

const unit = (d: Vec3Tuple): Vec3Tuple => {
  const n = Math.hypot(d[0], d[1], d[2]) || 1;
  return [d[0] / n, d[1] / n, d[2] / n];
};

/** Commands of the multiplayer seats (given by the host's network layer). */
export const peerCommands: CommandHandlers = {
  mpSetup(state, cmd) {
    state.player.id = cmd.self;
    state.player.name = cmd.name;
    state.players ??= {};
  },
  mpPeer(state, cmd) {
    const ps = state.players;
    if (!ps || cmd.peer === state.player.id) return;
    const key = String(cmd.peer);
    if (cmd.gone) {
      delete ps[key];
      return;
    }
    const p = (ps[key] ??= newPeer(state, cmd.peer, cmd.name));
    p.name = cmd.name;
    if (cmd.online) delete p.away;
    else p.away = true;
  },
  // Run as the player who fired (sim/index.ts: commands with a pid).
  peerShot(state, cmd, ctx) {
    const p = state.player;
    const area = areaOf(state);
    if (cmd.pid === undefined || !area || !state.tactical || p.aim.deadT > 0 || p.away || cmd.dirs.length === 0) return;
    const def = weaponOf(state, cmd.weapon);
    const rewind = Math.max(0, Math.min(M.historySteps - 2, Math.round(cmd.rewind)));
    for (const d of cmd.dirs.slice(0, 16)) {
      const b = spawnBullet(state, def, cmd.origin, unit(d));
      if (!b) continue;
      b.owner = p.id;
      if (rewind > 0) b.rewind = rewind;
    }
    p.stats.shots += 1;
    ctx.emit({ type: 'peerShot', pos: [...cmd.origin], dir: unit(cmd.dirs[0]!), weapon: def.id });
    if (def.noise > 0 && !state.flags.range) {
      const heard = hearShot(state, area, cmd.origin, def.noise);
      ctx.emit({ type: 'gunshotHeard', pos: [...cmd.origin], radius: def.noise, heard });
    }
  },
  peerFall(state, cmd, ctx) {
    if (cmd.pid === undefined) return;
    const amount = Math.max(0, Math.min(BALANCE.player.hp, Math.round(cmd.amount)));
    if (amount > 0) hurtPlayer(state, ctx, amount, 'fall');
  },
};

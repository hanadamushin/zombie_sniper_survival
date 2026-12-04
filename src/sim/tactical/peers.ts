// MP2: the other players' bodies in the host's sim. A guest's browser walks its own body, aims,
// fires and reloads (the feel stays local); what it reports arrives here as a PeerFrame per step
// (pose, gear) and as commands (its shots, its falls). The host's sim does everything that touches
// the world for that body: bites, ears, searches, knife, death and revival.

import type { CommandHandlers } from '../system.ts';
import type { SimContext } from '../system.ts';
import { createInitialState, type GameState, type PlayerState, type StaticGrid } from '../../core/types.ts';
import type { GameEvent } from '../../core/events.ts';

type Vec3Tuple = [number, number, number];
import { BALANCE } from '../../data/balance.ts';
import { TACTICAL } from '../../data/tactical.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { areaOf, walkAcross, type TacticalArea } from './area.ts';
import { spawnBullet } from './ballistics.ts';
import { supportAt } from './collision.ts';
import { hurtPlayer } from './health.ts';
import { others, party, withPlayer } from './party.ts';
import { ctxNow, logEntry } from '../colony/stock.ts';
import { weaponOf } from './weapon.ts';
import { hearShot } from './zombies.ts';
import { applyAgreedSpeed } from '../time.ts';
import { settleProposal } from '../world/proposals.ts';
import { placePlayer } from './player.ts';
import { clearZombiesNear } from './zombies.ts';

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

/**
 * MP4: a player who joined a game under way comes from the base: at its middle when this area is the
 * base, otherwise where the road comes in (as a fallen player comes back, colony/party.ts). The
 * zombies right there step aside.
 */
export function placeFromBase(state: GameState, p: PlayerState, area: TacticalArea): void {
  const map = area.map;
  const a = ((p.id ?? 1) * 2.1) % (Math.PI * 2);
  const [sx, sz] = map.params.isHome ? map.spawn.home : map.spawn.edge;
  const x = Math.min(map.size - 2, Math.max(2, sx + Math.cos(a) * M.joinOffset));
  const z = Math.min(map.size - 2, Math.max(2, sz + Math.sin(a) * M.joinOffset));
  placePlayer(p, map, x, z, map.params.isHome ? 0 : map.spawn.edgeYaw);
  p.pos[1] = supportAt(map, x, z, p.pos[1] + 0.3);
  p.aim.airPeak = null;
  p.warp = (p.warp ?? 0) + 1;
  clearZombiesNear(state, area, x, z, M.joinClear);
}

/**
 * MP4: a saved multiplayer game is continued in a new room. The room ids of the old one mean nothing
 * now: every other player's body waits in `mp.resting` until its owner joins again (by mark, or by
 * name), the room's members, speeds and any open proposal start afresh. The host's own body stays
 * `state.player`.
 */
export function restForResume(state: GameState): void {
  const mp = state.mp;
  const resting = [...(mp?.resting ?? [])];
  for (const k in state.players ?? {}) {
    const p = state.players![k]!;
    delete p.away;
    delete p.fromBase;
    resting.push(p);
  }
  // The seats come back with the room's mpSetup / mpPeer (commands queued in the lobby before that are dropped).
  delete state.players;
  state.mp = { host: mp?.host ?? state.player.id ?? 0, members: {}, speeds: {}, proposal: null, nextProposal: mp?.nextProposal ?? 1 };
  if (resting.length) state.mp.resting = resting;
  state.time.speed = 1;
}

/** MP4: the body of a returning player, taken out of `mp.resting` (by mark first, then by name). */
function takeResting(state: GameState, mark: string | undefined, name: string): PlayerState | null {
  const list = state.mp?.resting;
  if (!list?.length) return null;
  let i = mark ? list.findIndex((p) => p.mark === mark) : -1;
  if (i < 0) i = list.findIndex((p) => (p.name ?? '') === name);
  if (i < 0) return null;
  const [p] = list.splice(i, 1);
  if (list.length === 0) delete state.mp!.resting;
  return p!;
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
  p.aim.airPeak = null; // put down, not fallen
  p.warp = (p.warp ?? 0) + 1;
}

/**
 * MP3: someone walked over the edge into the next cell (07c): the whole party goes with them. Every
 * other player — the host's own body too, near or far, alive or down — is put beside `lead` in the
 * area just entered (their pages take the place by `warp`).
 */
export function gatherBeside(state: GameState, lead: PlayerState, map: TacticalMap): void {
  const t = state.tactical;
  if (!t) return;
  for (const p of party(state)) {
    if (p === lead) continue;
    p.cell = t.cell;
    placeBeside(p, lead, map);
  }
}

/** MP3: `lead` stepped over the edge: everyone else follows to their side, and the log says why. */
export function crossedTogether(state: GameState, lead: PlayerState, map: TacticalMap, grid: StaticGrid | null, emit: (e: GameEvent) => void): void {
  gatherBeside(state, lead, map);
  logEntry(ctxNow(state, grid, emit), 'travel', 'log.mpCrossed', { name: lead.name ?? '', cell: state.tactical?.cell ?? lead.cell });
}

/**
 * MP3: a guest's page lets its body step over an open edge, as the single-player game does: the
 * host's sim then makes that cell the current one for everybody (area.ts walkAcross, run as that
 * guest), and gathers the party beside them. Returns the new area, or null.
 */
export function partyCross(state: GameState, grid: StaticGrid | null, emit: (e: GameEvent) => void): TacticalArea | null {
  const t = state.tactical;
  const area = t ? areaOf(state) : null;
  if (!t || !area) return null;
  const S = area.map.size;
  for (const p of others(state)) {
    if (p.away || p.aim.deadT > 0 || p.cell !== t.cell) continue;
    const [x, , z] = p.pos;
    if (x >= 0 && x <= S && z >= 0 && z <= S) continue;
    const next = withPlayer(state, p, () => walkAcross(state, grid, emit));
    if (!next) continue; // a shut edge (the sea, a real-map area still loading): held at it
    p.warp = (p.warp ?? 0) + 1; // the guest's page takes the position on this side of the seam
    crossedTogether(state, p, next.map, grid, emit);
    return next;
  }
  return null;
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
      // MP4: someone who joined a game under way comes from the base instead.
      p.cell = t.cell;
      if (p.fromBase) placeFromBase(state, p, area);
      else placeBeside(p, state.player, map);
      delete p.fromBase;
      continue;
    }
    const f = p.id !== undefined ? ctx.peers?.[String(p.id)] : undefined;
    // Reports made before the body was moved by force (or before it fell) are out of date.
    if (!f || (f.warp ?? 0) < (p.warp ?? 0) || p.aim.deadT > 0) continue;
    if (f.pose) {
      const q = f.pose;
      // MP3: a little over an open edge is how a guest walks into the next cell (partyCross).
      const over = TACTICAL.world.crossOver;
      p.pos = [Math.min(S + over, Math.max(-over, q.pos[0])), q.pos[1], Math.min(S + over, Math.max(-over, q.pos[2]))];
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
  mpSetup(state, cmd, ctx) {
    state.player.id = cmd.self;
    state.player.name = cmd.name;
    if (cmd.mark) state.player.mark = cmd.mark;
    state.players ??= {};
    // MP3: the room's shared decisions (speed by agreement, proposals to move).
    const mp = (state.mp ??= { host: cmd.self, members: {}, speeds: {}, proposal: null, nextProposal: 1 });
    mp.host = cmd.self;
    mp.members[String(cmd.self)] = { name: cmd.name };
    mp.speeds[String(cmd.self)] ??= state.time.speed === 0 ? 1 : state.time.speed;
    applyAgreedSpeed(state, ctx);
  },
  mpPeer(state, cmd, ctx) {
    const ps = state.players;
    if (!ps || cmd.peer === state.player.id) return;
    const key = String(cmd.peer);
    const mp = state.mp;
    if (cmd.gone) {
      // MP4: their body waits with the saved game's others: coming back (to this room, or to a
      // continued one) gives it back to them.
      const p = ps[key];
      if (p && mp) {
        delete p.away;
        delete p.fromBase;
        p.cell = -1;
        const list = (mp.resting ??= []);
        list.push(p);
        while (list.length > M.maxResting) list.shift();
      }
      delete ps[key];
      if (mp) {
        delete mp.members[key];
        delete mp.speeds[key];
      }
    } else {
      let p = ps[key];
      if (!p) {
        // MP4: a player of the saved game takes their body back; anyone else starts with the kit of a new game.
        const back = takeResting(state, cmd.mark, cmd.name);
        if (back) {
          p = back;
          p.id = cmd.peer;
          // Still in this area: where they stood when the game was saved. Otherwise beside the host.
          if (!state.tactical || p.cell !== state.tactical.cell) p.cell = -1;
        } else {
          p = newPeer(state, cmd.peer, cmd.name);
          // In an area: from the base. On the road: with the party (beside the host on arrival).
          if (cmd.late && state.tactical && !state.world.travel) p.fromBase = true;
        }
        ps[key] = p;
        if (back || cmd.late) {
          const c = ctxNow(state, ctx.grid, ctx.emit);
          logEntry(c, 'people', back ? 'log.mpReturned' : 'log.mpJoined', { name: cmd.name });
          ctx.emit({ type: 'mateJoined', name: cmd.name, back: Boolean(back) });
        }
      }
      if (cmd.mark) p.mark = cmd.mark;
      p.name = cmd.name;
      if (cmd.online) delete p.away;
      else p.away = true;
      if (mp) mp.members[key] = cmd.online ? { name: cmd.name } : { name: cmd.name, away: true };
    }
    // MP3: whoever is here now decides the speed; a proposal waits for a newcomer too (or goes ahead without one who left).
    applyAgreedSpeed(state, ctx);
    settleProposal(state, ctx);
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

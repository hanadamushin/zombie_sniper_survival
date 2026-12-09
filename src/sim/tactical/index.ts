// Tactical layer: player -> weapon -> bullets -> zombies -> knife / ears / damage (owner: 03 world, 04 sniping).
// Called EVERY fixed step (60 Hz). At x10 the player is assumed to be inside the base, so this
// system may batch/simplify its work (check state.time.speed).
//
// Files: area.ts (operation-area life cycle + where the generated map lives), player.ts
// (movement, view ray), collision.ts (raycasts, height, nav tiles, spatial hash), weapon.ts (scope,
// sway, trigger, reload), ballistics.ts (bullets), zombies.ts (spawning, AI, hit shapes, damage),
// combat.ts (knife, ears, falls, death), health.ts (damage to the player), range.ts (debug firing range).
// MP2: party.ts (several players), peers.ts (the other players' bodies and shots), rewind.ts (lag compensation).
// C1: companions.ts (survivors out with the player: following, fighting, searching).
import { emptyInputFrame } from '../../core/types.ts';
import type { System } from '../system.ts';
import { ensureArea, mapOf, walkAcross } from './area.ts';
import { updateBullets } from './ballistics.ts';
import { updateCombat } from './combat.ts';
import { companionsAfterZombies, giveOrder, resolvedOrder, updateCompanions } from './companions.ts';
import { checkInfection, isDead } from './health.ts';
import { updatePlayer } from './player.ts';
import { collectArrows, updateLoadout, weaponDef } from './loadout.ts';
import { asPlayer, others, party } from './party.ts';
import { crossedTogether, partyCross, peerCommands, syncPeers } from './peers.ts';
import { lookScale, updateWeapon } from './weapon.ts';
import { expireCorpses, updateZombies } from './zombies.ts';
import { updateBosses } from './boss.ts';
import { keepJeep } from '../world/jeep.ts';

const NO_CONTROLS = Object.freeze(emptyInputFrame());

export const tacticalSystem: System = {
  id: 'tactical',
  commands: {
    ...peerCommands,
    // C1: T / Y / U (the host only in a multiplayer game: the companions are theirs).
    companionOrder(state, cmd, ctx) {
      const reason = cmd.pid !== undefined ? 'hostOnly' : giveOrder(state, mapOf(state), cmd.order, cmd.survivor, cmd.at);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason });
      else ctx.emit({ type: 'companionOrdered', order: resolvedOrder(state, cmd.order) });
    },
  },
  // `resupply` (stock -> carried ammunition) is handled by the colony system (sim/colony/encounters.ts).
  step(state, ctx) {
    let area = ensureArea(state, ctx.grid);
    if (!area) return;
    // 1. player. Controls only arrive in the tactical mode; elsewhere the player stands still.
    const dead = isDead(state);
    updatePlayer(state.player, area.map, dead ? NO_CONTROLS : ctx.input, ctx.dt, lookScale(state.player), weaponDef(state.player.weapon.id).moveMul);
    // 07c: stepped over the edge into the next cell -> that cell's area from here on.
    const crossed = walkAcross(state, ctx.grid, ctx.emit);
    area = crossed ?? area;
    if (state.players) {
      // MP3: the party crosses together: everyone beside the one who walked over.
      if (crossed) crossedTogether(state, state.player, area.map, ctx.grid, ctx.emit);
      // MP2: the other players' bodies as their browsers report them (they walk and shoot there).
      syncPeers(state, area, ctx);
      // MP3: a guest who walked over the edge takes everyone into that cell.
      area = partyCross(state, ctx.grid, ctx.emit) ?? area;
    }
    keepJeep(state, area.map); // V1: the jeep that stands in this cell has its place
    // 2. weapons: switching (W1), then scope, sway, trigger -> new bullets (and the noise of the shot)
    const live = dead ? { ...ctx, input: NO_CONTROLS } : ctx;
    updateLoadout(state, live);
    updateWeapon(state, live, area);
    // C1: the companions walk and shoot (their rounds fly with the player's below).
    updateCompanions(state, area, ctx);
    if (!dead) collectArrows(state, ctx.emit);
    if (state.players) {
      for (const p of others(state)) if (!p.away && p.aim.deadT <= 0) asPlayer(state, p, ctx, (c) => collectArrows(state, c.emit));
    }
    // 3. bullets  4. zombies  5. knife, ears, falls, death
    updateBullets(state, area, ctx);
    updateZombies(state, area, ctx);
    updateBosses(state, area, ctx); // B1: the prefecture boss of this cell, if any
    companionsAfterZombies(state, ctx);
    updateCombat(state, area, ctx);
    if (state.players) {
      const a = area;
      for (const p of others(state)) if (!p.away) asPlayer(state, p, ctx, (c) => updateCombat(state, a, c, true));
    }
  },
  minute(state, ctx) {
    expireCorpses(state);
    if (state.players) for (const p of party(state)) asPlayer(state, p, ctx, (c) => checkInfection(state, c));
    else checkInfection(state, ctx);
  },
};

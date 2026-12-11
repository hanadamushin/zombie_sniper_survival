// Command: ui / input -> sim. `sim.dispatch(cmd)` queues; commands are applied at the start of
// the next tick (docs/04_architecture.md §6). UI and render never mutate GameState directly.
// A system implements a command by listing a handler in its `commands` map (see sim/system.ts).

import type { CellId, EntityId, ExpeditionPurpose, JobId, Mode, Speed, TechCategory } from './types.ts';
import type { FacilityId, OutpostRole } from '../data/outposts.ts';

type Vec3 = [number, number, number];

/** C1: follow / wait toggle (T), go there (Y), fire at will / hold fire toggle (U), and the explicit forms. */
export type CompanionOrder = 'follow' | 'wait' | 'toggleWait' | 'goto' | 'fire' | 'hold' | 'toggleFire';

/**
 * MP2: `pid` = the room id of the player a command comes from (set by the host's network layer for
 * a guest's command; absent = the local player). The sim runs the handler as that player.
 */
export type Command = { pid?: number } & (
  // --- handled by sim/time.ts (01) ---
  | { type: 'setSpeed'; speed: Speed }
  | { type: 'setMode'; mode: Mode }
  // --- colony (05) ---
  | { type: 'assignJob'; survivor: EntityId; job: JobId }
  | { type: 'hire'; candidate: EntityId }
  | { type: 'dismiss'; survivor: EntityId }
  | { type: 'buyFood'; amount: number; source: string }
  /** 09b: supplies for ears (ammo, metal, parts, medicine, fuel; data/colony.ts economy.supply). */
  | { type: 'buySupply'; resource: string; amount: number }
  | { type: 'sendExpedition'; members: EntityId[]; target: CellId; weapon: string; purpose?: ExpeditionPurpose }
  | { type: 'setPolicy'; autoBuyFood: boolean }
  // --- build / defense (06) ---
  | { type: 'placeBlueprint'; def: string; tx: number; ty: number; rot: 0 | 1 | 2 | 3 }
  | { type: 'cancelStructure'; id: EntityId }
  | { type: 'foundOutpost'; cell: CellId }
  // --- added by 06 ---
  | { type: 'setStructurePriority'; id: EntityId; priority: 0 | 1 | 2 }
  | { type: 'upgradeOutpost'; id: EntityId }
  /**
   * Post a survivor to an outpost (null: call them back to the base). G1: from the base or another
   * outpost, along the road (`findRoute`), which takes its time; allowed from anywhere.
   */
  | { type: 'assignGarrison'; survivor: EntityId; outpost: EntityId | null }
  // --- outposts that run themselves (G1): only a player standing in the outpost's cell may give these ---
  /** The split of the residents by role (percent, any total; normalised to 100). */
  | { type: 'outpostRoles'; id: EntityId; roles: Record<OutpostRole, number> }
  /** Facilities to build first, in this order (empty: the residents choose). */
  | { type: 'outpostPriority'; id: EntityId; order: FacilityId[] }
  /** Hire a candidate found near the outpost: they live there. */
  | { type: 'outpostHire'; id: EntityId; candidate: EntityId }
  // --- research (07) ---
  | { type: 'startResearch'; id: string }
  | { type: 'setAllocation'; allocation: Record<TechCategory, number> }
  /** The ending screen has been read; the game goes on. */
  | { type: 'dismissEnding' }
  // --- world / tactical (02/03/04) ---
  /** `fast` (06): fast travel — both ends must be the base or an outpost. `jeep` (V1): by jeep (it must stand in the party's cell; burns fuel). */
  | { type: 'travel'; to: CellId; fast?: boolean; jeep?: boolean }
  | { type: 'resupply' }
  // --- weapons (W1) ---
  /** Put the weapon of a loadout slot on the rack at home. */
  | { type: 'rackStore'; slot: number }
  /** Take the rack's index-th weapon into a free slot of its kind (or swap with the one in `slot`). */
  | { type: 'rackTake'; index: number; slot?: number }
  /** Make something in the workshop at home (data/weapons.ts CRAFT). */
  | { type: 'craft'; item: string }
  // --- companions (C1) ---
  /** Take a survivor along (on) or send them back to their job (off). At the base; MP: the host only. */
  | { type: 'companion'; survivor: EntityId; on: boolean }
  /** An order to the companions (all of them, or one): see CompanionOrder. `at`: goto point (default: where the player looks). */
  | { type: 'companionOrder'; order: CompanionOrder; survivor?: EntityId; at?: Vec3 }
  /** Arm a companion (at the base): an issued weapon (data/companions.ts) or a gun from the rack (index). */
  | { type: 'companionWeapon'; survivor: EntityId; issued?: string; rack?: number }
  // --- presentation (08) ---
  /** The player has seen a tutorial hint / notice: sets `state.flags['seen.<key>']` so that it is not shown again. */
  | { type: 'markSeen'; key: string }
  // --- multiplayer (MP2; given by the host's network layer, never by the UI) ---
  /** The host's own seat: makes the game a multiplayer one (`state.players`). */
  | { type: 'mpSetup'; self: number; name: string; mark?: string }
  /**
   * A guest joined / dropped / came back (`gone`: left the room for good). MP4: `mark` — the player's
   * mark (a continued game gives a returning player their body back); `late` — joined a game under way.
   */
  | { type: 'mpPeer'; peer: number; name: string; online: boolean; gone?: boolean; mark?: string; late?: boolean }
  /** A guest fired (pid): the rounds as they left its barrel, and the steps it saw the world behind the host. */
  | { type: 'peerShot'; weapon: string; origin: Vec3; dirs: Vec3[]; rewind: number }
  /** A guest's body fell and landed hard (pid; worked out on the guest, which walks it). */
  | { type: 'peerFall'; amount: number }
  // --- multiplayer (MP3) ---
  /** Agree to (yes) or refuse (no) the open proposal `id` to move the party; the proposer's no withdraws it. */
  | { type: 'mpVote'; id: number; yes: boolean }
  // --- N1 ---
  /** Give a survivor a name (the partner: from the talk at the start, or later from the list of people). */
  | { type: 'renameSurvivor'; survivor: EntityId; name: string }
  // --- N2 ---
  /** Choose how the partner looks (one of data/partner.ts PARTNER.looks; the host's in multiplayer). */
  | { type: 'setPartnerLook'; survivor: EntityId; look: number }
);

export type CommandType = Command['type'];
export type CommandOf<K extends CommandType> = Extract<Command, { type: K }>;

/** FIFO queue. Lives outside GameState: pending commands are not saved. */
export class CommandQueue {
  private queue: Command[] = [];

  push(cmd: Command): void {
    this.queue.push(cmd);
  }

  get length(): number {
    return this.queue.length;
  }

  /** Remove and return everything queued so far. */
  drain(): Command[] {
    if (this.queue.length === 0) return [];
    const out = this.queue;
    this.queue = [];
    return out;
  }
}

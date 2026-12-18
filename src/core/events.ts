// GameEvent: sim -> render / ui / audio, and sim -> sim (other systems, one tick later).
// Events are buffered during a tick and delivered to subscribers when the tick ends
// (docs/04_architecture.md §6). Payloads may gain fields; add new event types at the bottom.

import type { CellId, EntityId, ExpeditionPurpose, Mode, Speed, ZombieKind } from './types.ts';

type Vec3 = [number, number, number];
export type HitPart = 'head' | 'torso' | 'legs';
export type HitSurface = 'terrain' | 'tree' | 'building' | 'stair' | 'rock' | 'prop' | 'scenery';

/**
 * MP2: `pid` names another player an event is about (absent: the local player — always so in
 * single-player). Events in PERSONAL_EVENTS with a `pid` reach only `tap` listeners (src/net).
 */
export type GameEvent = { pid?: number } & (
  // --- time (01) ---
  | { type: 'hourStarted'; day: number; hour: number }
  | { type: 'dayStarted'; day: number }
  | { type: 'speedChanged'; speed: Speed }
  | { type: 'modeChanged'; mode: Mode; prev: Mode }
  | { type: 'commandRejected'; command: string; reason: string }
  // --- tactical (03/04) ---
  | { type: 'shotFired'; pos: Vec3; dir: Vec3; weapon: string; scoped?: boolean }
  /** 04 added: surface (what was hit when no zombie), dir (flight direction), range (m flown), killed. */
  | { type: 'bulletHit'; zombie: EntityId | null; part: HitPart | null; pos: Vec3; surface?: HitSurface; dir?: Vec3; range?: number; killed?: boolean }
  /** `by`: the player, a defender's id, or a structure's id (barbed wire, moat). */
  | { type: 'zombieKilled'; id: EntityId; kind: ZombieKind; by: EntityId | 'player'; headshot: boolean; pos: Vec3; knife?: boolean }
  | { type: 'earsCollected'; amount: number }
  /** P2: a tree of the home area was felled (index into TacticalMap.trees); `wood` went to the stores (`kept` of it fitted). */
  | { type: 'treeFelled'; tree: number; pos: Vec3; wood: number; kept: number }
  | { type: 'playerHurt'; amount: number; hp: number; cause?: 'bite' | 'fall' | 'infection' | 'boss' }
  | { type: 'playerDied'; cause?: 'bite' | 'fall' | 'infection' | 'boss' }
  // --- tactical, added by 04 ---
  | { type: 'dryFire' }
  | { type: 'reloadStarted'; seconds: number }
  | { type: 'reloadDone'; mag: number }
  | { type: 'knifeSwing'; hit: EntityId | null; killed: boolean }
  | { type: 'playerInfected'; untilDay: number; untilMinute: number }
  /** Provisional: the player is back on their feet after dying (05 replaces the rules). */
  | { type: 'playerRevived' }
  | { type: 'zombieAlerted'; id: EntityId; chase: boolean }
  // --- build / defense (06) ---
  | { type: 'structureDamaged'; id: EntityId; hp: number }
  | { type: 'structureDestroyed'; id: EntityId; def: string }
  | { type: 'structureBuilt'; id: EntityId; def: string }
  | { type: 'moatBridged'; id: EntityId }
  | { type: 'hordeWarning'; arrivesDay: number; arrivesMinute: number; size: number; dir: number }
  | { type: 'hordeArrived'; size: number; dir: number }
  // --- build / defense, added by 06 ---
  | { type: 'blueprintPlaced'; id: EntityId; def: string }
  | { type: 'structureRemoved'; id: EntityId; def: string }
  | { type: 'raidStarted'; kind: 'night' | 'horde'; size: number; dir: number; away: boolean }
  | { type: 'raidEnded'; kind: 'night' | 'horde'; killed: number; repelled: boolean; away: boolean }
  | { type: 'defenderFired'; id: EntityId; pos: Vec3; target: Vec3; hit: boolean }
  | { type: 'survivorHurt'; id: EntityId; hp: number }
  | { type: 'outpostUpgraded'; id: EntityId; tier: number }
  | { type: 'outpostSupplied'; id: EntityId; ammo: number }
  // --- colony (05) ---
  | { type: 'survivorHired'; id: EntityId }
  | { type: 'survivorDied'; id: EntityId; cause: string }
  | { type: 'survivorLeft'; id: EntityId; reason: string }
  | { type: 'expeditionReturned'; id: EntityId; survivors: EntityId[]; lost: EntityId[]; purpose?: ExpeditionPurpose; kills?: number }
  | { type: 'wagesPaid'; total: number; unpaid: number }
  // --- colony, added by 05 ---
  | { type: 'candidateFound'; id: EntityId; cell: CellId; by: 'player' | 'expedition' | 'radio' }
  | { type: 'spotSearched'; spot: number; items: string }
  | { type: 'expeditionSent'; id: EntityId; target: CellId; members: EntityId[]; purpose?: ExpeditionPurpose }
  | { type: 'earsDeposited'; amount: number }
  | { type: 'resupplied'; ammo: number }
  | { type: 'foodBought'; amount: number; cost: number; source: string }
  /** MP2: `params` of the entry (a guest gets the event before the colony's log reaches it). */
  /** MP3: `who` — the player whose command did it (multiplayer). */
  | { type: 'colonyLog'; kind: string; text: string; params?: Record<string, string | number>; who?: string }
  // --- research / progression (07) ---
  | { type: 'techCompleted'; id: string }
  | { type: 'eraAdvanced'; era: 0 | 1 | 2 | 3 }
  | { type: 'victory'; tech?: string }
  | { type: 'defeat'; reason: string }
  // --- world (02/06) ---
  | { type: 'outpostFounded'; id: EntityId; cell: CellId }
  /** G1: `ruin` — it fell but some facilities still stand (it stays, empty, to be manned again). */
  | { type: 'outpostLost'; id: EntityId; cell: CellId; ruin?: boolean }
  // --- outposts that run themselves (G1) ---
  | { type: 'outpostBuilt'; id: EntityId; facility: string }
  /** Someone set off for (or came to) an outpost or the base (`to` null). */
  | { type: 'residentMoving'; id: EntityId; to: EntityId | null; minutes: number }
  | { type: 'residentArrived'; id: EntityId; to: EntityId | null }
  /** Residents walked off for want of food (to the base / another outpost / away for good). */
  | { type: 'outpostWithdrew'; id: EntityId; n: number }
  // --- world: travel and infection (02) ---
  | { type: 'travelStarted'; from: CellId; to: CellId; minutes: number }
  /** `walked` (07c): crossed the edge of the operation area on foot rather than on the road. */
  | { type: 'cellEntered'; cell: CellId; from: CellId; walked?: boolean }
  | { type: 'travelArrived'; cell: CellId }
  /** Placeholder: rolled when entering a cell on the road; no effect yet (later sessions). */
  | { type: 'travelEncounter'; cell: CellId; danger: number }
  | { type: 'infectionStepped'; day: number; homeInflow: number }
  // --- weapons (W1) ---
  /** A switch has started (`to` comes up after `seconds`) / the weapon is in the hands. */
  | { type: 'weaponSwitch'; from: string; to: string; seconds: number }
  | { type: 'weaponReady'; weapon: string }
  /** A search turned up a weapon: it went into a slot (`slot`) or was left on the ground (`slot` null: no room). */
  | { type: 'weaponFound'; weapon: string; slot: number | null }
  /** Picked up from the ground or the rack; `dropped` is what was put down in its place. */
  | { type: 'weaponTaken'; weapon: string; slot: number; dropped: string | null }
  /** A shot was heard: `heard` zombies turned towards it (0 for a silent weapon). */
  | { type: 'gunshotHeard'; pos: Vec3; radius: number; heard: number }
  | { type: 'arrowsPicked'; n: number }
  | { type: 'crafted'; item: string; n: number }
  // --- multiplayer (MP2) ---
  /** Another player fired (heard and seen by the others; its own `shotFired` stays with the shooter). */
  | { type: 'peerShot'; pos: Vec3; dir: Vec3; weapon: string }
  /** A team-mate fell / is back (pid: who); `name` for the notices. */
  | { type: 'mateDown'; name: string }
  | { type: 'mateBack'; name: string }
  /** MP4: a player joined a game under way (`back`: took back their body from the saved game). */
  | { type: 'mateJoined'; name: string; back: boolean }
  /** The player took what a fallen player (`owner`, their name) carried. */
  | { type: 'remainsLooted'; owner: string; items: string }
  // --- companions (C1) ---
  /** A companion fired (seen and heard like a team-mate's shot; their rounds fly as the player's do). */
  | { type: 'companionShot'; survivor: EntityId; pos: Vec3; dir: Vec3; weapon: string }
  /** A companion was bitten (`infected`: the bite took). */
  | { type: 'companionHurt'; survivor: EntityId; hp: number; infected: boolean }
  /** A companion joined / was sent home. */
  | { type: 'companionChanged'; survivor: EntityId; on: boolean }
  /** An order was given to the companions (the toggles resolved: what they do now). */
  | { type: 'companionOrdered'; order: 'follow' | 'wait' | 'goto' | 'fire' | 'hold' }
  // --- the jeep and the rescued (V1) ---
  /** E at the jeep: the strategic map opens for whoever pressed it. */
  | { type: 'jeepUsed' }
  /** Someone found far from the base came under the player's protection. */
  | { type: 'rescued'; id: EntityId; cell: CellId }
  /** Rescued people were left to wait in `cell` (no seat in the jeep / the player fell). */
  | { type: 'rescuedLeft'; cell: CellId; n: number; why: 'seats' | 'fell' }
  /** The party walked into the base / an outpost with rescued people: they have to be driven there. */
  | { type: 'rescuedWalked'; n: number }
  /** Someone left waiting joined the party again. */
  | { type: 'rescuedJoined'; id: EntityId }
  /** A rescued person died, or went back into hiding after waiting too long. */
  | { type: 'rescuedLost'; id: EntityId; reason: 'died' | 'left' }
  // --- multiplayer (MP3) ---
  /** A player proposed to move the party (`by`: room id): everyone is asked. */
  | { type: 'proposalMade'; id: number; kind: 'travel' | 'boat'; by: number; to: CellId }
  /** The proposal is over: everyone agreed (the party sets out), someone refused, the proposer withdrew it, or it no longer applies. */
  | { type: 'proposalEnded'; id: number; outcome: 'agreed' | 'refused' | 'withdrawn' | 'void'; by: number | null }
  // --- beds and the partner (N1) ---
  /** Everyone is asleep: the night runs fast until `until` (absolute game minute). */
  | { type: 'sleepStarted'; until: number; at: 'home' | EntityId }
  /** Awake again: in the morning, or woken by an attack (`raid` / `horde` at the base, `outpost` at an outpost) or by leaving. */
  | { type: 'sleepEnded'; reason: 'morning' | 'raid' | 'horde' | 'outpost' | 'moved' | 'boss'; day: number; minute: number; hours: number }
  /** MP: a player lay down (`on`) or got up again; `n` of `of` present are in bed. */
  | { type: 'sleepVote'; by: number; on: boolean; n: number; of: number }
  /** The player spoke to the partner (E): the UI asks for her name (`naming`) or shows what she says. */
  | { type: 'partnerTalk'; id: EntityId; naming: boolean }
  // --- B1: prefecture bosses (sim/tactical/boss.ts, sim/world/conquest.ts) ---
  /** A boss woke (a player came into its territory, or shot it). */
  | { type: 'bossWoke'; boss: string }
  /** A body of a boss was hit: `part` (its data id), on a weak point, the damage and the health left. */
  | { type: 'bossHit'; boss: string; body: number; part: string; weak: boolean; damage: number; hp: number; pos: Vec3; dir: Vec3 }
  /** A body starts an attack (its id in the data: the sound and the warning of the blow). */
  | { type: 'bossAttack'; boss: string; body: number; attack: string; kind: string }
  /** Something of a boss's struck the ground here (a slam, a fireball bursting). */
  | { type: 'bossImpact'; pos: Vec3; radius: number }
  /** A body entered its second phase, or rages because its pair fell. */
  | { type: 'bossPhase'; boss: string; body: number; phase: number; enraged: boolean }
  /** Nobody stayed to fight: the boss healed and went back to sleep. */
  | { type: 'bossReset'; boss: string }
  /** One body of a boss fell (a pair: the first of the two). */
  | { type: 'bossBodyDown'; boss: string; body: number }
  /** The boss is beaten: the revival base goes up in its cell, the prefecture starts to clear. */
  | { type: 'bossDefeated'; boss: string; pref: number; cell: CellId; ears: number }
  /** Every cell of the prefecture is clear (its boss fell CONQUEST.days before). */
  | { type: 'prefConquered'; pref: number; n: number }
);

/**
 * MP2: events about one player's own body and gear. Carrying another player's `pid`, these go
 * only to `tap` listeners (the host's network layer routes them to that player).
 */
export const PERSONAL_EVENTS: ReadonlySet<GameEvent['type']> = new Set<GameEvent['type']>([
  'shotFired', 'earsCollected', 'playerHurt', 'playerDied', 'dryFire', 'reloadStarted', 'reloadDone', 'knifeSwing',
  'playerInfected', 'playerRevived', 'weaponSwitch', 'weaponReady', 'weaponFound', 'weaponTaken', 'arrowsPicked',
  'spotSearched', 'resupplied', 'earsDeposited', 'crafted', 'commandRejected', 'remainsLooted', 'jeepUsed',
]);

export type GameEventType = GameEvent['type'];
export type EventOf<K extends GameEventType> = Extract<GameEvent, { type: K }>;

type Listener<K extends GameEventType> = (event: EventOf<K>) => void;
type AnyListener = (event: GameEvent) => void;

/** Buffered, typed event bus. `emit` only queues; `flush` delivers in emission order. */
export class EventBus {
  private buffer: GameEvent[] = [];
  private listeners = new Map<GameEventType, Set<AnyListener>>();
  private anyListeners = new Set<AnyListener>();
  private tapListeners = new Set<AnyListener>();

  emit(event: GameEvent): void {
    this.buffer.push(event);
  }

  /** Subscribe to one event type. Returns an unsubscribe function. */
  on<K extends GameEventType>(type: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(listener as AnyListener);
    return () => set.delete(listener as AnyListener);
  }

  /** Subscribe to every event. Returns an unsubscribe function. */
  onAny(listener: AnyListener): () => void {
    this.anyListeners.add(listener);
    return () => this.anyListeners.delete(listener);
  }

  /** MP2: every event, another player's personal ones included (the host's network layer). */
  tap(listener: AnyListener): () => void {
    this.tapListeners.add(listener);
    return () => this.tapListeners.delete(listener);
  }

  /** Deliver all buffered events and return them. Events emitted by listeners go to the next flush. */
  flush(): GameEvent[] {
    if (this.buffer.length === 0) return [];
    const batch = this.buffer;
    this.buffer = [];
    for (const event of batch) {
      for (const l of this.tapListeners) this.deliver(l, event);
      if (event.pid !== undefined && PERSONAL_EVENTS.has(event.type)) continue;
      const set = this.listeners.get(event.type);
      if (set) for (const l of set) this.deliver(l, event);
      for (const l of this.anyListeners) this.deliver(l, event);
    }
    return batch;
  }

  private deliver(listener: AnyListener, event: GameEvent): void {
    try {
      listener(event);
    } catch (err) {
      // A broken subscriber (render/ui/audio) must not corrupt the simulation step.
      console.error(`[events] listener for "${event.type}" threw`, err);
    }
  }
}

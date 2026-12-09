// Wire protocol of the multiplayer rooms (MP1). Shared by the browser (src/net) and the room
// server (server/). No DOM, no Three.js: plain types and constants only.
//
// Two kinds of WebSocket messages:
//   - text  = JSON control messages between a client and the room (lobby, roster, notices)
//   - binary = game data relayed between the host and the guests. Byte 0 is the route:
//       host  -> room: byte 0 = target peer id (0 = every guest); the room forwards it as is
//       guest -> room: byte 0 is overwritten by the room with the sender's id and sent to the host
//     Byte 1 is the kind (BIN below); the rest is the kind's payload (src/net/snapshot.ts, sync.ts).

import type { BossBody, BossShot } from '../core/types.ts';
/** Everyone in a room (host included). */
export const MAX_MEMBERS = 4;
/** Room codes: six digits, the first never 0. */
export const CODE_LENGTH = 6;
/** Seconds the room waits for a host whose connection dropped before it closes. */
export const HOST_GRACE_SECONDS = 20;
/** Seconds an unused, claimed room stays open waiting for its host. */
export const CLAIM_SECONDS = 120;
/** Longest player name (characters). */
export const NAME_MAX = 16;
/** Route byte: to every guest. */
export const ROUTE_ALL = 0;
/** Close code a client sends when it leaves on purpose (no reconnect, no grace). */
export const CLOSE_LEAVE = 4000;
/** Close codes the room uses when it turns a client away or ends. */
export const CLOSE_REJECTED = 4001;
export const CLOSE_ROOM_ENDED = 4002;
export const CLOSE_REPLACED = 4003;

export const BIN = {
  /** host -> guests: the moving part of the world (snapshot.ts), 10..20 Hz. */
  snap: 1,
  /** host -> guest: a gzip'd JSON chunk of the slow state (sync.ts). */
  state: 2,
  /** guest -> host: pose and controls (snapshot.ts encodeInput). */
  input: 3,
  /** guest -> host: one command as JSON. */
  command: 4,
  /** guest -> host -> guest: round-trip time probe (f64 sender clock). */
  ping: 5,
  pong: 6,
  /** guest -> host: a shot as it left the guest's barrel (JSON ShotMsg; MP2). */
  shot: 7,
  /** guest -> host: the guest's weapons and rounds, when they changed (JSON GearMsg; MP2). */
  gear: 8,
  /** host -> one guest: what the host's sim keeps about that guest's body (JSON SelfMsg; MP2). */
  self: 9,
  /** either way: a pin (JSON PinMsg; the host passes a guest's on to everyone; MP2). */
  pin: 10,
  /** host -> guests: the prefecture boss of the area, when it moved or changed (JSON BossMsg; B1). */
  boss: 11,
} as const;

export interface MemberInfo {
  id: number;
  name: string;
  host: boolean;
  ready: boolean;
  online: boolean;
}

/** Why the room turned a client away or ended. */
export type RoomEndReason = 'not-found' | 'full' | 'host-left' | 'host-lost' | 'bad-request' | 'host-saved';

/** room -> client */
export type ServerMsg =
  | { t: 'welcome'; id: number; token: string; code: string; host: boolean; started: boolean; rejoin: boolean }
  | { t: 'roster'; members: MemberInfo[]; started: boolean }
  /** to the host: a guest (re)connected and needs the world. */
  | { t: 'joined'; id: number; name: string; rejoin: boolean; mark?: string }
  | { t: 'left'; id: number; name: string; gone: boolean }
  | { t: 'started' }
  | { t: 'hostLost'; grace: number }
  | { t: 'hostBack' }
  | { t: 'closed'; reason: RoomEndReason }
  | { t: 'pong'; c: number };

/** client -> room */
export type ClientMsg =
  | { t: 'ready'; ready: boolean }
  | { t: 'start' }
  /** MP4: `saved` — the host saved the game before leaving (the others are told so). */
  | { t: 'leave'; saved?: boolean }
  | { t: 'ping'; c: number };

// ---------------------------------------------------------------------------------------------
// MP2: JSON payloads of the binary kinds shot / gear / self / pin (byte 0 route, byte 1 kind, then text)
// ---------------------------------------------------------------------------------------------

type V3 = [number, number, number];

/** guest -> host: a shot as it left the guest's barrel. `vt`: the host time the guest's picture showed. */
export interface ShotMsg {
  w: string;
  o: V3;
  /** Directions of the bullets (one, or a shotgun's pellets). */
  d: V3[];
  vt: number;
  /** The body's warp when it fired (a shot from before a forced move or a death is dropped). */
  warp: number;
}

/**
 * guest -> host: the guest's weapons. `spent` / `arrows` count every round / arrow the guest has
 * loaded since it joined (the host takes the difference); `rev` the version of the weapons it has.
 */
export interface GearMsg {
  weapon: { id: string; mag: number; zeroIdx: number; zoom: number; boltT: number; reloadT: number };
  loadout: { slots: ({ id: string; mag: number; zeroIdx: number; zoom: number } | null)[]; active: number; switchT: number; next: number | null; arrows: number };
  spent: number;
  arrows: number;
  rev: number;
}

/** host -> one guest: what the host's sim keeps about that guest's body, and the guest's own events. */
export interface SelfMsg {
  hp: number;
  inv: Record<string, number | undefined>;
  /** Arrows in the quiver, carried rounds (`inv.ammo`): after the spending counted up to ack / ackArrows. */
  arrows: number;
  ack: number;
  ackArrows: number;
  stats: { kills: number; headshots: number; shots: number; earsCollected: number };
  deadT: number;
  hurtT: number;
  knifeT: number;
  interactT: number;
  interactId: number | null;
  infectedUntil: { day: number; minute: number } | null;
  cell: number;
  reviveAt?: number;
  /** The body's warp; `pos` / `yaw` when the host moved it by force since the guest's last report. */
  warp: number;
  pos?: V3;
  yaw?: number;
  /** Version of the weapons; `weapon` / `loadout` once the host's sim has changed them (rev > 0). */
  rev: number;
  weapon?: GearMsg['weapon'];
  loadout?: GearMsg['loadout'];
  /** GameEvents of this guest (src/core/events.ts PERSONAL_EVENTS) since the last message. */
  ev: unknown[];
}

/** Kinds of pins (no chat in the game: a pin is how a player points at something). */
export type PinKind = 'here' | 'enemy' | 'rally' | 'supply';

/** B1: the boss of the host's area (its bodies and what they spat), at the snapshot rate while it moves. */
export interface BossMsg {
  cell: number;
  seed: number;
  bosses: BossBody[];
  shots: BossShot[];
}

/** A pin: on the ground of an area (`pos`) or on a cell of the strategic map (`pos` null). One per player; `clear` removes it. */
export interface PinMsg {
  kind: PinKind | 'clear';
  cell: number;
  pos: V3 | null;
  /** Room id and name of the player (the host fills them in). */
  from: number;
  name: string;
  /** performance.now() of the sender when it was set (the pin fades after NET.pinSeconds). */
  t: number;
}

/** True for a well-formed room code. */
export function validCode(code: string): boolean {
  return /^[1-9][0-9]{5}$/.test(code);
}

/** MP4: a player's mark as the room keeps it (letters, digits and dashes; at most 40). Empty: none. */
export function cleanMark(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[^0-9A-Za-z-]/g, '').slice(0, 40);
}

/** Trim and shorten a player name; an empty one becomes `fallback`. */
export function cleanName(raw: string | null | undefined, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  const s = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NAME_MAX);
  return s || fallback;
}

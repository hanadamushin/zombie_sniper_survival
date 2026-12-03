// Wire protocol of the multiplayer rooms (MP1). Shared by the browser (src/net) and the room
// server (server/). No DOM, no Three.js: plain types and constants only.
//
// Two kinds of WebSocket messages:
//   - text  = JSON control messages between a client and the room (lobby, roster, notices)
//   - binary = game data relayed between the host and the guests. Byte 0 is the route:
//       host  -> room: byte 0 = target peer id (0 = every guest); the room forwards it as is
//       guest -> room: byte 0 is overwritten by the room with the sender's id and sent to the host
//     Byte 1 is the kind (BIN below); the rest is the kind's payload (src/net/snapshot.ts, sync.ts).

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
} as const;

export interface MemberInfo {
  id: number;
  name: string;
  host: boolean;
  ready: boolean;
  online: boolean;
}

/** Why the room turned a client away or ended. */
export type RoomEndReason = 'not-found' | 'full' | 'host-left' | 'host-lost' | 'bad-request';

/** room -> client */
export type ServerMsg =
  | { t: 'welcome'; id: number; token: string; code: string; host: boolean; started: boolean; rejoin: boolean }
  | { t: 'roster'; members: MemberInfo[]; started: boolean }
  /** to the host: a guest (re)connected and needs the world. */
  | { t: 'joined'; id: number; name: string; rejoin: boolean }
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
  | { t: 'leave' }
  | { t: 'ping'; c: number };

/** True for a well-formed room code. */
export function validCode(code: string): boolean {
  return /^[1-9][0-9]{5}$/.test(code);
}

/** Trim and shorten a player name; an empty one becomes `fallback`. */
export function cleanName(raw: string | null | undefined, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  const s = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NAME_MAX);
  return s || fallback;
}

// The slow part of the state (MP1): sent as gzip'd JSON, cut into binary frames (BIN.state).
//   key  — everything a guest needs to show the host's world (on joining, on a new area)
//   meta — the colony, the base, research, the strategic map's small fields (every few seconds)
// Moving things (zombies, corpses, bullets, survivors' positions) are in the snapshots instead.

import type { GameState } from '../core/types.ts';
import { NET } from '../data/net.ts';
import { BIN } from './protocol.ts';
import { Reader, Writer } from './snapshot.ts';

export interface StatePayload {
  kind: 'key' | 'meta';
  /** The host's state without its moving parts; `world.cells` only when `cells` is true. */
  state: Partial<GameState>;
  cells: boolean;
  /** MP4: when each fallen player comes back (room id -> absolute game minute; the guests' party list). */
  revive?: Record<string, number>;
}

/** The host's state as a key (complete) or meta (no cell arrays unless asked, no player) payload. */
export function statePayload(state: GameState, kind: 'key' | 'meta', cells: boolean): StatePayload {
  const t = state.tactical;
  // B1: the boss goes in its own messages (BIN.boss), which a late slow state must not overwrite.
  const tactical = t ? { ...t, zombies: [], corpses: [], bullets: [], bosses: undefined, bossShots: undefined } : null;
  const withCells = kind === 'key' || cells;
  const world = withCells ? state.world : { ...state.world, cells: undefined as unknown as GameState['world']['cells'] };
  const out: Partial<GameState> = { ...state, tactical, world };
  if (kind === 'meta') {
    delete out.player;
    delete out.players; // MP2: each guest's body comes in its own SelfMsg
  }
  const revive: Record<string, number> = {};
  for (const p of [state.player, ...Object.values(state.players ?? {})]) if (p.reviveAt !== undefined && p.id !== undefined) revive[String(p.id)] = p.reviveAt;
  return { kind, state: out, cells: withCells, revive };
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const body = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

let nextMessage = 1;

/** Compress a payload into BIN.state frames for `route` (a guest id, or 0 for all). */
export async function encodeState(payload: StatePayload, route: number): Promise<{ frames: Uint8Array[]; raw: number }> {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  return encodeStateBytes(json, route);
}

/** Same as encodeState for an already serialised payload (the host serialises synchronously, compresses later). */
export async function encodeStateBytes(json: Uint8Array, route: number): Promise<{ frames: Uint8Array[]; raw: number }> {
  const zipped = await pipe(json, new CompressionStream('gzip'));
  const id = nextMessage++ & 0xffff;
  const size = NET.chunkBytes;
  const count = Math.max(1, Math.ceil(zipped.length / size));
  const frames: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const part = zipped.subarray(i * size, (i + 1) * size);
    const w = new Writer();
    w.u8(route);
    w.u8(BIN.state);
    w.u16(id);
    w.u16(i);
    w.u16(count);
    w.bytes(part);
    frames.push(w.done());
  }
  return { frames, raw: json.length };
}

/** Puts BIN.state frames back together. */
export class StateAssembler {
  private parts = new Map<number, { count: number; got: (Uint8Array | null)[]; n: number }>();

  /** Feed one frame; resolves with the payload when the last frame of a message has arrived. */
  add(bytes: Uint8Array): Uint8Array | null {
    const r = new Reader(bytes);
    r.u8();
    r.u8();
    const id = r.u16();
    const index = r.u16();
    const count = r.u16();
    let m = this.parts.get(id);
    if (!m) this.parts.set(id, (m = { count, got: new Array<Uint8Array | null>(count).fill(null), n: 0 }));
    if (!m.got[index]) {
      m.got[index] = bytes.slice(r.n);
      m.n++;
    }
    if (m.n < m.count) return null;
    this.parts.delete(id);
    const total = m.got.reduce((s, p) => s + p!.length, 0);
    const out = new Uint8Array(total);
    let at = 0;
    for (const p of m.got) {
      out.set(p!, at);
      at += p!.length;
    }
    return out;
  }
}

export async function decodeState(zipped: Uint8Array): Promise<StatePayload> {
  const json = await pipe(zipped, new DecompressionStream('gzip'));
  return JSON.parse(new TextDecoder().decode(json)) as StatePayload;
}

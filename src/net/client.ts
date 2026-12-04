// One WebSocket into a room (MP1): JSON control messages, binary game data, byte counters, and
// reconnecting after a dropped connection with the seat token from the welcome.

import { NET } from '../data/net.ts';
import { CLOSE_LEAVE, CLOSE_REJECTED, CLOSE_REPLACED, CLOSE_ROOM_ENDED, type ClientMsg, type RoomEndReason, type ServerMsg } from './protocol.ts';

export type LinkState = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface RoomClientOptions {
  /** Origin of the room server (http or https). */
  base: string;
  code: string;
  name: string;
  /** Host token (from createRoom) or a seat token from an earlier welcome; null for a first join. */
  token: string | null;
  /** MP4: the player's mark (who they were in a saved game). */
  mark?: string;
  /** Test hook: extra one-way delay (ms) on everything sent and received (?netDelay=). */
  delayMs?: number;
  onJson(msg: ServerMsg): void;
  onBinary(bytes: Uint8Array): void;
  /** Link changes. `reason` when it closed for good. */
  onLink(link: LinkState, reason?: RoomEndReason | 'network'): void;
}

/** Bytes per second in each direction, over NET.rateWindow seconds. */
export class RateMeter {
  private samples: { t: number; up: number; down: number }[] = [];
  up = 0;
  down = 0;
  totalUp = 0;
  totalDown = 0;
  /** MP4: messages sent / received (the room's server bills incoming messages: README). */
  msgsUp = 0;
  msgsDown = 0;
  add(up: number, down: number): void {
    this.totalUp += up;
    this.totalDown += down;
    if (up > 0) this.msgsUp++;
    if (down > 0) this.msgsDown++;
    const now = performance.now();
    this.samples.push({ t: now, up, down });
  }
  rate(): { up: number; down: number } {
    const now = performance.now();
    const from = now - NET.rateWindow * 1000;
    while (this.samples.length && this.samples[0]!.t < from) this.samples.shift();
    let up = 0;
    let down = 0;
    for (const s of this.samples) {
      up += s.up;
      down += s.down;
    }
    return { up: up / NET.rateWindow, down: down / NET.rateWindow };
  }
}

/** Claim a new room. */
export async function createRoom(base: string): Promise<{ code: string; hostToken: string }> {
  const res = await fetch(`${base}/api/rooms`, { method: 'POST' });
  if (!res.ok) throw new Error(`room server: ${res.status}`);
  return (await res.json()) as { code: string; hostToken: string };
}

export class RoomClient {
  private ws: WebSocket | null = null;
  private token: string | null;
  private tries = 0;
  private ended = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  link: LinkState = 'connecting';
  readonly meter = new RateMeter();

  private readonly o: RoomClientOptions;

  constructor(o: RoomClientOptions) {
    this.o = o;
    this.token = o.token;
    this.open();
  }

  /** The seat token (kept by the welcome), for rejoining after a reload. */
  get seat(): string | null {
    return this.token;
  }

  private url(): string {
    const u = new URL(`/api/rooms/${this.o.code}/ws`, this.o.base);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.searchParams.set('name', this.o.name);
    if (this.token) u.searchParams.set('token', this.token);
    if (this.o.mark) u.searchParams.set('mark', this.o.mark);
    return u.toString();
  }

  private open(): void {
    const ws = new WebSocket(this.url());
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
    };
    ws.onmessage = (e) => {
      const data = e.data as string | ArrayBuffer;
      const size = typeof data === 'string' ? data.length : data.byteLength;
      const deliver = (): void => {
        if (this.ended && typeof data !== 'string') return;
        this.meter.add(0, size);
        if (typeof data === 'string') {
          let msg: ServerMsg;
          try {
            msg = JSON.parse(data) as ServerMsg;
          } catch {
            return;
          }
          if (msg.t === 'welcome') {
            this.token = msg.token;
            this.setLink('open');
          }
          if (msg.t === 'closed') this.finish(msg.reason);
          this.o.onJson(msg);
        } else this.o.onBinary(new Uint8Array(data));
      };
      if (this.o.delayMs) setTimeout(deliver, this.o.delayMs);
      else deliver();
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.ended) return;
      if (e.code === CLOSE_LEAVE || e.code === CLOSE_REJECTED || e.code === CLOSE_ROOM_ENDED || e.code === CLOSE_REPLACED) {
        this.finish(e.code === CLOSE_REPLACED ? 'network' : 'not-found');
        return;
      }
      this.retry();
    };
  }

  private retry(): void {
    const delays = NET.reconnectDelaysMs;
    if (this.tries >= delays.length) {
      this.finish('network');
      return;
    }
    this.setLink('reconnecting');
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.ended) this.open();
    }, delays[this.tries++]);
  }

  private setLink(link: LinkState): void {
    if (this.link === link) return;
    this.link = link;
    this.o.onLink(link);
  }

  private finish(reason: RoomEndReason | 'network'): void {
    if (this.ended) return;
    this.ended = true;
    this.link = 'closed';
    if (this.timer) clearTimeout(this.timer);
    this.o.onLink('closed', reason);
  }

  send(msg: ClientMsg): void {
    this.raw(JSON.stringify(msg));
  }

  sendBinary(bytes: Uint8Array): void {
    this.raw(bytes);
  }

  private raw(data: string | Uint8Array): void {
    const go = (): void => {
      const ws = this.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(data as string | ArrayBufferView<ArrayBuffer>);
      this.meter.add(typeof data === 'string' ? data.length : data.byteLength, 0);
    };
    if (this.o.delayMs) setTimeout(go, this.o.delayMs);
    else go();
  }

  /** Test hook: drop the connection as a network failure would (the client reconnects). */
  drop(): void {
    this.ws?.close(4999, 'dropped');
  }

  /** Leave on purpose (no reconnect). MP4: `saved` — the host saved the game first (the others are told). */
  leave(saved = false): void {
    if (this.ended) return;
    const ws = this.ws;
    this.ended = true;
    this.link = 'closed';
    if (this.timer) clearTimeout(this.timer);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify((saved ? { t: 'leave', saved: true } : { t: 'leave' }) satisfies ClientMsg));
      ws.close(CLOSE_LEAVE, 'leave');
    } else ws?.close();
  }
}

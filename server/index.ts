// Cloudflare Worker of the multiplayer rooms (MP1). Deployed together with the static game
// (wrangler.jsonc: `assets` serves dist/, `main` is this file and only sees /api/*).
//
//   POST /api/rooms                 -> { code, hostToken }   claim a free six-digit room code
//   GET  /api/rooms/<code>/ws?name=&token=&mark=   WebSocket into the room (token: host token or seat
//                                   token; mark: the player's mark, MP4 — who they were in a saved game)
//
// One Durable Object per room code (`Room`, server/core.ts holds the logic). The Hibernation API
// lets an idle room sleep without being billed for wall time.

import { CODE_LENGTH, validCode } from '../src/net/protocol.ts';
import { RoomCore, reject, type Conn, type RoomData } from './core.ts';
import type { DurableObjectNamespace, DurableObjectState, WorkerSocket } from './workers.d.ts';

interface Env {
  ROOMS: DurableObjectNamespace;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });

function randomCode(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(10 ** (CODE_LENGTH - 1) + (a[0]! % (9 * 10 ** (CODE_LENGTH - 1))));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean); // api, rooms, <code>, ws
    if (parts[0] !== 'api' || parts[1] !== 'rooms') return new Response('not found', { status: 404 });
    // GET /api/rooms/health: the server is up (the e2e waits for it).
    if (parts.length === 3 && parts[2] === 'health') return json({ ok: true });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type' } });

    if (parts.length === 2 && request.method === 'POST') {
      for (let i = 0; i < 8; i++) {
        const code = randomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch(`https://room/claim?code=${code}`, { method: 'POST' });
        if (res.ok) return json({ code, hostToken: ((await res.json()) as { hostToken: string }).hostToken });
      }
      return json({ error: 'busy' }, 503);
    }
    const code = parts[2] ?? '';
    if (parts.length === 4 && parts[3] === 'ws' && validCode(code)) {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('expected a websocket', { status: 426 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(request);
    }
    return new Response('not found', { status: 404 });
  },
};

interface Attachment {
  serial: number;
}

/** Durable Object: one room. */
export class Room {
  private core: RoomCore;
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState, _env: Env) {
    this.state = state;
    this.core = new RoomCore(null, {
      conns: () => this.state.getWebSockets().map((ws) => this.conn(ws)),
      save: (data) => {
        if (data) void this.state.storage.put('room', data);
        else void this.state.storage.deleteAll();
      },
      setAlarm: (at) => {
        if (at === null) void this.state.storage.deleteAlarm();
        else void this.state.storage.setAlarm(at);
      },
      now: () => Date.now(),
      token: () => crypto.randomUUID(),
    });
    // After hibernation the object is rebuilt: read the lobby back before any message is handled.
    void this.state.blockConcurrencyWhile(async () => {
      this.core.data = ((await this.state.storage.get('room')) as RoomData | undefined) ?? null;
    });
  }

  private conn(ws: WorkerSocket): Conn {
    const att = (ws.deserializeAttachment() as Attachment | null) ?? { serial: -1 };
    return {
      serial: att.serial,
      send: (data) => {
        try {
          ws.send(data);
        } catch {
          // closing
        }
      },
      close: (code, reason) => {
        try {
          ws.close(code, reason);
        } catch {
          // already closed
        }
      },
    };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/claim') {
      const token = this.core.claim(url.searchParams.get('code') ?? '');
      return token ? json({ hostToken: token }) : json({ error: 'taken' }, 409);
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const result = this.core.connect(url.searchParams.get('name'), url.searchParams.get('token'), url.searchParams.get('mark'));
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ serial: result.ok ? result.serial : -1 } satisfies Attachment);
    const conn = this.conn(server);
    if (result.ok) this.core.opened(conn, result.member, result.rejoin);
    else reject(conn, result.reason);
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  webSocketMessage(ws: WorkerSocket, message: string | ArrayBuffer): void {
    const conn = this.conn(ws);
    if (typeof message === 'string') this.core.text(conn, message);
    else this.core.binary(conn, new Uint8Array(message));
  }

  webSocketClose(ws: WorkerSocket, code: number): void {
    this.core.closed(this.conn(ws), code);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // already closed
    }
  }

  webSocketError(ws: WorkerSocket): void {
    this.core.closed(this.conn(ws), 1006);
  }

  alarm(): void {
    this.core.alarm();
  }
}

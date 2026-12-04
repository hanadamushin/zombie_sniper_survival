// Room logic (MP1), free of the Workers runtime so that it can be unit-tested (tests/net-room.test.ts).
// server/index.ts wraps it in a Durable Object; one object per room code.
//
// The room only keeps the lobby (who is in, who is ready, who hosts) and relays game data between
// the host and the guests. The world itself is computed in the host's browser.

import {
  CLAIM_SECONDS, CLOSE_LEAVE, CLOSE_REJECTED, CLOSE_REPLACED, CLOSE_ROOM_ENDED, HOST_GRACE_SECONDS, MAX_MEMBERS, ROUTE_ALL,
  cleanMark, cleanName, type ClientMsg, type MemberInfo, type RoomEndReason, type ServerMsg,
} from '../src/net/protocol.ts';

export interface Member {
  id: number;
  name: string;
  /** Secret handed to the client at its first join; presenting it again takes the same seat. */
  token: string;
  host: boolean;
  ready: boolean;
  online: boolean;
  /** Serial of the socket that currently holds the seat (an older socket closing later is ignored). */
  serial: number;
  /** MP4: the player's mark (kept by their browser): a continued game gives them their body back. */
  mark?: string;
}

/** Everything the room persists (small; written on every change). */
export interface RoomData {
  code: string;
  hostToken: string;
  members: Member[];
  started: boolean;
  nextId: number;
  nextSerial: number;
  /** ms (server clock) when the room was claimed / when the host's connection dropped. */
  claimedAt: number;
  hostLostAt: number | null;
  /** The host has connected at least once. */
  opened: boolean;
}

/** One open WebSocket as the core sees it. */
export interface Conn {
  readonly serial: number;
  send(data: string | Uint8Array): void;
  close(code: number, reason: string): void;
}

export interface RoomIo {
  /** Every open socket of the room. */
  conns(): Conn[];
  save(data: RoomData | null): void;
  /** Wake the room at this time (ms) to check the grace periods; null cancels. */
  setAlarm(at: number | null): void;
  now(): number;
  token(): string;
}

export type ConnectResult = { ok: true; member: Member; rejoin: boolean; serial: number } | { ok: false; reason: RoomEndReason };

const joinedMsg = (m: Member, rejoin: boolean): ServerMsg => (m.mark ? { t: 'joined', id: m.id, name: m.name, rejoin, mark: m.mark } : { t: 'joined', id: m.id, name: m.name, rejoin });

const info = (m: Member): MemberInfo => ({ id: m.id, name: m.name, host: m.host, ready: m.ready, online: m.online });

export class RoomCore {
  data: RoomData | null;
  private readonly io: RoomIo;

  constructor(data: RoomData | null, io: RoomIo) {
    this.data = data;
    this.io = io;
  }

  /** A new room under this code. Returns the host's token, or null when the code is in use. */
  claim(code: string): string | null {
    if (this.data) {
      const d = this.data;
      const stale = !d.opened && this.io.now() - d.claimedAt > CLAIM_SECONDS * 1000;
      if (!stale) return null;
    }
    const hostToken = this.io.token();
    this.data = { code, hostToken, members: [], started: false, nextId: 1, nextSerial: 1, claimedAt: this.io.now(), hostLostAt: null, opened: false };
    this.persist();
    this.io.setAlarm(this.io.now() + CLAIM_SECONDS * 1000);
    return hostToken;
  }

  /** A socket wants a seat. `token` is the host token or a seat token from an earlier welcome. */
  connect(rawName: string | null, token: string | null, rawMark: string | null = null): ConnectResult {
    const d = this.data;
    if (!d) return { ok: false, reason: 'not-found' };
    const serial = d.nextSerial++;
    const mark = cleanMark(rawMark) || undefined;
    if (token && token === d.hostToken) {
      let host = d.members.find((m) => m.host);
      const rejoin = Boolean(host);
      if (!host) {
        host = { id: d.nextId++, name: cleanName(rawName, 'host'), token, host: true, ready: true, online: true, serial };
        if (mark) host.mark = mark;
        d.members.unshift(host);
      }
      host.online = true;
      host.serial = serial;
      d.opened = true;
      d.hostLostAt = null;
      this.persist();
      this.io.setAlarm(null);
      return { ok: true, member: host, rejoin, serial };
    }
    // A guest: back in its seat, or a new one.
    const back = token ? d.members.find((m) => !m.host && m.token === token) : undefined;
    if (back) {
      back.online = true;
      back.serial = serial;
      if (rawName) back.name = cleanName(rawName, back.name);
      this.persist();
      return { ok: true, member: back, rejoin: true, serial };
    }
    if (!d.opened) return { ok: false, reason: 'not-found' };
    if (d.members.length >= MAX_MEMBERS) return { ok: false, reason: 'full' };
    const id = d.nextId++;
    const member: Member = { id, name: cleanName(rawName, `P${id}`), token: this.io.token(), host: false, ready: false, online: true, serial };
    if (mark) member.mark = mark;
    d.members.push(member);
    this.persist();
    return { ok: true, member, rejoin: false, serial };
  }

  /** The socket of a successful connect() is open: greet it and tell the others. */
  opened(conn: Conn, member: Member, rejoin: boolean): void {
    const d = this.data;
    if (!d) return;
    // A seat taken again closes the socket that held it before.
    for (const c of this.io.conns()) {
      if (c.serial !== conn.serial && this.memberOf(c)?.id === member.id) c.close(CLOSE_REPLACED, 'replaced');
    }
    this.sendTo(conn, { t: 'welcome', id: member.id, token: member.token, code: d.code, host: member.host, started: d.started, rejoin });
    if (member.host) {
      if (rejoin) this.broadcast({ t: 'hostBack' }, member.id);
      // The host needs the world for every guest that is online (after its own reconnect too).
      for (const m of d.members) if (!m.host && m.online) this.sendTo(conn, joinedMsg(m, true));
    } else {
      const host = this.hostConn();
      if (host) this.sendTo(host, joinedMsg(member, rejoin));
      if (d.hostLostAt !== null) this.sendTo(conn, { t: 'hostLost', grace: Math.max(0, Math.ceil((d.hostLostAt + HOST_GRACE_SECONDS * 1000 - this.io.now()) / 1000)) });
    }
    this.roster();
  }

  text(conn: Conn, raw: string): void {
    const d = this.data;
    const me = this.memberOf(conn);
    if (!d || !me) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw) as ClientMsg;
    } catch {
      return;
    }
    switch (msg.t) {
      case 'ping':
        this.sendTo(conn, { t: 'pong', c: Number(msg.c) || 0 });
        return;
      case 'ready':
        if (me.host) return;
        me.ready = Boolean(msg.ready);
        this.persist();
        this.roster();
        return;
      case 'start':
        if (!me.host || d.started) return;
        d.started = true;
        this.persist();
        this.broadcast({ t: 'started' });
        this.roster();
        return;
      case 'leave':
        this.leave(conn, me, me.host && msg.saved === true);
        return;
    }
  }

  /** Game data: guests talk to the host only; the host to one guest or all of them. */
  binary(conn: Conn, bytes: Uint8Array): void {
    const me = this.memberOf(conn);
    if (!me || bytes.length < 2) return;
    if (me.host) {
      const target = bytes[0]!;
      for (const c of this.io.conns()) {
        const m = this.memberOf(c);
        if (!m || m.host) continue;
        if (target === ROUTE_ALL || target === m.id) c.send(bytes);
      }
      return;
    }
    const host = this.hostConn();
    if (!host) return;
    const out = bytes.slice();
    out[0] = me.id;
    host.send(out);
  }

  /** A socket closed (or errored). */
  closed(conn: Conn, code: number): void {
    const d = this.data;
    if (!d) return;
    const me = this.memberOf(conn);
    if (!me) return;
    if (code === CLOSE_LEAVE) {
      this.leave(conn, me);
      return;
    }
    me.online = false;
    if (me.host) {
      d.hostLostAt = this.io.now();
      this.persist();
      this.broadcast({ t: 'hostLost', grace: HOST_GRACE_SECONDS }, me.id);
      this.io.setAlarm(d.hostLostAt + HOST_GRACE_SECONDS * 1000);
    } else {
      this.persist();
      const host = this.hostConn();
      if (host) this.sendTo(host, { t: 'left', id: me.id, name: me.name, gone: false });
    }
    this.roster();
  }

  /** Timers: a claimed room nobody opened, a host that did not come back. */
  alarm(): void {
    const d = this.data;
    if (!d) return;
    const now = this.io.now();
    if (!d.opened && now - d.claimedAt >= CLAIM_SECONDS * 1000) {
      this.end('not-found');
      return;
    }
    if (d.hostLostAt !== null) {
      if (now - d.hostLostAt >= HOST_GRACE_SECONDS * 1000) this.end('host-lost');
      else this.io.setAlarm(d.hostLostAt + HOST_GRACE_SECONDS * 1000);
    }
  }

  /** The member that a socket holds the seat of (null: a stale or rejected socket). */
  memberOf(conn: Conn): Member | null {
    return this.data?.members.find((m) => m.serial === conn.serial) ?? null;
  }

  private leave(conn: Conn, me: Member, saved = false): void {
    const d = this.data;
    if (!d) return;
    if (me.host) {
      this.end(saved ? 'host-saved' : 'host-left');
      return;
    }
    d.members = d.members.filter((m) => m !== me);
    this.persist();
    conn.close(CLOSE_LEAVE, 'left');
    const host = this.hostConn();
    if (host) this.sendTo(host, { t: 'left', id: me.id, name: me.name, gone: true });
    this.roster();
  }

  /** Close the room for everyone and forget it (the code can be claimed again). */
  end(reason: RoomEndReason): void {
    const msg = JSON.stringify({ t: 'closed', reason } satisfies ServerMsg);
    for (const c of this.io.conns()) {
      try {
        c.send(msg);
        c.close(CLOSE_ROOM_ENDED, reason);
      } catch {
        // already closing
      }
    }
    this.data = null;
    this.io.save(null);
    this.io.setAlarm(null);
  }

  private hostConn(): Conn | null {
    const host = this.data?.members.find((m) => m.host && m.online);
    if (!host) return null;
    return this.io.conns().find((c) => c.serial === host.serial) ?? null;
  }

  private roster(): void {
    const d = this.data;
    if (!d) return;
    this.broadcast({ t: 'roster', members: d.members.map(info), started: d.started });
  }

  private broadcast(msg: ServerMsg, except?: number): void {
    const text = JSON.stringify(msg);
    for (const c of this.io.conns()) {
      const m = this.memberOf(c);
      if (m && m.id !== except) c.send(text);
    }
  }

  private sendTo(conn: Conn, msg: ServerMsg): void {
    conn.send(JSON.stringify(msg));
  }

  private persist(): void {
    this.io.save(this.data);
  }
}

/** Turn a socket away with a reason (it is accepted first so that the client can read why). */
export function reject(conn: Conn, reason: RoomEndReason): void {
  conn.send(JSON.stringify({ t: 'closed', reason } satisfies ServerMsg));
  conn.close(CLOSE_REJECTED, reason);
}

// MP1: the room server's logic (server/core.ts) without the Workers runtime.
import { describe, expect, it } from 'vitest';
import { RoomCore, reject, type Conn, type RoomData } from '../server/core.ts';
import { BIN, CLAIM_SECONDS, CLOSE_LEAVE, HOST_GRACE_SECONDS, type ServerMsg } from '../src/net/protocol.ts';

class FakeConn implements Conn {
  json: ServerMsg[] = [];
  bin: Uint8Array[] = [];
  closedWith: number | null = null;
  readonly serial: number;
  private readonly room: Harness;
  constructor(serial: number, room: Harness) {
    this.serial = serial;
    this.room = room;
  }
  send(data: string | Uint8Array): void {
    if (typeof data === 'string') this.json.push(JSON.parse(data) as ServerMsg);
    else this.bin.push(data);
  }
  close(code: number): void {
    this.closedWith = code;
    this.room.open.delete(this);
  }
  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    return [...this.json].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
  }
}

class Harness {
  open = new Set<FakeConn>();
  saved: RoomData | null = null;
  alarm: number | null = null;
  now = 1_000_000;
  tokens = 0;
  core = new RoomCore(null, {
    conns: () => [...this.open],
    save: (d) => {
      this.saved = d ? (JSON.parse(JSON.stringify(d)) as RoomData) : null;
    },
    setAlarm: (at) => {
      this.alarm = at;
    },
    now: () => this.now,
    token: () => `tok${++this.tokens}`,
  });
  connect(name: string, token: string | null, mark: string | null = null): FakeConn {
    const r = this.core.connect(name, token, mark);
    const c = new FakeConn(r.ok ? r.serial : -1, this);
    this.open.add(c);
    if (r.ok) this.core.opened(c, r.member, r.rejoin);
    else reject(c, r.reason);
    return c;
  }
  drop(c: FakeConn, code = 1006): void {
    this.open.delete(c);
    this.core.closed(c, code);
  }
}

function room(): { h: Harness; host: FakeConn; hostToken: string } {
  const h = new Harness();
  const hostToken = h.core.claim('123456')!;
  const host = h.connect('ホスト', hostToken);
  return { h, host, hostToken };
}

describe('room (server/core.ts)', () => {
  it('claims a code once; a stale claim can be taken again', () => {
    const h = new Harness();
    expect(h.core.claim('111111')).toBeTruthy();
    expect(h.core.claim('111111')).toBeNull();
    h.now += CLAIM_SECONDS * 1000 + 1;
    expect(h.core.claim('111111')).toBeTruthy();
  });

  it('host and guests get seats, the roster and the join notice', () => {
    const { h, host } = room();
    expect(host.last('welcome')).toMatchObject({ host: true, id: 1, code: '123456' });
    const a = h.connect('A', null);
    expect(a.last('welcome')).toMatchObject({ host: false, id: 2, rejoin: false });
    expect(host.last('joined')).toMatchObject({ id: 2, name: 'A', rejoin: false });
    const roster = host.last('roster')!;
    expect(roster.members.map((m) => [m.id, m.name, m.host, m.online])).toEqual([[1, 'ホスト', true, true], [2, 'A', false, true]]);
    expect(a.last('roster')!.members).toHaveLength(2);
  });

  it('turns away an unknown room and a fifth member', () => {
    const h = new Harness();
    const c = h.connect('x', null);
    expect(c.last('closed')).toMatchObject({ reason: 'not-found' });
    const { h: h2 } = room();
    h2.connect('A', null);
    h2.connect('B', null);
    h2.connect('C', null);
    const e = h2.connect('E', null);
    expect(e.last('closed')).toMatchObject({ reason: 'full' });
  });

  it('relays binary data: guest -> host with the sender id, host -> one guest or all', () => {
    const { h, host } = room();
    const a = h.connect('A', null);
    const b = h.connect('B', null);
    h.core.binary(a, new Uint8Array([0, BIN.input, 7]));
    expect([...host.bin.at(-1)!]).toEqual([2, BIN.input, 7]);
    h.core.binary(host, new Uint8Array([0, BIN.snap, 1]));
    expect(a.bin).toHaveLength(1);
    expect(b.bin).toHaveLength(1);
    h.core.binary(host, new Uint8Array([3, BIN.state, 1]));
    expect(a.bin).toHaveLength(1);
    expect(b.bin).toHaveLength(2);
    // guests never reach each other
    h.core.binary(a, new Uint8Array([3, BIN.input, 1]));
    expect(b.bin).toHaveLength(2);
  });

  it('ready and start', () => {
    const { h, host } = room();
    const a = h.connect('A', null);
    h.core.text(a, JSON.stringify({ t: 'ready', ready: true }));
    expect(host.last('roster')!.members.find((m) => m.id === 2)!.ready).toBe(true);
    h.core.text(a, JSON.stringify({ t: 'start' })); // guests cannot start
    expect(a.last('started')).toBeUndefined();
    h.core.text(host, JSON.stringify({ t: 'start' }));
    expect(a.last('started')).toBeTruthy();
    expect(h.saved!.started).toBe(true);
  });

  it('a guest that drops comes back to its seat with its token, also into a started room', () => {
    const { h, host } = room();
    const a = h.connect('A', null);
    const token = a.last('welcome')!.token;
    h.core.text(host, JSON.stringify({ t: 'start' }));
    h.drop(a);
    expect(host.last('left')).toMatchObject({ id: 2, gone: false });
    expect(host.last('roster')!.members.find((m) => m.id === 2)!.online).toBe(false);
    const again = h.connect('A', token);
    expect(again.last('welcome')).toMatchObject({ id: 2, rejoin: true, started: true });
    expect(host.last('joined')).toMatchObject({ id: 2, rejoin: true });
    // the old socket closing late changes nothing
    h.core.closed(a, 1006);
    expect(h.saved!.members.find((m) => m.id === 2)!.online).toBe(true);
  });

  it('a guest that leaves on purpose gives up its seat', () => {
    const { h, host } = room();
    const a = h.connect('A', null);
    h.core.text(a, JSON.stringify({ t: 'leave' }));
    expect(a.closedWith).toBe(CLOSE_LEAVE);
    expect(host.last('left')).toMatchObject({ id: 2, gone: true });
    expect(h.saved!.members).toHaveLength(1);
  });

  it('the host leaving closes the room for everyone', () => {
    const { h, host } = room();
    const a = h.connect('A', null);
    h.core.text(host, JSON.stringify({ t: 'leave' }));
    expect(a.last('closed')).toMatchObject({ reason: 'host-left' });
    expect(a.closedWith).not.toBeNull();
    expect(h.saved).toBeNull();
    expect(h.connect('B', null).last('closed')).toMatchObject({ reason: 'not-found' });
  });

  it('a host whose connection drops has a grace period; back in time keeps the room', () => {
    const { h, host, hostToken } = room();
    const a = h.connect('A', null);
    h.drop(host);
    expect(a.last('hostLost')).toMatchObject({ grace: HOST_GRACE_SECONDS });
    expect(h.alarm).toBe(h.now + HOST_GRACE_SECONDS * 1000);
    h.now += 5000;
    h.core.alarm(); // early wake: nothing happens
    expect(h.saved).not.toBeNull();
    const back = h.connect('ホスト', hostToken);
    expect(back.last('welcome')).toMatchObject({ host: true, rejoin: true });
    expect(a.last('hostBack')).toBeTruthy();
    expect(back.last('joined')).toMatchObject({ id: 2 }); // the host re-sends the world
  });

  it('a host that does not come back closes the room', () => {
    const { h, host } = room();
    const a = h.connect('A', null);
    h.drop(host);
    h.now += HOST_GRACE_SECONDS * 1000;
    h.core.alarm();
    expect(a.last('closed')).toMatchObject({ reason: 'host-lost' });
    expect(h.saved).toBeNull();
  });

  it('MP4: passes a guest\'s mark on to the host (also after the host comes back); a host that saved closes the room saying so', () => {
    const { h, host, hostToken } = room();
    h.connect('A', null, 'mark-a');
    h.connect('B', null, '<bad>&mark');
    const joined = host.json.filter((m): m is Extract<ServerMsg, { t: 'joined' }> => m.t === 'joined');
    expect(joined.map((m) => m.mark)).toEqual(['mark-a', 'badmark']);
    h.drop(host);
    const back = h.connect('ホスト', hostToken);
    expect(back.json.filter((m) => m.t === 'joined').map((m) => (m as { mark?: string }).mark)).toEqual(['mark-a', 'badmark']);
    const g = [...h.open].find((c) => c !== back)!;
    h.core.text(back, JSON.stringify({ t: 'leave', saved: true }));
    expect(g.last('closed')).toEqual({ t: 'closed', reason: 'host-saved' });
    expect(h.core.data).toBeNull();
  });
});

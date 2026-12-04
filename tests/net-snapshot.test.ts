// MP1: snapshot / input codec and the compressed state messages (src/net).
import { describe, expect, it } from 'vitest';
import { createInitialState, emptyInputFrame, type GameState, type Zombie } from '../src/core/types.ts';
import { decodeInput, decodeSnapshot, encodeInput, SnapshotEncoder, type EncodeOptions } from '../src/net/snapshot.ts';
import { decodeState, encodeState, StateAssembler, statePayload } from '../src/net/sync.ts';
import { BIN } from '../src/net/protocol.ts';

function zombie(id: number, x: number, z: number, extra: Partial<Zombie> = {}): Zombie {
  return {
    id, kind: 'walker', pos: [x, 12.5, z], yaw: 1, hp: 100, state: 'wander', target: null, crippled: false, t: 0, vy: 0, goal: [x, z],
    lost: 0, cd: 0, flinch: 0, detourT: 0, detourSide: 1, stuck: 0, detours: 0, free: 0, stair: 0, stairAt: 0, corpseSeen: 0, corpseId: 0,
    headshot: false, walk: 3.3, pace: 1, ...extra,
  };
}

function world(): GameState {
  const s = createInitialState(7, 1);
  s.player.pos = [500, 10, 500];
  s.tactical = { cell: 42, mapSeed: 99, zombies: [], corpses: [], bullets: [], reserve: 0, wind: [0, 0], lootSpots: [] };
  for (let i = 0; i < 50; i++) s.tactical.zombies.push(zombie(100 + i, 400 + i * 4, 450 + (i % 7) * 30));
  s.tactical.zombies.push(zombie(900, 50, 60, { kind: 'runner', state: 'chase', crippled: true, raid: true }));
  s.tactical.zombies.push(zombie(901, 990, 990, { state: 'down', t: 1.4, headshot: true }));
  s.tactical.corpses.push({ id: 5, pos: [10, 2, 20], ears: 2, expiresDay: 3, expiresMinute: 0, kind: 'brute', yaw: 2, headshot: true, crippled: false });
  return s;
}

const opts = (seq: number, extra: Partial<EncodeOptions> = {}): EncodeOptions => ({
  seq, hostTime: 1000 + seq * 66, full: false, speed: 1, events: [], farTurn: true,
  players: [{ id: 1, pos: [500, 10, 500], yaw: 0.5, pitch: -0.1, stance: 'crouch', scoped: true, dead: false, hp: 80, weapon: 0 }],
  ...extra,
});

describe('snapshots (net/snapshot.ts)', () => {
  it('round-trips the moving world within the quantisation', () => {
    const s = world();
    const enc = new SnapshotEncoder();
    const snap = decodeSnapshot(enc.encode(s, opts(1, { events: [{ type: 'bulletHit', zombie: 100, part: 'head', pos: [1, 2, 3] }] })));
    expect(snap.full).toBe(true); // first of an area
    expect(snap.cell).toBe(42);
    expect(snap.zombies.changed).toHaveLength(52);
    const z = snap.zombies.changed.find((r) => r.id === 900)!;
    expect(z).toMatchObject({ kind: 'runner', state: 'chase', crippled: true, raid: true });
    expect(Math.abs(z.x - 50)).toBeLessThan(0.02);
    expect(Math.abs(z.y - 12.5)).toBeLessThan(0.04);
    expect(Math.abs(z.walk - 3.3)).toBeLessThan(0.01);
    const d = snap.zombies.changed.find((r) => r.id === 901)!;
    expect(d).toMatchObject({ state: 'down', headshot: true });
    expect(d.aux).toBeCloseTo(1.4, 1);
    expect(snap.corpses.changed[0]).toMatchObject({ id: 5, kind: 'brute', ears: 2, headshot: true });
    expect(snap.players[0]).toMatchObject({ id: 1, stance: 'crouch', scoped: true, hp: 80 });
    expect(snap.players[0]!.yaw).toBeCloseTo(0.5, 3);
    expect(snap.events[0]).toMatchObject({ type: 'bulletHit', part: 'head' });
  });

  it('sends only what changed, the ids that went, and far zombies every other time', () => {
    const s = world();
    const enc = new SnapshotEncoder();
    const first = enc.encode(s, opts(1));
    // nothing moved
    const same = decodeSnapshot(enc.encode(s, opts(2)));
    expect(same.zombies.changed).toHaveLength(0);
    expect(same.corpses.changed).toHaveLength(0);
    // one moved, one died away, the corpse was looted
    s.tactical!.zombies[3]!.pos[0] += 1;
    s.tactical!.zombies.splice(10, 1);
    s.tactical!.corpses[0]!.ears = 0;
    const next = decodeSnapshot(enc.encode(s, opts(3)));
    expect(next.zombies.changed.map((r) => r.id)).toEqual([103]);
    expect(next.zombies.removed).toEqual([110]);
    expect(next.corpses.changed[0]!.ears).toBe(0);
    // a far wanderer moving is not sent on an off turn, but is not removed either
    const far = s.tactical!.zombies.find((zz) => zz.id === 149)!; // at x ~ 596, z ~ 600: near the player (100 m)
    far.pos[0] += 1;
    const lone = s.tactical!.zombies.find((zz) => zz.id === 901)!; // down: always sent
    lone.t = 2;
    const wanderer = s.tactical!.zombies.find((zz) => zz.id === 100)!;
    wanderer.pos = [5, 1, 5]; // 700 m away
    const off = decodeSnapshot(enc.encode(s, opts(4, { farTurn: false })));
    expect(off.zombies.changed.map((r) => r.id).sort()).toEqual([149, 901]);
    expect(off.zombies.removed).toEqual([]);
    const on = decodeSnapshot(enc.encode(s, opts(5, { farTurn: true })));
    expect(on.zombies.changed.map((r) => r.id)).toEqual([100]);
    // a moving zombie costs 17 bytes
    expect(first.length).toBeLessThan(52 * 17 + 200);
  });

  it('a new area starts with a full snapshot', () => {
    const s = world();
    const enc = new SnapshotEncoder();
    enc.encode(s, opts(1));
    s.tactical!.cell = 43;
    const snap = decodeSnapshot(enc.encode(s, opts(2)));
    expect(snap.full).toBe(true);
    expect(snap.zombies.changed).toHaveLength(52);
  });

  it('C1: carries the host\'s companions in this area (position, facing, health, what they do)', () => {
    const s = world();
    const mk = (id: number, cell: number, pos: [number, number, number]) => ({
      id, name: `仲間${id}`, ath: 5, kno: 5, spd: 5, sta: 5, trait: 'none', origin: 0, hp: 63, morale: 60, status: 'ok', job: 'idle',
      location: { kind: 'party' }, pos: [0, 0], wage: 1, unpaidDays: 0,
      party: { order: 'follow', hold: false, cell, pos, yaw: 1.2, goal: null, issued: 'melee', gun: null, mag: 0, ammo: 0, carry: {}, slot: 0 },
    });
    s.colony.survivors.push(mk(7, 42, [510, 11, 495]) as never, mk(8, 43, [1, 1, 1]) as never);
    const snap = decodeSnapshot(new SnapshotEncoder().encode(s, opts(1)));
    expect(snap.companions).toHaveLength(1); // the one in another area is not sent
    const c = snap.companions[0]!;
    expect(c).toMatchObject({ id: 7, hp: 63, aiming: false, task: null });
    expect(Math.abs(c.x - 510)).toBeLessThan(0.02);
    expect(Math.abs(c.y - 11)).toBeLessThan(0.04);
    expect(c.yaw).toBeCloseTo(1.2, 3);
  });

  it('guest input round-trips', () => {
    const input = { ...emptyInputFrame(), moveX: -1, moveZ: 0.5, lookDX: 12.5, fire: true, sprint: true, interactHeld: true, stance: 'prone' as const, weaponSlot: 2, zoomDelta: -1 };
    const bytes = encodeInput({ id: 0, pos: [1, 2, 3], yaw: -2, pitch: 0.3, stance: 'stand', scoped: false, dead: false, hp: 100, weapon: 3 }, input);
    expect(bytes[1]).toBe(BIN.input);
    bytes[0] = 3; // the room writes the sender
    const m = decodeInput(bytes);
    expect(m.from).toBe(3);
    expect(m.pose.id).toBe(3);
    expect(m.pose.pos).toEqual([1, 2, 3]);
    expect(m.input).toMatchObject({ moveX: -1, fire: true, sprint: true, interactHeld: true, scope: false, stance: 'prone', weaponSlot: 2, zoomDelta: -1 });
    expect(m.input.moveZ).toBeCloseTo(0.5, 1);
  });
});

describe('state messages (net/sync.ts)', () => {
  it('a keyframe goes through gzip and chunks and back', async () => {
    const s = world();
    // a big, poorly compressible cell array: several chunks
    s.world.cells.Z = Array.from({ length: 80_000 }, (_, i) => (i * 2654435761) % 1000003);
    const payload = statePayload(s, 'key', true);
    const { frames } = await encodeState(payload, 0);
    expect(frames.length).toBeGreaterThan(1);
    const asm = new StateAssembler();
    let whole: Uint8Array | null = null;
    for (const f of [...frames].reverse()) whole = asm.add(f) ?? whole;
    const back = await decodeState(whole!);
    expect(back.kind).toBe('key');
    expect(back.state.world!.cells.Z).toEqual(s.world.cells.Z);
    expect(back.state.tactical!.zombies).toEqual([]); // moving things travel in snapshots
    expect(back.state.player!.pos).toEqual([500, 10, 500]);
  });

  it('meta leaves out the player and the cell arrays unless asked', () => {
    const s = world();
    const meta = statePayload(s, 'meta', false);
    expect(meta.state.player).toBeUndefined();
    expect(JSON.parse(JSON.stringify(meta.state.world)).cells).toBeUndefined();
    expect(statePayload(s, 'meta', true).state.world!.cells).toBe(s.world.cells);
  });
});

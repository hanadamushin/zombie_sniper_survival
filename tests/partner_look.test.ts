// N2: the partner's look (saved on her, old saves get the first look, only the host chooses it)
// and her face from moment to moment (src/partner/mood.ts: which expression the events and the
// state give her). Nothing here changes the game.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { deserialize, serialize } from '../src/core/save.ts';
import { createInitialState, type GameState, type StaticGrid } from '../src/core/types.ts';
import { PARTNER, PARTNER_LOOKS } from '../src/data/partner.ts';
import { GUEST_COMMANDS } from '../src/net/host.ts';
import { moodReact, partnerFace, partnerMood, partnerSaid, partnerTalking, resetPartnerMood, stagePartnerFace, watchPartnerMood } from '../src/partner/mood.ts';
import { atlasCell, ATLAS, EXPRS } from '../src/partner/face.ts';
import { addPartner, partnerLook, partnerOf, setPartnerLook } from '../src/sim/colony/partner.ts';
import { generateSurvivor } from '../src/sim/colony/survivors.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt } from '../src/sim/world/start.ts';
import { stream } from '../src/core/rng.ts';

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const scenario = (() => {
  const buf = readFileSync(new URL('infection_0.bin', DATA));
  return decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
})();
const W = grid.gridW;
const INLAND = grid.landIds.find((id) => ['rural', 'forest'].includes(grid.cells[id]!.land) && grid.cells[id + 1] && grid.cells[id - 1] && grid.cells[id + W] && grid.cells[id - W])!;
const MD = PARTNER.mood;

function game(seed = 31): { state: GameState; sim: Sim; events: GameEvent[] } {
  const state = createInitialState(seed, 1);
  initWorld(state, grid, scenario);
  beginAt(state, grid, INLAND);
  addPartner(state);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  return { state, sim, events };
}

const run = (g: ReturnType<typeof game>): void => {
  g.sim.applyCommands(g.state);
  g.sim.events.flush();
};

describe('N2: her look', () => {
  it('three looks, each with its own hair, hair colour and scarf colour', () => {
    expect(PARTNER_LOOKS).toBe(3);
    const L = PARTNER.looks;
    expect(new Set(L.map((l) => l.hair)).size).toBe(3);
    expect(new Set(L.map((l) => l.hairColour)).size).toBe(3);
    expect(new Set(L.map((l) => l.accent)).size).toBe(3);
  });

  it('a new partner and an old save (no `look` on her) both have the first look', () => {
    const g = game();
    const mate = partnerOf(g.state)!;
    expect(mate.look).toBeUndefined();
    expect(partnerLook(mate)).toBe(0);
    // A save written before N2: the field is simply not there.
    const raw = JSON.parse(serialize(g.state)) as GameState;
    for (const s of raw.colony.survivors) delete (s as { look?: number }).look;
    const back = deserialize(JSON.stringify(raw));
    expect(partnerLook(partnerOf(back)!)).toBe(0);
    // Nonsense in a save does not break her either.
    (partnerOf(back)! as { look?: unknown }).look = 7.5;
    expect(partnerLook(partnerOf(back)!)).toBe(0);
  });

  it('the choice is a command, kept on her and in the save', () => {
    const g = game();
    const mate = partnerOf(g.state)!;
    g.sim.dispatch({ type: 'setPartnerLook', survivor: mate.id, look: 2 });
    run(g);
    expect(partnerOf(g.state)!.look).toBe(2);
    const back = deserialize(serialize(g.state));
    expect(partnerLook(partnerOf(back)!)).toBe(2);
    // Changed again later (from the settings).
    g.sim.dispatch({ type: 'setPartnerLook', survivor: mate.id, look: 1 });
    run(g);
    expect(partnerLook(partnerOf(g.state)!)).toBe(1);
  });

  it('only her, only a look that exists; and in a room only the host (not a guest command)', () => {
    const g = game();
    const mate = partnerOf(g.state)!;
    const other = generateSurvivor(g.state, 'rural', stream(g.state, 'test'));
    g.state.colony.survivors.push(other);
    expect(setPartnerLook(g.state, mate.id, 3)).toBe('badLook');
    expect(setPartnerLook(g.state, mate.id, -1)).toBe('badLook');
    expect(setPartnerLook(g.state, mate.id, 0.5)).toBe('badLook');
    expect(setPartnerLook(g.state, other.id, 1)).toBe('notPartner');
    expect(setPartnerLook(g.state, 99999, 1)).toBe('unknownSurvivor');
    expect(other.look).toBeUndefined();
    g.sim.dispatch({ type: 'setPartnerLook', survivor: mate.id, look: 9 });
    run(g);
    expect(g.events.some((e) => e.type === 'commandRejected' && e.command === 'setPartnerLook' && e.reason === 'badLook')).toBe(true);
    expect(partnerLook(partnerOf(g.state)!)).toBe(0);
    expect(GUEST_COMMANDS.has('setPartnerLook')).toBe(false);
  });

  it('the look changes nothing in the game (her stats stay as they were)', () => {
    const g = game();
    const mate = partnerOf(g.state)!;
    const before = JSON.stringify({ ...mate, look: undefined });
    setPartnerLook(g.state, mate.id, 2);
    expect(JSON.stringify({ ...partnerOf(g.state)!, look: undefined })).toBe(before);
  });
});

describe('N2: her face', () => {
  it('the face atlas has a cell for each expression x (eyes shut, mouth open)', () => {
    expect(EXPRS).toEqual(['normal', 'smile', 'worry', 'surprise']);
    const cells = new Set<string>();
    for (const expr of EXPRS) for (const shut of [false, true]) for (const open of [false, true]) cells.add(atlasCell({ expr, shut, open }).join(','));
    expect(cells.size).toBe(ATLAS.cols * ATLAS.rows);
  });

  it('follows the events: talked to -> smile; the player back from falling -> surprise, then smile; a horde -> a start', () => {
    resetPartnerMood();
    const g = game();
    watchPartnerMood(g.sim.events);
    g.state.flags.partnerNamed = true;
    const t0 = 1000;
    expect(partnerMood(g.state, t0)).toEqual({ expr: 'normal', why: 'idle' });
    // Events are dated by the wall clock when they arrive: give them a clock of their own.
    moodReact('smile', MD.talk, 'talk', 0, t0);
    expect(partnerMood(g.state, t0 + 1)?.expr).toBe('smile');
    expect(partnerMood(g.state, t0 + MD.talk + 0.1)?.expr).toBe('normal');
    moodReact('surprise', MD.revivedSurprise, 'revived', 0, t0 + 10);
    moodReact('smile', MD.revivedSmile, 'back', MD.revivedSurprise, t0 + 10);
    expect(partnerMood(g.state, t0 + 10.5)).toEqual({ expr: 'surprise', why: 'revived' });
    expect(partnerMood(g.state, t0 + 10 + MD.revivedSurprise + 0.5)).toEqual({ expr: 'smile', why: 'back' });
    // The real events reach the same reactions (now, on the wall clock).
    g.sim.events.emit({ type: 'playerRevived' } as GameEvent);
    g.sim.events.flush();
    expect(partnerMood(g.state)?.why).toBe('revived');
    g.sim.events.emit({ type: 'partnerTalk', id: partnerOf(g.state)!.id, naming: false } as GameEvent);
    g.sim.events.flush();
    expect(partnerMood(g.state)).toEqual({ expr: 'smile', why: 'talk' });
    expect(partnerTalking()).toBe(true);
    resetPartnerMood();
  });

  it('follows the state: hurt or ill -> worried; a raid -> worried; waiting for her name -> smiling', () => {
    resetPartnerMood();
    const g = game();
    const mate = partnerOf(g.state)!;
    const now = 5000;
    // Not yet named, at home: she smiles and calls.
    expect(partnerMood(g.state, now)).toEqual({ expr: 'smile', why: 'call' });
    g.state.flags.partnerNamed = true;
    expect(partnerMood(g.state, now)?.expr).toBe('normal');
    mate.hp = MD.hurtBelow - 1;
    expect(partnerMood(g.state, now)).toEqual({ expr: 'worry', why: 'injured' });
    mate.hp = 100;
    mate.status = 'infected';
    expect(partnerMood(g.state, now)?.expr).toBe('worry');
    mate.status = 'ok';
    g.state.build.raid = { size: 10 } as unknown as NonNullable<GameState['build']['raid']>;
    expect(partnerMood(g.state, now)).toEqual({ expr: 'worry', why: 'raid' });
    g.state.build.raid = null;
    // A reaction outranks the state while it lasts.
    mate.hp = 10;
    moodReact('smile', 2, 'cheer', 0, now);
    expect(partnerMood(g.state, now + 1)?.expr).toBe('smile');
    expect(partnerMood(g.state, now + 3)?.expr).toBe('worry');
    // Dead: no face at all.
    mate.status = 'dead';
    expect(partnerMood(g.state, now)).toBeNull();
    resetPartnerMood();
  });

  it('blinks now and then, shuts her eyes asleep, moves her mouth while talking; a staged face holds', () => {
    resetPartnerMood();
    const g = game();
    g.state.flags.partnerNamed = true;
    let shut = 0;
    let open = 0;
    const N = 600;
    partnerSaid('こっちこっち！', 0);
    for (let i = 0; i < N; i++) {
      const f = partnerFace(g.state, false, i / 60);
      if (f.shut) shut++;
      if (f.open) open++;
    }
    // About PARTNER.blinkShut of every (blinkEvery .. + blinkJitter) s; the mouth moves only while talking.
    expect(shut).toBeGreaterThan(0);
    expect(shut).toBeLessThan(N * 0.2);
    expect(open).toBeGreaterThan(0);
    expect(open).toBeLessThan(MD.talkMax * 60);
    expect(partnerFace(g.state, true, 20).shut).toBe(true);
    stagePartnerFace({ expr: 'surprise', shut: false, open: true });
    expect(partnerFace(g.state, false, 30)).toEqual({ expr: 'surprise', shut: false, open: true });
    expect(partnerMood(g.state, 30)?.expr).toBe('surprise');
    stagePartnerFace(null);
    resetPartnerMood();
  });

  it('never touches the game (the face is read from the state; the state is unchanged)', () => {
    const g = game();
    const before = serialize(g.state);
    for (let i = 0; i < 100; i++) {
      partnerMood(g.state, i);
      partnerFace(g.state, i % 2 === 0, i);
    }
    expect(serialize(g.state)).toBe(before);
  });
});

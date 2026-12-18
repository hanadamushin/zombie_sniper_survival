// Bootstrap + fixed-step game loop (docs/04_architecture.md §4).
//
// Wiring only: sim (pure logic) <- commands - input / ui
//              sim - events -> render / ui / audio / autosave
// Session lifecycle (new game / load / save / quit) lives here because it replaces the
// GameState object that everything else reads.

import { ALL_TECH_IDS, grantTech, researchHour } from './sim/research/index.ts';
import { debugFulfilVictory } from './sim/research/victory.ts';
import { BOSS_BY_PREF, BOSS_LAIRS, BOSSES } from './data/bosses/index.ts';
import { debugHurtBoss, denOf, partWorld } from './sim/tactical/boss.ts';
import { isBeaten, prefCells, sweepInfo } from './sim/world/conquest.ts';
import { createStepper } from './core/loop.ts';
import { AUTO_SLOT, createDefaultSaveStore, createMpSaveStore, listSaves, loadGame, MP_SLOT, saveGame, type SaveMeta, type SlotId } from './core/save.ts';
import { restForResume } from './sim/tactical/peers.ts';
import { effectiveSpeed } from './core/time.ts';
import { stream } from './core/rng.ts';
import { continuationFrame, createInitialState, emptyInputFrame, type CellId, type Difficulty, type GameState, type StaticGrid } from './core/types.ts';
import { BALANCE } from './data/balance.ts';
import { createInput } from './input/index.ts';
import { createRenderer } from './render/index.ts';
import { setRenderGrid } from './render/tactical/neighbours.ts';
import { loadRealIndex, pumpRealLoads, realLoadTimes } from './realData.ts';
import { enterableStats, showVehicles, vehiclesDrawn, worldBuildMs, worldPending } from './render/tactical/index.ts';
import { enterableStageOf, enterableUpgradeMaxMs } from './render/tactical/enterables.ts';
import { indoorPath } from './sim/tactical/indoor.ts';
import { TACTICAL } from './data/tactical.ts';
import { detailOf } from './gen/buildings/index.ts';
import { createSim } from './sim/index.ts';
import { areaOf, areaPending, clearParked, ensureArea, mapOf } from './sim/tactical/area.ts';
import { addZombie, clearZombiesNear } from './sim/tactical/zombies.ts';
import { landmarkYardOf } from './sim/tactical/yard.ts';
import type { InputFrame, JobId, ResourceId, ZombieKind } from './core/types.ts';
import { arrivalPos, generateSurvivor } from './sim/colony/survivors.ts';
import { feetAt, heightAt, raycastWorld, segmentHitsStatic, sightBlocked, supportAt } from './sim/tactical/collision.ts';
import { aimDir } from './sim/tactical/weapon.ts';
import { pinCellOnMap } from './ui/world/WorldMap.tsx';
import type { PinKind } from './net/protocol.ts';
import { initWorld } from './sim/world/scenario.ts';
import { beginAt, findStartCandidates } from './sim/world/start.ts';
import { addPartner } from './sim/colony/partner.ts';
import { cluesOf, stashSite, type ClueBoard, type StashSite } from './sim/world/stash.ts';
import { outpostSite } from './sim/world/outposts.ts';
import { commandView } from './core/view.ts';
import { buildNow, placementError } from './sim/build/blueprints.ts';
import { fellTree, felledOn, gradeError, groundRev, stumpsOn } from './sim/build/ground.ts';
import { BUILDINGS, footprint } from './data/buildings.ts';
import { createUi } from './ui/index.tsx';
import { t, type TextKey } from './ui/i18n/ja.ts';
import { loadGrid, loadScenario } from './worldData.ts';
import { createAudio } from './audio/index.ts';
import { onSettings, settings } from './settings.ts';
import { createNet } from './net/index.ts';
import { createPeerRenderer } from './render/tactical/peers.ts';
import { createBubbleRenderer } from './render/tactical/bubble.ts';
import { createPartnerRenderer, type PartnerInfo, type PartnerStage } from './render/tactical/partner/index.ts';
import { partnerMood, resetPartnerMood, stagePartnerFace, watchPartnerMood, type Mood } from './partner/mood.ts';
import type { FaceState } from './partner/face.ts';
import { bedSpots } from './sim/colony/rest.ts';
import { partnerBubble } from './ui/guide.ts';
import { companionFigures } from './render/tactical/companions.ts';
import { COMPANION } from './data/companions.ts';
import { JEEP } from './data/jeep.ts';
import { jeepInArea } from './sim/world/jeep.ts';
import { companionPoses, companionsOf } from './sim/tactical/companions.ts';
import { roundsHeld } from './sim/colony/pack.ts';
import { createPinRenderer, type GroundPin } from './render/tactical/pins.ts';
import type { Command } from './core/commands.ts';

const FIXED = BALANCE.time.fixedStep;

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const sim = createSim();
const store = createDefaultSaveStore();
/** MP4: the host's multiplayer save (a database of its own; one slot). */
const mpStore = createMpSaveStore();
const renderer = createRenderer(canvas, sim.events);
const stepper = createStepper({ fixedStep: FIXED, ...BALANCE.loop });

/** The running game, or null on the title screen. */
let state: GameState | null = null;

/**
 * Single-player (client's request): opening the command layer from the field stops the clock, and
 * leaving it starts the clock again at the speed it had — unless the player chose a speed meanwhile.
 * A setting (`pauseInCommand`), not game state: the sim only sees the ordinary setSpeed commands.
 */
let pausedFrom: GameState['time']['speed'] | null = null;
function pauseForCommand(cmd: Command): void {
  const s = state;
  if (!s || s.mp || net.active()) { pausedFrom = null; return; }
  if (cmd.type === 'setSpeed') { pausedFrom = null; return; }
  if (cmd.type !== 'setMode' || cmd.mode === s.mode) return;
  // Commands are queued (sim.dispatch), so the speed change lands right after the mode change.
  if (cmd.mode === 'command' && s.mode === 'tactical' && settings.pauseInCommand && s.time.speed !== 0) {
    const from = s.time.speed;
    queueMicrotask(() => {
      sim.dispatch({ type: 'setSpeed', speed: 0 });
      pausedFrom = from;
    });
  } else if (s.mode === 'command' && cmd.mode !== 'menu' && pausedFrom !== null) {
    const back = pausedFrom;
    pausedFrom = null;
    if (s.time.speed === 0) queueMicrotask(() => sim.dispatch({ type: 'setSpeed', speed: back }));
  }
}

/**
 * MP1: every command from the input layer and the UI goes through here. Single-player: straight to
 * the sim. In a multiplayer room a guest's commands go to the host, except those about its own view.
 * MP3: speed is a vote and travel a proposal (the host's sim works them out for everyone).
 */
function dispatch(cmd: Command): void {
  pauseForCommand(cmd);
  if (net.active()) {
    // MP2: resupply, crafting and the rack act on the guest's own pack and go to the host like the rest.
    if (net.isGuest() && (cmd.type === 'foundOutpost' || cmd.type === 'dismissEnding' || cmd.type === 'setPartnerLook')) {
      sim.events.emit({ type: 'commandRejected', command: 'mp', reason: 'mpHostOnly' });
      sim.events.flush();
      return;
    }
    const s = state;
    if (net.isGuest() && s?.mp) {
      const me = String(s.player.id ?? net.view.selfId);
      if (cmd.type === 'setSpeed') {
        // A guest in the field asks for x3 at most (x10 is for the command and map layers, as alone).
        const speed = s.mode === 'tactical' && cmd.speed > BALANCE.time.maxTacticalSpeed ? BALANCE.time.maxTacticalSpeed : cmd.speed;
        cmd = { type: 'setSpeed', speed };
        s.mp.speeds[me] = speed; // shown at once; the host's answer follows
      } else if (cmd.type === 'setMode' && cmd.mode === 'tactical' && (s.mp.speeds[me] ?? 1) > BALANCE.time.maxTacticalSpeed) {
        dispatch({ type: 'setSpeed', speed: BALANCE.time.maxTacticalSpeed });
      }
    }
    if (net.route(cmd)) return;
    if (net.isHost()) net.hostCommand(cmd);
  }
  sim.dispatch(cmd);
}

/**
 * MP2: a pin of this player's — where the view points on the ground (tactical), or on the cell under
 * the cursor of the strategic map. Multiplayer only (there is nobody to point things out to alone).
 */
function placePin(kind: PinKind): void {
  const s = state;
  if (!s || net.view.phase !== 'playing') return;
  if (s.mode === 'world') {
    net.pin(kind, pinCellOnMap() ?? s.player.cell, null);
    return;
  }
  const map = mapOf(s);
  const t = s.tactical;
  if (s.mode !== 'tactical' || !map || !t) return;
  const p = s.player;
  const eye: [number, number, number] = [p.pos[0], p.pos[1] + p.eye, p.pos[2]];
  const dir = aimDir(p);
  const hit = raycastWorld(map, eye, dir, 600);
  let pos: [number, number, number];
  if (hit) pos = [hit.pos[0], hit.pos[1], hit.pos[2]];
  else {
    const x = Math.max(1, Math.min(map.size - 1, eye[0] + dir[0] * 80));
    const z = Math.max(1, Math.min(map.size - 1, eye[2] + dir[2] * 80));
    pos = [x, supportAt(map, x, z, Infinity), z];
  }
  net.pin(kind, t.cell, pos);
}

const input = createInput({ canvas, dispatch, getState: () => state, events: sim.events, pin: placePin });
// 08: synthesised sound; starts on the first key press or click.
const audio = createAudio({ events: sim.events, getState: () => state, getGrid: () => grid });

// ---------------------------------------------------------------------------------------------
// Session lifecycle
// ---------------------------------------------------------------------------------------------

function start(next: GameState): void {
  if (next !== suspended) clearParked(); // areas walked out of belong to the game that is ending
  state = next;
  stepper.reset();
  resetPartnerMood(); // N2: her face does not carry over from the last game
  renderer.reset(next);
  ui.reset();
  ui.sync(state);
  if (net.isHost()) net.hostStarted(next); // MP1: the guests get this world
}

/** Static map; loaded on first use and handed to the sim and the UI. */
let grid: StaticGrid | null = null;
async function ensureGrid(): Promise<StaticGrid> {
  if (!grid) {
    grid = await loadGrid();
    await loadRealIndex(grid); // R0: which cells have real-map areas
    sim.setGrid(grid);
    setRenderGrid(grid); // 07c: the renderer draws the neighbouring cells
    ui.setGrid(grid);
  }
  return grid;
}

/** A prepared new game that waits on the opening screen for its start location. */
let pending: GameState | null = null;

async function newGame(difficulty: Difficulty): Promise<boolean> {
  // Seed from the wall clock (or ?seed=123 for reproducible runs). Not part of the sim.
  const params = new URLSearchParams(location.search);
  const param = params.get('seed');
  const seed = (param !== null && Number.isFinite(Number(param)) ? Number(param) : Date.now()) >>> 0;
  const scenarioParam = Number(params.get('scenario') ?? NaN);
  const scenarioCount = BALANCE.infection.scenarioSeeds.length;
  const scenario = Number.isInteger(scenarioParam) && scenarioParam >= 0 && scenarioParam < scenarioCount ? scenarioParam : seed % scenarioCount;
  try {
    const g = await ensureGrid();
    const data = await loadScenario(scenario);
    const next = createInitialState(seed, difficulty);
    initWorld(next, g, data);
    const candidates = findStartCandidates(next.world.cells, g, stream(next, 'world.start'));
    pending = next;
    ui.setIntro({ scenario: data, candidates });
    return true;
  } catch (err) {
    console.warn('[data] failed to load the map', err);
    return false;
  }
}

function chooseStart(cell: CellId): void {
  if (!pending || !grid) return;
  const next = pending;
  pending = null;
  beginAt(next, grid, cell);
  addPartner(next); // N1: the partner is at the base from the start (a new game only)
  ui.setIntro(null);
  start(next);
}

function cancelIntro(): void {
  pending = null;
  ui.setIntro(null);
}

/** The game that was running when the firing range was opened from its menu; "back to the game" resumes it. */
let suspended: GameState | null = null;

/**
 * Firing range (04; reachable from the title and the pause menu since 07b): no world, no saves.
 * `?range=1` opens it at boot. A running game is put aside (and autosaved), not ended.
 */
function openRange(yard: boolean | 2 | 3 | 4 = false, region = 0): void {
  if (net.active()) return; // MP1: not from a multiplayer game
  if (state && !state.flags.range) {
    void saveSlot(AUTO_SLOT);
    suspended = state;
  }
  const next = createInitialState(1, 1);
  next.flags.range = true;
  if (yard === 4) next.flags.landmarks = region; // L6: the landmark yard of LANDMARK_REGIONS[region]
  if (yard) next.flags.yard = yard; // 07d-2e: 2 = the big yard (stations of the big cities, airports); 07d-2f: 3 = the big Self-Defense Force sites
  if (suspended) next.flags.rangeReturn = true;
  pending = null;
  ui.setIntro(null);
  start(next);
}

/** Leave the firing range: back to the suspended game if there is one, otherwise to the title. */
function leaveRange(): void {
  if (!state?.flags.range) return;
  const back = suspended;
  suspended = null;
  if (document.pointerLockElement) document.exitPointerLock();
  if (!back) {
    state = null;
    ui.sync(null);
    return;
  }
  // It was left in its menu; resume in the field.
  if (back.mode === 'menu') back.mode = 'tactical';
  start(back);
}

/**
 * MP4: the host writes the multiplayer save (everyone's body, the room's state). The state is
 * serialised before this returns (saveGame's first step is synchronous), so the game may end right
 * after. A lost game does not overwrite it. True when a save was started.
 */
function saveMp(): boolean {
  if (!state || !net.isHost() || state.flags.range || state.flags.defeat || !state.mp) return false;
  void saveGame(mpStore, MP_SLOT, state, Date.now()).catch((err: unknown) => console.warn('[save] multiplayer save failed', err));
  return true;
}

async function saveSlot(slot: SlotId): Promise<boolean> {
  if (!state || state.flags.range) return false;
  // MP1: a multiplayer game never touches the single-player saves. MP4: the host's go to the multiplayer save.
  if (net.active()) {
    if (!net.isHost() || !state.mp || state.flags.defeat) return false;
    try {
      await saveGame(mpStore, MP_SLOT, state, Date.now());
      return true;
    } catch (err) {
      console.warn('[save] multiplayer save failed', err);
      return false;
    }
  }
  // 08: a lost game never overwrites the autosave, so the defeat screen can offer to pick up from it.
  if (state.flags.defeat && slot === AUTO_SLOT) return false;
  try {
    await saveGame(store, slot, state, Date.now());
    return true;
  } catch (err) {
    console.warn('[save] failed', err);
    return false;
  }
}

async function loadSlot(slot: SlotId): Promise<boolean> {
  if (net.active()) net.leave(); // MP1: a single-player save is played alone
  try {
    const loaded = await loadGame(store, slot);
    if (!loaded) return false;
    const g = await ensureGrid();
    // Saves from before the world map existed (or for another grid) cannot be continued.
    if (loaded.world.gridW !== g.gridW || loaded.world.cells.Z.length !== g.gridW * g.gridH) return false;
    start(loaded);
    return true;
  } catch (err) {
    console.warn('[save] load failed', err);
    return false;
  }
}

function quitToTitle(): void {
  if (net.active()) {
    net.leave(); // comes back through endMultiplayer()
    return;
  }
  void saveSlot(AUTO_SLOT);
  suspended = null;
  if (document.pointerLockElement) document.exitPointerLock();
  state = null;
  ui.sync(null);
}

/** MP4: the multiplayer save's summary (null: none). */
async function mpSaved(): Promise<SaveMeta | null> {
  try {
    const list = await mpStore.list();
    return list.find((m) => m.slot === MP_SLOT) ?? null;
  } catch {
    return null;
  }
}

/**
 * MP4, host: the room's game continues the multiplayer save. Everyone else's body waits for its owner
 * (sim/tactical/peers.ts restForResume); the seats of this room are made by net.hostStarted.
 */
async function resumeMp(): Promise<boolean> {
  try {
    const loaded = await loadGame(mpStore, MP_SLOT);
    if (!loaded?.mp) return false;
    const g = await ensureGrid();
    if (loaded.world.gridW !== g.gridW || loaded.world.cells.Z.length !== g.gridW * g.gridH) return false;
    if (!net.isHost()) return false; // left the room meanwhile
    restForResume(loaded);
    pending = null;
    ui.setIntro(null);
    start(loaded);
    return true;
  } catch (err) {
    console.warn('[save] multiplayer load failed', err);
    return false;
  }
}

/** MP1: the room was left or closed: back to the title (the single-player game is untouched). */
function endMultiplayer(): void {
  pending = null;
  ui.setIntro(null);
  if (document.pointerLockElement) document.exitPointerLock();
  state = null;
  ui.sync(null);
}

const net = createNet({
  events: sim.events,
  applyCommand: (cmd) => sim.dispatch(cmd),
  startHostGame: (difficulty) => newGame(difficulty),
  resumeHostGame: () => resumeMp(),
  saveOnLeave: () => saveMp(),
  pinned: (kind, mine) => audio.pin(kind, mine),
  // The guest has not loaded the static map yet (no new game / load on its side).
  guestWorld: (mirror) => {
    void ensureGrid().then(
      () => net.view.phase === 'playing' && start(mirror),
      (err: unknown) => console.warn('[data] failed to load the map', err),
    );
  },
  left: endMultiplayer,
  changed: (view) => ui.setNet(view),
});
renderer.register(createPeerRenderer((dt) => net.bodies(dt)));
// C1: the companions: the same figures (no packs: those are drawn above), with their own colours and tags.
renderer.register(createPeerRenderer(() => companionFigures(state), { id: 'companions', max: COMPANION.max + JEEP.maxRescued, remains: false }));
// N2: the partner drawn as herself (survivors.ts and the companions leave her out); her face follows
// what happens (src/partner/mood.ts, on the wall clock: presentation only).
const partnerRenderer = createPartnerRenderer();
renderer.register(partnerRenderer);
watchPartnerMood(sim.events);
// N1: the partner's short line over her head (none when the hints are off).
renderer.register(createBubbleRenderer((s) => (settings.hints ? partnerBubble(s) : null)));
// MP2: the party's pins on the ground ("name: kind" above a column of light).
renderer.register(createPinRenderer(() => net.pins().map((p) => ({ kind: p.kind as GroundPin['kind'], cell: p.cell, pos: p.pos, label: t('pin.label', { name: p.name, kind: t(`pin.${p.kind}` as TextKey) }) }))));

const ui = createUi(uiRoot, {
  dispatch,
  newGame,
  chooseStart,
  cancelIntro,
  loadSlot,
  saveSlot,
  listSaves: () => listSaves(store),
  quitToTitle,
  openRange: () => openRange(),
  leaveRange,
  toggleMode: input.toggleMode,
  togglePause: input.togglePause,
  audioTest: () => audio.test(),
  audioState: () => audio.status().state,
  mp: {
    open: () => net.openMenu(),
    close: () => net.closeMenu(),
    create: (name) => void net.create(name),
    join: (code, name) => net.join(code, name),
    ready: (on) => net.ready(on),
    start: (difficulty) => void net.start(difficulty),
    leave: () => net.leave(),
    saved: () => mpSaved(),
    resume: (name, meta) => void net.create(name, meta),
  },
}, { events: sim.events, click: () => audio.ui('click') });

// 08: settings that the renderer applies (the input layer and the audio read theirs directly).
const applyQuality = (): void => {
  if (new URLSearchParams(location.search).get('res') === 'fixed') return; // tests and screenshots
  if (settings.autoResolution) renderer.setAutoResolution(true);
  else renderer.setFixedScale(settings.renderScale);
};
applyQuality();
onSettings(applyQuality);
// Mode changes sound like turning a page; the menu like opening one.
sim.events.on('modeChanged', (e) => audio.ui(e.mode === 'menu' ? 'open' : e.prev === 'menu' ? 'close' : 'click'));

/** 08: a very short stop of the world when the player's round takes a head (never a slow motion). */
let hitstop = 0;
sim.events.on('zombieKilled', (e) => {
  if (e.by !== 'player' || e.pid !== undefined || !e.headshot || e.knife || !state || net.isGuest()) return;
  const p = state.player.pos;
  const range = Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2]);
  hitstop = Math.max(hitstop, range >= BALANCE.feel.hitstopFarRange ? BALANCE.feel.hitstopFar : BALANCE.feel.hitstop);
});

// Autosave: every morning (spec §10), when the menu opens, and when the tab is hidden.
sim.events.on('hourStarted', (e) => {
  if (e.hour === BALANCE.save.autosaveHour) void saveSlot(AUTO_SLOT);
});
sim.events.on('modeChanged', (e) => {
  if (e.mode === 'menu') void saveSlot(AUTO_SLOT);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void saveSlot(AUTO_SLOT);
});
// V1: E at the jeep opens the strategic map (the host's own press; a guest's reaches it as its own event).
sim.events.on('jeepUsed', (e) => {
  if (e.pid === undefined && state && state.mode === 'tactical') dispatch({ type: 'setMode', mode: 'world' });
});
// Mode / speed changes should show up at once, not at the next 10 Hz sync.
sim.events.on('modeChanged', () => ui.sync(state));
sim.events.on('speedChanged', () => ui.sync(state));

// ---------------------------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------------------------

/** Debug / e2e: controls merged over the real input (headless browsers have no pointer lock). */
let debugInput: Partial<InputFrame> | null = null;
const ONE_SHOT = ['lookDX', 'lookDY', 'reload', 'stance', 'zoomDelta', 'zeroDelta', 'knife', 'interact', 'weaponSlot'] as const;
let last = performance.now();
let uiTimer = 0;
let fps = 60;
/** Frames spent showing the loading screen for a pending operation area. */
let areaFrames = 0;

/** Main-thread time spent in sim + render submission, and the number of frames — debug / perf checks. */
let cpuMs = 0;
let frames = 0;
/** I1: of which reading the gamepad (input.update). */
let inputMs = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const t0 = performance.now();
  runFrame(now);
  cpuMs += performance.now() - t0;
  frames++;
}

function runFrame(now: number): void {
  const realDt = Math.min((now - last) / 1000, 1);
  last = now;
  if (realDt > 0) fps += (1 / realDt - fps) * 0.05;

  const ti = performance.now();
  input.update(now); // I1: the gamepad, once per frame (its cursor works on the title screen too)
  inputMs += performance.now() - ti;
  const s = state;
  if (!s) {
    audio.frame(null, realDt);
    return; // title screen: nothing to simulate or draw
  }

  const inputFrame = debugInput ? { ...input.poll(), ...debugInput } : input.poll();
  sim.applyCommands(s); // commands must work while paused too
  let alpha: number;
  if (net.isGuest()) {
    // MP1: a guest does not run the world; it walks its own body and shows the host's snapshots.
    alpha = areaPending(s, grid)
      ? 0
      : net.guestFrame(s, realDt, inputFrame, () => {
          input.consume();
          if (debugInput) for (const k of ONE_SHOT) delete debugInput[k];
        });
  } else {
    // Hit stop (08): the world holds still for a few hundredths of a second; drawing goes on.
    const simDt = hitstop > 0 ? 0 : realDt;
    hitstop = Math.max(0, hitstop - realDt);
    // MP1: the host's menu does not stop the others' world.
    const speed = net.isHost() && s.mode === 'menu' ? effectiveSpeed({ ...s, mode: 'tactical' }) : effectiveSpeed(s);
    alpha = stepper.advance(simDt, speed, (first) => {
      if (areaPending(s, grid)) return; // wait for the loading frames below
      sim.tick(s, FIXED, first ? inputFrame : continuationFrame(inputFrame), net.peerFrames());
      if (first) {
        input.consume();
        if (debugInput) for (const k of ONE_SHOT) delete debugInput[k];
      }
    });
    if (state !== s) return; // a listener ended the session during the tick
    if (net.isHost()) net.hostFrame(s, speed);
  }

  // Entering an operation area (new game, arrival, load): let the loading screen paint, then
  // generate the map. The sim would do the same inside its next tick, just without the notice.
  pumpRealLoads(); // R0: real-map areas the sim has asked for
  // MP1: a guest never makes an area of its own; it waits for the host's (the next keyframe).
  if (areaPending(s, grid) && !(net.isGuest() && !s.tactical)) {
    if (areaFrames === 0) ui.sync(s);
    if (++areaFrames > 2) {
      ensureArea(s, grid);
      areaFrames = 0;
      stepper.reset();
      ui.sync(s);
    }
  } else areaFrames = 0;

  renderer.draw(s, alpha, realDt);
  ui.frame(s, realDt);
  audio.frame(s, realDt);

  uiTimer += realDt;
  if (uiTimer >= 1 / BALANCE.loop.uiSyncHz) {
    uiTimer = 0;
    ui.sync(s, { fps, drawCalls: renderer.drawCalls() });
  }
}
requestAnimationFrame(frame);

{
  const params = new URLSearchParams(location.search);
  if (params.get('res') === 'fixed') renderer.setAutoResolution(false);
  if (params.get('range') === '1') openRange();
  if (params.get('yard') === '1') openRange(true);
  if (params.get('yard') === '2') openRange(2);
  if (params.get('yard') === '3') openRange(3);
  // L1: the landmark yard. L6: one per region (`?landmarks=chugoku`); `1` is the first (hokkaido).
  const lm = params.get('landmarks');
  if (lm) openRange(4, Math.max(0, landmarkYardOf(lm)));
}

// Debug / e2e handle (read-only use; mutate through dispatch). `debug` bypasses the rules on
// purpose: it exists for screenshots and perf checks, never call it from game code.
interface DebugApi {
  /** C1 e2e: the companions in this area (where they stand, what they do) and their health and orders. */
  companions(): { id: number; name: string; hp: number; status: string; order: string; hold: boolean; cell: number; ammo: number; pos: [number, number, number]; aiming: boolean; task: string | null }[];
  /** MP2 e2e: nothing static (terrain, walls, trees) between two points of this area. */
  lineClear(a: [number, number, number], b: [number, number, number]): boolean;
  /** MP2 e2e: take away the zombies within `radius` m of (x, z) (as a revival does). */
  clearZombies(x: number, z: number, radius: number): void;
  /** Jump to the first cell of a land class (optionally the n-th), as if arriving by road. */
  gotoLand(land: string, nth?: number): number | null;
  /** R0: go to a cell (by id, or the cell holding lat / lon); returns the cell or null for the sea. */
  /** 09: the saves in the store, newest first (e2e: was the autosave written?). */
  saves(): Promise<{ slot: string; day: number; minute: number; version: number }[]>;
  gotoCell(cell: number): number | null;
  gotoLatLon(lat: number, lon: number): number | null;
  /** R0: real-map data of the current map (null: random layout), its facilities and the last area load times (ms). */
  realInfo(): { cell: number; real: boolean; pois: { kind: number; name: string; x: number; z: number }[]; loadMs: number[] } | null;
  /** Put the player at (x, z) on the ground (or at height y) and look along yaw / pitch (radians). */
  teleport(x: number, z: number, yaw?: number, pitch?: number, y?: number): void;
  /** P2: the base's ground: felled trees, the stumps that show, and the revision the renderer follows. */
  ground(): { felled: number[]; stumps: number[]; rev: number };
  /** P2: why `def` cannot go at a tile (null: it can). `cleared`: as if the trees on it were felled. */
  siteError(def: string, tx: number, ty: number, cleared?: boolean): string | null;
  /** P2: fell a tree of the home map at once (no wood). */
  fell(tree: number): void;
  /** L9: the height someone with feet at feetY stands on at (x, z) in the current map (ground, a bridge's deck, a floor). */
  supportAt(x: number, z: number, feetY: number): number;
  /** P2: where someone without a height of their own (a survivor at home, a person in hiding) stands at (x, z) in the current map. */
  feetAt(x: number, z: number): number;
  setClock(hour: number): void;
  /** Last frame's draw calls / triangles, cumulative main-thread ms and frame count, how long the last world build took, and neighbour parts still to build (07c). */
  renderInfo(): { calls: number; triangles: number; cpuMs: number; frames: number; buildMs: number; pending: number; inputMs: number };
  /** V2: vehicles drawn as models / far boxes, signals, their triangles; `show` hides or shows them (perf comparisons). */
  vehicles(show?: boolean): { near: number; far: number; signals: number; tris: number; meshes: number };
  /** Hold these controls from now on (one-shot fields apply once); null releases them. */
  setInput(input: Partial<InputFrame> | null): void;
  /** Open the firing range (flat map, targets at 100..600 m). `noSway` holds the rifle perfectly still. */
  openRange(noSway?: boolean): void;
  /** 07d: open the building yard (every enterable building type on flat ground; flags.range + flags.yard). 07d-2e: `big` opens the yard of the types too big for it (flags.yard = 2); 07d-2f: 3 the yard of the big Self-Defense Force sites. L1: 4 the landmark yard (`?landmarks=1`). L6: of the region `region` (hokkaido … kyushu; `?landmarks=<region>`). */
  openYard(big?: boolean | 3 | 4, region?: string): void;
  /** 07d: the enterable buildings of the current map: placement, world rooms and nav links (generated on demand). */
  enterables(): { i: number; def: string; x0: number; z0: number; x1: number; z1: number; base: number; rot: number }[];
  /** N1: the beds of the area the player is in (where one stands to use each). */
  beds(): { pos: [number, number, number]; at: 'home' | number }[];
  enterable(i: number): ReturnType<typeof detailOf> | null;
  /** 07d: buildings drawn at each stage (far, mid, near) on all maps, those waiting, and the slowest stage change so far (ms). */
  enterableStages(reset?: boolean): { far: number; mid: number; near: number; pending: number; maxMs: number };
  /** 07d: the stage (0 far, 1 outside, 2 inside) the current map's i-th enterable building is drawn at. */
  enterableStage(i: number): number;
  /** 07d: waypoints (feet) from the player to (x, y, z) through the buildings on the way, or null. */
  pathTo(x: number, y: number, z: number): [number, number, number][] | null;
  /** 07d: put one zombie at (x, z); `chase` sets it after the player. Returns its id. */
  placeZombie(x: number, z: number, kind?: ZombieKind, chase?: boolean): number;
  /** Add n zombies in a ring of the given radius around the player (perf checks, screenshots). Returns how many were added. */
  spawnZombies(n: number, radius?: number, kind?: ZombieKind): number;
  /** Colony shortcuts (05): put n generated survivors on the roll with a job; add to the stores. Returns the ids. */
  addSurvivors(n: number, job?: JobId): number[];
  /** MP3 e2e: put n generated people on the list of candidates (as if found). Returns the ids. */
  addCandidates(n: number): number[];
  give(res: ResourceId, amount: number): void;
  /** Building shortcuts (06): put a finished structure down; schedule a horde of `size` from bearing `dir` (radians) arriving now. */
  build(def: string, tx: number, ty: number, rot?: number): number;
  horde(size: number, dir?: number): void;
  /** Research shortcuts (07): grant nodes with their prerequisites ('all' = one full route); add research points; set up everything for the declaration. */
  grantTech(ids: string[] | 'all'): string[];
  research(points: number): void;
  fulfilVictory(goal?: 'F9' | 'S9' | 'C9', capitol?: boolean): void;
  /** Overhead camera of the command layer (core/view.ts). */
  readonly view: typeof commandView;
  /** An empty input frame, for ticking the sim by hand. */
  readonly noInput: InputFrame;
  /** 08: average ms of one UI paint (the 10 Hz sync), over n paints. */
  uiPaintMs(n?: number): number;
  /** 08: whether the AudioContext is running (it starts on the first key press or click). */
  audioRunning(): boolean;
  /** 08: AudioContext state and the output peak right now. */
  audioStatus(): { state: string; peak: number };
  /** 08: play the settings screen's test sound (a shot and the bolt). */
  audioTest(): void;
  /** O1: the hidden stash of the current map (supply point, hides, landings) and its clue boards. */
  stash(): { site: StashSite | null; clues: ClueBoard[] };
  /** G1: the middle of the outpost compound on the current map (x, z), or null. */
  outpostSite(): [number, number] | null;
  /** V1 e2e: the jeep (its cell, fuel, and where it stands when it is in the area the player is in). */
  jeep(): { cell: number; fuel: number; at: { x: number; y: number; z: number; rot: number } | null } | null;
  /** V1 e2e: n people hide a step from the player (E brings them out). */
  hideout(n?: number): void;
  /** B1 e2e: go to the cell of a prefecture boss (by boss id or JIS prefecture code); returns the cell. */
  gotoBoss(boss: string | number): number | null;
  /** B1 e2e: the boss of the area the player is in (its den, territory, bodies) or null. */
  bossInfo(): { boss: string; pref: number; den: [number, number]; radius: number; bodies: { body: number; state: string; hp: number; maxHp: number; phase: number; enraged: boolean; pos: [number, number, number]; yaw: number }[]; shots: number } | null;
  /** B1 e2e: take this share of every standing body's full health (as hits on its body; 1 kills). */
  hurtBoss(share: number): boolean;
  /** B1 e2e: the world-space middle of a body's hit part (where to aim), or null. */
  bossPart(body: number, part: string): [number, number, number] | null;
  /** B1 e2e: stand `dist` m from the first standing body, on open ground inside its territory with a clear line of sight, looking at it. False if no such spot. */
  bossView(dist: number): boolean;
  /** B1 e2e: n days pass at once (the time skip of a death: minute / hour / day hooks, no tactical steps) on the next tick. */
  passDays(n: number): void;
  /** N2 e2e: how the partner is drawn now (where, doing what, near / far, her face) and her mood (why that face). */
  partner(): PartnerInfo & { mood: Mood | null };
  /** N2 screenshots: put her somewhere doing something, hold a face (render only; null releases). */
  partnerStage(stage: PartnerStage | null, face?: Partial<FaceState> | null): void;
  /** B1 e2e: a prefecture's land cells (nearest its capital first) with their zombies and intel, how its clearing goes, and the cell its map label sits on. */
  prefSweep(pref: number): { cells: number[]; z: number[]; intel: number[]; beaten: boolean; cleared: number; total: number; conquered: boolean } | null;
}
declare global {
  interface Window {
    __game?: {
      readonly state: GameState | null;
      /** Generated operation area of the current cell (null on the road / before it is built). */
      readonly map: ReturnType<typeof mapOf>;
      dispatch: typeof sim.dispatch;
      sim: typeof sim;
      renderer: typeof renderer;
      debug: DebugApi;
      /** MP1: the multiplayer layer (rooms, host / guest sessions). */
      net: typeof net;
    };
  }
}
window.__game = {
  get state() {
    return state;
  },
  get map() {
    return state ? mapOf(state) : null;
  },
  dispatch,
  sim,
  renderer,
  net,
  debug: {
    saves: () => listSaves(store),
    companions() {
      if (!state) return [];
      const poses = new Map(companionPoses(state).map((q) => [q.id, q]));
      return companionsOf(state).map((s) => {
        const cp = s.party!;
        const q = poses.get(s.id);
        return { id: s.id, name: s.name, hp: s.hp, status: s.status, order: cp.order, hold: cp.hold, cell: cp.cell, ammo: roundsHeld(s), pos: [...cp.pos] as [number, number, number], aiming: q?.aiming ?? false, task: q?.task ?? null };
      });
    },
    gotoCell(cell) {
      if (!state || !grid || !grid.cells[cell]) return null;
      state.world.travel = null;
      state.player.cell = cell;
      state.tactical = null;
      return cell;
    },
    gotoLatLon(lat, lon) {
      if (!grid) return null;
      const { lon0, latTop, kmPerLon, kmPerLat } = grid.proj;
      const cell = Math.floor(((latTop - lat) * kmPerLat) / grid.cellKm) * grid.gridW + Math.floor(((lon - lon0) * kmPerLon) / grid.cellKm);
      return window.__game!.debug.gotoCell(cell);
    },
    realInfo() {
      const map = state ? mapOf(state) : null;
      if (!state || !map) return null;
      return { cell: state.player.cell, real: Boolean(map.params.real), pois: (map.pois ?? []).map((p) => ({ kind: p.kind, name: p.name, x: p.x, z: p.z })), loadMs: [...realLoadTimes] };
    },
    gotoLand(land, nth = 0) {
      if (!state || !grid) return null;
      const cells = grid.landIds.filter((id) => grid!.cells[id]!.land === land);
      const cell = cells[Math.min(cells.length - 1, nth)];
      if (cell === undefined) return null;
      state.world.travel = null;
      state.player.cell = cell;
      state.tactical = null;
      return cell;
    },
    ground() {
      const map = state ? mapOf(state) : null;
      return map ? { felled: [...felledOn(map)], stumps: [...stumpsOn(map)], rev: groundRev(map) } : { felled: [], stumps: [], rev: 0 };
    },
    siteError(def, tx, ty, cleared = false) {
      const map = state ? mapOf(state) : null;
      if (!state || !map) return 'needMap';
      const err = placementError(state, map, def, tx, ty, 0);
      if (err !== 'tree' || !cleared) return err;
      const d = BUILDINGS[def]!;
      const [w, h] = footprint(d, 0);
      return gradeError(map, d, tx, ty, w, h);
    },
    fell(tree) {
      const map = state ? mapOf(state) : null;
      if (state && map) fellTree(state, map, tree);
    },
    supportAt(x, z, feetY) {
      const map = state ? mapOf(state) : null;
      return map ? supportAt(map, x, z, feetY) : 0;
    },
    feetAt(x, z) {
      const map = state ? mapOf(state) : null;
      return map ? feetAt(map, x, z) : 0;
    },
    clearZombies(x, z, radius) {
      const area = state ? areaOf(state) : null;
      if (state && area) clearZombiesNear(state, area, x, z, radius);
    },
    lineClear(a, b) {
      const map = state ? mapOf(state) : null;
      return map ? !segmentHitsStatic(map, a, b) : false;
    },
    teleport(x, z, yaw, pitch, y) {
      const map = state ? mapOf(state) : null;
      if (!state || !map) return;
      // Without y: stand on whatever is highest there (roof, stairs or ground).
      state.player.pos = [x, y ?? supportAt(map, x, z, Infinity), z];
      state.player.vel = [0, 0, 0];
      state.player.aim.airPeak = null; // L1: a jump of the debug camera is not a fall
      if (yaw !== undefined) state.player.yaw = yaw;
      if (pitch !== undefined) state.player.pitch = pitch;
    },
    stash() {
      const map = state ? mapOf(state) : null;
      return { site: map ? stashSite(map) : null, clues: map ? cluesOf(map) : [] };
    },
    outpostSite() {
      const map = state ? mapOf(state) : null;
      return map ? outpostSite(map) : null;
    },
    jeep() {
      const j = state?.world.jeep;
      if (!state || !j) return null;
      return { cell: j.cell, fuel: j.fuel, at: jeepInArea(state, mapOf(state)) };
    },
    gotoBoss(boss) {
      const pref = typeof boss === 'number' ? boss : Number(Object.entries(BOSS_BY_PREF).find(([, id]) => id === boss)?.[0] ?? 0);
      const lair = BOSS_LAIRS[pref];
      return lair ? window.__game!.debug.gotoCell(lair.cell) : null;
    },
    bossInfo() {
      const t = state?.tactical;
      const map = state ? mapOf(state) : null;
      const area = state ? areaOf(state) : null;
      if (!state || !t || !map || !area || !t.bosses || t.bosses.length === 0) return null;
      const def = BOSSES[t.bosses[0]!.boss]!;
      return {
        boss: def.id,
        pref: def.pref,
        den: [...denOf(map, def)] as [number, number],
        radius: def.radius,
        bodies: t.bosses.map((b) => ({ body: b.body, state: b.state, hp: b.hp, maxHp: b.maxHp, phase: b.phase, enraged: b.enraged === true, pos: [...b.pos] as [number, number, number], yaw: b.yaw })),
        shots: t.bossShots?.length ?? 0,
      };
    },
    hurtBoss(share) {
      const area = state ? areaOf(state) : null;
      if (!state || !area) return false;
      return debugHurtBoss(state, area, { dt: 0, input: emptyInputFrame(), emit: (e) => sim.events.emit(e), prevEvents: [], grid, warn: (m) => console.warn(m) }, share);
    },
    bossPart(body, part) {
      const b = state?.tactical?.bosses?.find((x) => x.body === body);
      return b ? partWorld(b, part) : null;
    },
    bossView(dist) {
      const t = state?.tactical;
      const map = state ? mapOf(state) : null;
      if (!state || !t?.bosses?.length || !map) return false;
      const def = BOSSES[t.bosses[0]!.boss]!;
      const den = denOf(map, def);
      const b = t.bosses.find((x) => x.state !== 'down') ?? t.bosses[0]!;
      const aimY = b.pos[1] + def.bodies[b.body]!.height * 0.55;
      const n = Math.floor(map.size / TACTICAL.tile);
      for (const r of [dist, dist * 0.8, dist * 1.25, dist * 0.6]) {
        for (let k = 0; k < 48; k++) {
          const a = (k / 48) * Math.PI * 2;
          const x = b.pos[0] + Math.sin(a) * r;
          const z = b.pos[2] + Math.cos(a) * r;
          if (Math.hypot(x - den[0], z - den[1]) > def.radius - 12 || x < 8 || z < 8 || x > map.size - 8 || z > map.size - 8) continue;
          const tx = Math.floor(x / TACTICAL.tile);
          const tz = Math.floor(z / TACTICAL.tile);
          if (!map.walk[tz * n + tx]) continue;
          const y = heightAt(map, x, z) + 1.6;
          // Five rays (the middle, its sides, low and high): one alone can slip through the windows of a building.
          const h = def.bodies[b.body]!.height;
          const side = Math.min(2, h * 0.3);
          const ux = Math.cos(a);
          const uz = -Math.sin(a);
          const marks: [number, number, number][] = [[0, 0.55, 0], [side, 0.5, 0], [-side, 0.5, 0], [0, 0.2, 0], [0, 0.85, 0]];
          const clear = marks.every(([o, k]) => {
            const tgt: [number, number, number] = [b.pos[0] + ux * o, b.pos[1] + h * k, b.pos[2] + uz * o];
            const to: [number, number, number] = [tgt[0] - x, tgt[1] - y, tgt[2] - z];
            const len = Math.hypot(to[0], to[1], to[2]);
            const hit = raycastWorld(map, [x, y, z], to, len);
            return !(hit && hit.dist < len - 4) && !sightBlocked(map, [x, y, z], tgt);
          });
          if (!clear) continue;
          window.__game!.debug.clearZombies(x, z, 25);
          window.__game!.debug.teleport(x, z, Math.atan2(-(b.pos[0] - x), -(b.pos[2] - z)), Math.atan2(aimY - y, r));
          return true;
        }
      }
      return false;
    },
    passDays(n) {
      if (state) state.flags.skipMinutes = Math.round(n * 1440);
    },
    prefSweep(pref) {
      if (!state || !grid) return null;
      const cells = prefCells(grid, pref);
      const info = sweepInfo(state, grid, pref);
      return {
        cells: [...cells],
        z: cells.map((id) => state!.world.cells.Z[id] ?? 0),
        intel: cells.map((id) => state!.world.cells.intel[id] ?? 0),
        beaten: isBeaten(state, pref),
        cleared: info?.cleared ?? 0,
        total: cells.length,
        conquered: info?.conquered ?? false,
      };
    },
    hideout(n = 1) {
      const t = state?.tactical;
      if (!state || !t) return;
      const p = state.player.pos;
      state.world.cells.H[t.cell] = Math.max(state.world.cells.H[t.cell] ?? 0, n + 5);
      t.hideouts = Array.from({ length: n }, () => ({ spot: -1, pos: [p[0] + 1, p[2] + 1] as [number, number], met: false }));
    },
    setClock(hour) {
      if (!state) return;
      state.time.minute = Math.floor(hour * 60) % 1440;
      state.time.sub = 0;
    },
    setInput(next) {
      debugInput = next ? { ...debugInput, ...next } : null;
    },
    openRange(noSway = false) {
      openRange();
      if (state && noSway) state.flags.noSway = true;
    },
    openYard(big = false, region = 'hokkaido') {
      openRange(big === 4 ? 4 : big === 3 ? 3 : big ? 2 : true, Math.max(0, landmarkYardOf(region)));
    },
    beds() {
      return state ? bedSpots(state).map((b) => ({ pos: b.pos, at: b.at })) : [];
    },
    enterables() {
      const map = state ? mapOf(state) : null;
      return (map?.placements ?? []).map((p, i) => ({ i, def: p.def, x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, base: p.base, rot: p.rot }));
    },
    enterable(i) {
      const map = state ? mapOf(state) : null;
      const p = map?.placements[i];
      return p ? detailOf(p) : null;
    },
    enterableStage(i) {
      const map = state ? mapOf(state) : null;
      return map ? enterableStageOf(map, i) : -1;
    },
    pathTo(x, y, z) {
      const map = state ? mapOf(state) : null;
      return state && map ? indoorPath(map, state.player.pos, [x, y, z], TACTICAL.player.radius) : null;
    },
    placeZombie(x, z, kind = 'walker', chase = false) {
      const area = state ? areaOf(state) : null;
      if (!state || !area) return -1;
      const zb = addZombie(state, area, kind, x, z, 0);
      if (!zb) return -1;
      if (chase) {
        zb.state = 'chase';
        zb.target = 'player';
        zb.goal = [state.player.pos[0], state.player.pos[2]];
      }
      return zb.id;
    },
    enterableStages(reset = false) {
      return { ...enterableStats(), maxMs: enterableUpgradeMaxMs(reset) };
    },
    spawnZombies(n, radius = 60, kind) {
      const area = state ? areaOf(state) : null;
      if (!state || !area) return 0;
      const kinds: ZombieKind[] = ['walker', 'walker', 'walker', 'runner', 'walker', 'brute', 'walker', 'crawler'];
      let added = 0;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = radius * (0.6 + 0.4 * ((i * 7919) % 13) / 13);
        const x = Math.min(1016, Math.max(8, state.player.pos[0] + Math.cos(a) * r));
        const z = Math.min(1016, Math.max(8, state.player.pos[2] + Math.sin(a) * r));
        if (addZombie(state, area, kind ?? kinds[i % kinds.length]!, x, z, a)) added++;
      }
      return added;
    },
    addSurvivors(n, job = 'idle') {
      if (!state || !grid) return [];
      const land = grid.cells[state.player.cell]?.land ?? 'rural';
      const ids: number[] = [];
      for (let i = 0; i < n; i++) {
        const s = generateSurvivor(state, land, stream(state, 'debug.people'));
        s.job = job;
        s.pos = arrivalPos(state);
        state.colony.survivors.push(s);
        ids.push(s.id);
      }
      return ids;
    },
    addCandidates(n) {
      if (!state || !grid) return [];
      const land = grid.cells[state.player.cell]?.land ?? 'rural';
      const ids: number[] = [];
      for (let i = 0; i < n; i++) {
        const s = generateSurvivor(state, land, stream(state, 'debug.people'));
        s.fromCell = state.player.cell;
        s.waitsUntilDay = state.time.day + 3;
        state.colony.candidates.push(s);
        ids.push(s.id);
      }
      return ids;
    },
    build(def, tx, ty, rot = 0) {
      return state ? buildNow(state, def, tx, ty, rot).id : -1;
    },
    horde(size, dir = 0) {
      if (!state || state.world.homeCell === null) return;
      state.world.cells.Z[state.world.homeCell] = Math.max(state.world.cells.Z[state.world.homeCell] ?? 0, size + 20);
      state.world.pendingHorde = { arrivesDay: state.time.day, arrivesMinute: state.time.minute, size, dir, warned: true };
    },
    grantTech(ids) {
      if (!state) return [];
      grantTech(state, ids === 'all' ? ALL_TECH_IDS : ids, (e) => sim.events.emit(e));
      return [...state.research.done];
    },
    research(points) {
      if (!state) return;
      state.colony.work.research += points;
      researchHour(state, (e) => sim.events.emit(e), grid);
    },
    fulfilVictory(goal = 'F9', capitol = true) {
      if (state && grid) debugFulfilVictory(state, grid, goal, capitol);
    },
    view: commandView,
    noInput: emptyInputFrame(),
    audioRunning: () => audio.running(),
    audioStatus: () => audio.status(),
    audioTest: () => audio.test(),
    uiPaintMs(n = 20) {
      if (!state) return 0;
      const t0 = performance.now();
      for (let i = 0; i < n; i++) ui.sync(state);
      return (performance.now() - t0) / n;
    },
    give(res, amount) {
      if (state) state.colony.stock[res] += amount;
    },
    vehicles: (show?: boolean) => {
      if (show !== undefined) showVehicles(show);
      return vehiclesDrawn();
    },
    partner: () => ({ ...partnerRenderer.info(), mood: partnerMood(state) }),
    partnerStage(stage, face) {
      partnerRenderer.stage(stage);
      if (face !== undefined) stagePartnerFace(face);
    },
    renderInfo: () => ({ calls: renderer.ctx.renderer.info.render.calls, triangles: renderer.ctx.renderer.info.render.triangles, cpuMs, frames, buildMs: worldBuildMs(), pending: worldPending(), inputMs }),
  },
};

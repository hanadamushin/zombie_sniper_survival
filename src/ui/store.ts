// What the UI needs from the rest of the app. The UI only reads GameState and talks back through
// `actions` (which dispatch Commands or call the session functions in main.ts).

import type { Command } from '../core/commands.ts';
import type { SaveMeta, SlotId } from '../core/save.ts';
import type { CellId, Difficulty, GameState, StaticGrid } from '../core/types.ts';
import type { ScenarioData } from '../sim/world/scenario.ts';
import type { StartCandidate } from '../sim/world/start.ts';
import type { NetView } from '../net/index.ts';

export interface UiActions {
  dispatch(cmd: Command): void;
  /** Prepare a new world and show the opening. Resolves false when the map data cannot be loaded. */
  newGame(difficulty: Difficulty): Promise<boolean>;
  /** Start the prepared game on the chosen cell (opening screen). */
  chooseStart(cell: CellId): void;
  /** Leave the opening and go back to the title. */
  cancelIntro(): void;
  /** Load a slot and start playing. Resolves false when the slot is missing or broken. */
  loadSlot(slot: SlotId): Promise<boolean>;
  saveSlot(slot: SlotId): Promise<boolean>;
  listSaves(): Promise<SaveMeta[]>;
  quitToTitle(): void;
  /** Open the firing range (07b). A running game is put aside and comes back with leaveRange(). */
  openRange(): void;
  /** Leave the firing range: back to the game it was opened from, or to the title. */
  leaveRange(): void;
  toggleMode(target: 'command' | 'world' | 'menu'): void;
  /** Sound (08): play a test sound (also starts the audio), and read whether it is running. */
  audioTest?(): void;
  audioState?(): string;
  togglePause(): void;
  /** MP1: the multiplayer screens (absent: no multiplayer in this build / tests). */
  mp?: MpActions;
}

/** MP1: rooms and the lobby (src/net). */
export interface MpActions {
  open(): void;
  close(): void;
  create(name: string): void;
  join(code: string, name: string): void;
  ready(on: boolean): void;
  start(difficulty: Difficulty): void;
  /** Leave the room (back to the title). */
  leave(): void;
  /** MP4: the multiplayer save of this browser (null: none). */
  saved(): Promise<SaveMeta | null>;
  /** MP4: make a room that continues the multiplayer save. */
  resume(name: string, meta: SaveMeta): void;
}

/** The opening shown between "new game" and the first tick. */
export interface IntroData {
  scenario: ScenarioData;
  candidates: StartCandidate[];
}

export interface UiSnapshot {
  /** Static map (null until loaded). */
  grid: StaticGrid | null;
  intro: IntroData | null;
  /** null => title screen. The object is mutated in place by the sim; re-render on `rev`. */
  state: GameState | null;
  /** Bumped by ui.sync() (10 Hz) and on screen changes. */
  rev: number;
  fps: number;
  drawCalls: number;
  /** MP1: the multiplayer room as seen from here (null: single-player). */
  net: NetView | null;
}

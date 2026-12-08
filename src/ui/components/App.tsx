import type { UiActions, UiSnapshot } from '../store.ts';
import { Intro } from '../world/Intro.tsx';
import { Hud } from './Hud.tsx';
import { areaPending } from '../../sim/tactical/area.ts';
import { AreaLoading, CommandLayer, DefeatOverlay, EndingOverlay, MenuOverlay, TacticalLayer, WorldLayer } from './modes.tsx';
import { TitleScreen } from './TitleScreen.tsx';
import { MpProposal, MpStatus, MultiplayerScreen } from './Multiplayer.tsx';
import { Services, type UiServices } from './common.tsx';
import { PadOverlay } from './PadOverlay.tsx';
import { PartnerDialog, SleepOverlay } from './Rest.tsx';

export function App(props: { snap: UiSnapshot; actions: UiActions; services: UiServices }) {
  return (
    <>
      <Screen {...props} />
      <PadOverlay />
    </>
  );
}

function Screen({ snap, actions, services }: { snap: UiSnapshot; actions: UiActions; services: UiServices }) {
  const state = snap.state;
  if (!state) {
    if (snap.intro && snap.grid) return <Intro intro={snap.intro} grid={snap.grid} actions={actions} />;
    if (snap.net && actions.mp) return <MultiplayerScreen net={snap.net} actions={actions.mp} />;
    return <TitleScreen actions={actions} />;
  }
  const props = { state, actions, grid: snap.grid };
  const scoped = state.mode === 'tactical' && state.player.aim.scopeT > 0.5;
  return (
    <Services.Provider value={services}>
      <div class="game-ui" data-mode={state.mode} data-scoped={scoped}>
        {state.mode === 'tactical' && <TacticalLayer {...props} />}
        {state.mode === 'command' && <CommandLayer {...props} />}
        {state.mode === 'world' && <WorldLayer {...props} pins={snap.net?.pins} />}
        <SleepOverlay state={state} />
        <Hud state={state} fps={snap.fps} drawCalls={snap.drawCalls} actions={actions} />
        {state.mode === 'tactical' && <PartnerDialog state={state} dispatch={actions.dispatch} />}
        {state.mode === 'menu' && <MenuOverlay {...props} />}
        {state.flags.defeat && state.mode !== 'menu' && <DefeatOverlay {...props} />}
        {state.research.victory && !state.flags.endingSeen && !state.flags.defeat && state.mode !== 'menu' && <EndingOverlay {...props} />}
        {state.mode !== 'world' && areaPending(state, snap.grid) && <AreaLoading />}
        {snap.net && actions.mp && <MpStatus net={snap.net} actions={actions.mp} mode={state.mode} />}
        {state.mp?.proposal && <MpProposal state={state} grid={snap.grid} dispatch={actions.dispatch} />}
      </div>
    </Services.Provider>
  );
}

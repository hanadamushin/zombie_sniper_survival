// I1: the settings' table of bindings — keyboard / mouse and gamepad, two per action. A cell is
// picked with a click (or the pad's A) and takes the next key / button; what the same input did
// elsewhere is taken off and named. Taking the last binding off a required action (shoot, move,
// scope, talk, menu …) asks before saving. Saved with the other settings (localStorage).

import { useEffect, useRef, useState } from 'preact/hooks';
import {
  ACTIONS, assignBinding, defaultKeyBinds, defaultPadBinds, missingRequired, swapAB,
  type ActionDef, type Device, type KeyBinds, type PadAction, type PadBinds, type Removed, type Slots,
} from '../../input/bindings.ts';
import { abandonCapture, beginCapture, type CaptureRequest } from '../../input/capture.ts';
import { bumpPadView, onPadView, padView } from '../../input/device.ts';
import { bindingLabel, stickLabel } from '../../input/labels.ts';
import { settings, SETTINGS_LIMITS, updateSettings } from '../../settings.ts';
import { t, type TextKey } from '../i18n/ja.ts';

type Binds = Record<string, Slots>;

function current(device: Device): Binds {
  return (device === 'kbm' ? settings.keyBinds : settings.padBinds) as Binds;
}

function save(device: Device, binds: Binds): void {
  if (device === 'kbm') updateSettings({ keyBinds: binds as KeyBinds });
  else updateSettings({ padBinds: binds as PadBinds });
  bumpPadView(); // the hints and the controls list name the new keys
}

const actionName = (a: PadAction): string => t(`bind.${a}` as TextKey);

function cellLabel(device: Device, d: ActionDef, input: string | null): string {
  if (device === 'pad' && d.stick) return stickLabel(input, d.id === 'padMoveY' || d.id === 'padLookY');
  return bindingLabel(device, input);
}

/** The gamepad's feel: sensitivity, dead zone, scope button, inverting, rumble. */
function PadFeel({ refresh }: { refresh(): void }) {
  const set = (patch: Parameters<typeof updateSettings>[0]): void => {
    updateSettings(patch);
    bumpPadView();
    refresh();
  };
  const L = SETTINGS_LIMITS;
  const s = settings;
  const slider = (id: string, key: 'padSensX' | 'padSensY' | 'padDeadzone', fmt: (v: number) => string) => (
    <>
      <label for={id}>{t(`set.${key}` as TextKey)}</label>
      <div class="ctl">
        <input id={id} data-testid={id} type="range" min={L[key].min} max={L[key].max} step={L[key].step} value={s[key]} onInput={(e) => set({ [key]: Number((e.target as HTMLInputElement).value) })} />
        <output>{fmt(s[key])}</output>
      </div>
    </>
  );
  const check = (id: string, key: 'padInvertY' | 'padSwapSticks' | 'padVibration', label: TextKey) => (
    <>
      <label for={id}>{t(label)}</label>
      <div class="ctl"><input id={id} type="checkbox" data-testid={id} checked={s[key]} onChange={(e) => set({ [key]: (e.target as HTMLInputElement).checked })} /></div>
    </>
  );
  return (
    <div class="settings bind-feel">
      {slider('set-pad-sensx', 'padSensX', (v) => `×${v.toFixed(2)}`)}
      {slider('set-pad-sensy', 'padSensY', (v) => `×${v.toFixed(2)}`)}
      {slider('set-pad-deadzone', 'padDeadzone', (v) => `${Math.round(v * 100)}%`)}
      <label>{t('set.padScope')}</label>
      <div class="ctl" role="group">
        {(['hold', 'toggle'] as const).map((m) => (
          <button key={m} class={s.padScopeMode === m ? 'chip active' : 'chip'} data-testid={`set-pad-scope-${m}`} onClick={() => set({ padScopeMode: m })}>{t(`set.scope.${m}` as TextKey)}</button>
        ))}
      </div>
      {check('set-pad-invert', 'padInvertY', 'bind.invertY')}
      {check('set-pad-swap', 'padSwapSticks', 'bind.swapSticks')}
      {check('set-pad-vibration', 'padVibration', 'set.padVibration')}
    </div>
  );
}

export function BindingsPanel() {
  const [device, setDevice] = useState<Device>(padView.device);
  const [, force] = useState(0);
  const refresh = (): void => force((n) => n + 1);
  const [waiting, setWaiting] = useState<{ action: PadAction; slot: 0 | 1 } | null>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<{ device: Device; binds: Binds; missing: PadAction[]; removed: Removed[] } | null>(null);
  const req = useRef<CaptureRequest | null>(null);

  useEffect(() => onPadView(refresh), []);
  useEffect(() => () => {
    if (req.current) abandonCapture(req.current);
  }, []);

  const removedText = (removed: Removed[]): string => removed.map((r) => t('bind.removed', { action: actionName(r.action), input: bindingLabel(device, r.input) })).join(' ／ ');

  const apply = (dev: Device, action: PadAction, slot: 0 | 1, input: string | null): void => {
    const before = current(dev);
    const { binds, removed } = assignBinding(before, dev, action, slot, input);
    const missingBefore = missingRequired(before, dev);
    const missing = missingRequired(binds, dev).filter((a) => !missingBefore.includes(a));
    const note = input === null ? t('bind.cleared', { action: actionName(action), slot: slot + 1 }) : removedText(removed);
    if (missing.length > 0) {
      setPending({ device: dev, binds, missing, removed });
      setMessage(note);
      return;
    }
    save(dev, binds);
    setMessage(note);
  };

  const pick = (action: PadAction, slot: 0 | 1): void => {
    if (pending) return;
    const dev = device;
    const r: CaptureRequest = {
      device: dev,
      action,
      slot,
      done: (o) => {
        if (req.current === r) req.current = null;
        setWaiting(null);
        if (o.kind === 'cancel') return;
        apply(dev, action, slot, o.kind === 'set' ? o.input : null);
      },
    };
    req.current = r;
    setMessage('');
    setWaiting({ action, slot });
    beginCapture(r);
  };

  const reset = (): void => {
    save(device, (device === 'kbm' ? defaultKeyBinds() : defaultPadBinds()) as Binds);
    setPending(null);
    setMessage(t('bind.resetDone'));
  };

  const binds = current(device);
  const rows = ACTIONS.filter((d) => (device === 'kbm' ? d.kbd : d.pad));
  let group = '';
  const waitText = (d: ActionDef): string => {
    if (device === 'kbm') return t('bind.waitingKey');
    if (!d.stick) return t('bind.waitingPad');
    const dir = d.id === 'padMoveY' ? 'forward' : d.id === 'padLookY' ? 'up' : 'right';
    return t('bind.waitingStick', { dir: t(`bind.dir.${dir}` as TextKey) });
  };

  return (
    <div class="bindings" data-testid="bindings" data-device={device}>
      <div class="row" role="group">
        {(['kbm', 'pad'] as const).map((d) => (
          <button key={d} class={d === device ? 'chip active' : 'chip'} data-testid={`bind-dev-${d}`} onClick={() => { setDevice(d); setMessage(''); }}>{t(`bind.${d}` as TextKey)}</button>
        ))}
      </div>
      {device === 'pad' && (
        <>
          <p class="note" data-testid="bind-pad-status">
            {padView.connected ? t('bind.padName', { name: padView.name, mapping: t(padView.standard ? 'bind.mapping.standard' : 'bind.mapping.other') }) : t('bind.noPad')}
          </p>
          <PadFeel refresh={refresh} />
        </>
      )}
      <p class="note">{device === 'kbm' ? t('bind.captureNoteKbm') : t('bind.captureNote', { menu: bindingLabel('pad', settings.padBinds.menu[0]) })}</p>
      <table class="bind-table" data-testid={`bind-table-${device}`}>
        <thead>
          <tr><th>{t('bind.col.action')}</th><th>{t('bind.col.1')}</th><th>{t('bind.col.2')}</th></tr>
        </thead>
        <tbody>
          {rows.map((d) => {
            const head = d.group !== group ? (group = d.group) : null;
            const slots = (pending?.device === device ? pending.binds : binds)[d.id] ?? [null, null];
            return [
              head && <tr key={`g-${head}`} class="bind-group"><th colSpan={3}>{t(`bind.group.${head}` as TextKey)}</th></tr>,
              <tr key={d.id} data-action={d.id}>
                <td>{actionName(d.id)}</td>
                {([0, 1] as const).map((slot) => {
                  if (slot === 1 && d.stick) return <td key={slot} class="bind-na">—</td>;
                  const w = waiting?.action === d.id && waiting.slot === slot;
                  return (
                    <td key={slot}>
                      <button
                        class={w ? 'bind-cell waiting' : slots[slot] ? 'bind-cell' : 'bind-cell empty'}
                        data-testid={`bind-${device}-${d.id}-${slot}`}
                        data-input={slots[slot] ?? ''}
                        onClick={() => pick(d.id, slot)}
                      >
                        {w ? waitText(d) : cellLabel(device, d, slots[slot])}
                      </button>
                    </td>
                  );
                })}
              </tr>,
            ];
          })}
        </tbody>
      </table>
      {(pending || message) && (
        <div class="bind-foot">
          {pending && (
            <div class="bind-warning" data-testid="bind-warning" role="alert">
              <span>{t('bind.missing', { list: pending.missing.map(actionName).join('、') })}</span>
              <div class="row">
                <button class="primary" data-testid="bind-save-anyway" onClick={() => { save(pending.device, pending.binds); setPending(null); }}>{t('bind.saveAnyway')}</button>
                <button data-testid="bind-undo" onClick={() => { setPending(null); setMessage(''); }}>{t('bind.undo')}</button>
              </div>
            </div>
          )}
          <p class="status" data-testid="bind-message" aria-live="polite">{message}</p>
        </div>
      )}
      <div class="row">
        <button data-testid={`bind-reset-${device}`} onClick={reset}>{t('bind.reset')}</button>
        {device === 'pad' && (
          <button data-testid="bind-swap-ab" onClick={() => { save('pad', swapAB(settings.padBinds) as Binds); setPending(null); setMessage(t('bind.swapABDone')); }}>{t('bind.swapAB')}</button>
        )}
      </div>
    </div>
  );
}

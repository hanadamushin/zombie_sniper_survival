// I1: the gamepad's bits on top of every screen — "controller connected / disconnected" at the top,
// and, while the modifier (RB) is held in the tactical view, what each button does with it.

import { useEffect, useState } from 'preact/hooks';
import { ACTIONS, type PadAction } from '../../input/bindings.ts';
import { padView } from '../../input/device.ts';
import { bindingLabel } from '../../input/labels.ts';
import { parsePadInput } from '../../input/pad.ts';
import { INPUT } from '../../data/input.ts';
import { settings } from '../../settings.ts';
import { t, type TextKey } from '../i18n/ja.ts';

function Notice() {
  const n = padView.notice;
  const [, force] = useState(0);
  const left = n ? INPUT.pad.noticeMs - (performance.now() - n.at) : 0;
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => force((x) => x + 1), left + 20);
    return () => window.clearTimeout(id);
  }, [n?.at, left > 0]);
  if (!n || left <= 0) return null;
  return (
    <div class="pad-notice" data-testid="pad-notice" data-kind={n.kind} role="status">
      {t(n.kind === 'connected' ? 'pad.connected' : 'pad.disconnected')}
    </div>
  );
}

/** What the modifier does: every `m:` binding, by the button pressed with it. */
function ModifierRef() {
  const rows: { input: string; action: PadAction }[] = [];
  for (const d of ACTIONS) {
    if (!d.pad || d.ctx === 'ui') continue;
    for (const s of settings.padBinds[d.id]) {
      if (s && parsePadInput(s)?.mod) rows.push({ input: s, action: d.id });
    }
  }
  if (rows.length === 0) return null;
  return (
    <div class="pad-modref" data-testid="pad-modref">
      <b>{t('pad.modTitle', { m: bindingLabel('pad', settings.padBinds.modifier[0]) })}</b>
      <ul>
        {rows.map((r) => (
          <li key={r.input + r.action}><kbd>{bindingLabel('pad', r.input.replace(/^m:/, ''))}</kbd> {t(`bind.${r.action}` as TextKey)}</li>
        ))}
      </ul>
    </div>
  );
}

export function PadOverlay() {
  return (
    <>
      <Notice />
      {padView.modifier && <ModifierRef />}
    </>
  );
}

// I1: the gamepad's cursor for the screens that are made for the mouse (title, lobby, command
// view, strategic map, menu). It moves a drawn arrow and sends the page the same pointer / mouse
// events a mouse would (so the map's drag and the build tools work), clicks buttons, focuses text
// fields (typing stays on the keyboard), scrolls panels and pans the maps (`padpan` event).

import { INPUT } from '../data/input.ts';

const CLICKABLE = 'button, a, input, select, textarea, label, summary, [role="button"], [role="tab"], [tabindex]';

export interface PadCursor {
  readonly x: number;
  readonly y: number;
  /** Show or hide the arrow (hidden when the mouse moves or the tactical view is played). */
  show(on: boolean): void;
  readonly visible: boolean;
  move(dx: number, dy: number): void;
  down(): void;
  up(): void;
  /** Scroll the panel under the cursor, or pan the map / ground under it. */
  scroll(dx: number, dy: number): void;
  /** A wheel turn at the cursor (the maps zoom). */
  wheel(deltaY: number): void;
  /** Next / previous tab of the first tab bar on the screen. */
  tab(step: 1 | -1): void;
  /** The element under the cursor (null when hidden). */
  target(): Element | null;
  /** B: close the drop-down's choices (true: nothing else to do), or leave a text field (then Esc). */
  back(): boolean;
  dispose(): void;
}

function scrollable(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const cs = getComputedStyle(el);
  const y = (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1;
  const x = (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1;
  return x || y;
}

function visibleEl(el: Element): boolean {
  return el instanceof HTMLElement && el.offsetParent !== null;
}

export function createPadCursor(): PadCursor {
  const el = document.createElement('div');
  el.className = 'pad-cursor';
  el.dataset.testid = 'pad-cursor';
  el.setAttribute('aria-hidden', 'true');
  el.hidden = true;
  document.body.appendChild(el);

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let visible = false;
  let pressed: { target: Element; x: number; y: number; moved: boolean; t: number } | null = null;
  let hovered: Element | null = null;

  // A drop-down (<select>) cannot be opened from script: its choices are shown as a list of buttons
  // next to the cursor instead; A on one picks it (input + change, as the mouse would), B closes.
  let choices: HTMLElement | null = null;
  const closeChoices = (): void => {
    choices?.remove();
    choices = null;
  };
  const openChoices = (select: HTMLSelectElement): void => {
    closeChoices();
    const box = document.createElement('div');
    box.className = 'pad-choices';
    box.dataset.testid = 'pad-choices';
    box.setAttribute('role', 'listbox');
    for (const opt of [...select.options]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt.textContent;
      b.dataset.testid = `pad-choice-${opt.value}`;
      b.disabled = opt.disabled;
      if (opt.value === select.value) b.classList.add('active');
      b.addEventListener('click', () => {
        closeChoices();
        if (select.value === opt.value) return;
        select.value = opt.value;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      box.appendChild(b);
    }
    document.body.appendChild(box);
    // Next to the select, kept on the screen; the cursor goes to the current choice.
    const r = select.getBoundingClientRect();
    const w = box.offsetWidth, h = box.offsetHeight;
    const left = Math.max(4, Math.min(window.innerWidth - w - 4, r.left));
    const top = r.bottom + h + 4 <= window.innerHeight ? r.bottom + 2 : Math.max(4, r.top - h - 2);
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    const cur = box.querySelector<HTMLElement>('.active') ?? box.querySelector<HTMLElement>('button');
    if (cur) {
      const c = cur.getBoundingClientRect();
      x = c.left + Math.min(24, c.width / 2);
      y = c.top + c.height / 2;
      place();
      hover();
    }
    choices = box;
  };

  const place = (): void => {
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  place();

  const at = (): Element | null => document.elementFromPoint(x, y);

  const pointer = (type: string, target: Element, buttons: number, button = 0): void => {
    const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, screenX: x, screenY: y, button, buttons, view: window };
    target.dispatchEvent(new PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    const mouse = type.replace('pointer', 'mouse');
    if (mouse !== type && (mouse === 'mousedown' || mouse === 'mouseup' || mouse === 'mousemove')) target.dispatchEvent(new MouseEvent(mouse, init));
  };

  const hover = (): void => {
    const t = visible ? at() : null;
    const h = t?.closest(CLICKABLE) ?? null;
    if (h === hovered) return;
    hovered?.classList.remove('pad-hover');
    hovered = h;
    hovered?.classList.add('pad-hover');
  };

  return {
    get x() {
      return x;
    },
    get y() {
      return y;
    },
    get visible() {
      return visible;
    },
    show(on) {
      if (on === visible) return;
      visible = on;
      el.hidden = !on;
      if (!on) closeChoices();
      if (!on && pressed) {
        pointer('pointerup', pressed.target, 0);
        pressed = null;
      }
      hover();
    },
    move(dx, dy) {
      if (dx === 0 && dy === 0) return;
      // Playtest (real pad): a thumb still on the stick while pressing A nudged the cursor, so the
      // press turned into a drag and the map picked nothing. The cursor stays put for a moment after
      // A goes down; holding A longer still drags (the map pans, the build tools draw).
      if (pressed && performance.now() - pressed.t < INPUT.pad.clickStillMs) return;
      x = Math.min(window.innerWidth - 2, Math.max(0, x + dx));
      y = Math.min(window.innerHeight - 2, Math.max(0, y + dy));
      place();
      const t = at();
      if (pressed) {
        if (Math.hypot(x - pressed.x, y - pressed.y) > 6) pressed.moved = true;
        // A drag keeps talking to where it started (the map captures the pointer the same way).
        pointer('pointermove', pressed.target, 1);
      } else if (t) pointer('pointermove', t, 0, -1);
      hover();
    },
    down() {
      const t = at();
      if (!t) return;
      pressed = { target: t, x, y, moved: false, t: performance.now() };
      pointer('pointerdown', t, 1);
    },
    up() {
      const p = pressed;
      pressed = null;
      if (!p) return;
      pointer('pointerup', p.target, 0);
      if (p.moved) return;
      const t = at();
      if (!t || !(t === p.target || p.target.contains(t) || t.contains(p.target))) return;
      // A press anywhere but on the open choices closes them.
      if (choices && !choices.contains(t)) {
        closeChoices();
        return;
      }
      const field = t.closest('input, textarea, select');
      if (field instanceof HTMLSelectElement) {
        if (!field.disabled) openChoices(field);
        return;
      }
      if (field instanceof HTMLInputElement && field.type === 'range') return;
      if (field instanceof HTMLElement && !(field instanceof HTMLInputElement && /^(checkbox|radio|button|submit)$/.test(field.type))) {
        field.focus(); // typing is done on the keyboard
        return;
      }
      const btn = t.closest('button');
      if (btn instanceof HTMLButtonElement && btn.disabled) return;
      if (t instanceof HTMLElement) t.click();
      else t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    },
    scroll(dx, dy) {
      if (dx === 0 && dy === 0) return;
      for (let e: Element | null = at(); e; e = e.parentElement) {
        if (e instanceof HTMLElement && e.dataset.padPan !== undefined) {
          e.dispatchEvent(new CustomEvent('padpan', { detail: { dx, dy } }));
          return;
        }
        if (scrollable(e)) {
          e.scrollBy(dx, dy);
          return;
        }
      }
      document.scrollingElement?.scrollBy(dx, dy);
    },
    wheel(deltaY) {
      const t = at();
      t?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY, deltaMode: 0 }));
    },
    tab(step) {
      const bar = [...document.querySelectorAll('[role="tablist"]')].find(visibleEl);
      if (!bar) return;
      const tabs = [...bar.querySelectorAll('button')].filter((b) => visibleEl(b) && !b.disabled && !b.classList.contains('icon-btn'));
      if (tabs.length === 0) return;
      const cur = tabs.findIndex((b) => b.classList.contains('active') || b.getAttribute('aria-selected') === 'true');
      const next = tabs[(cur + step + tabs.length) % tabs.length]!;
      next.click();
    },
    target() {
      return visible ? at() : null;
    },
    back() {
      if (choices) {
        closeChoices();
        return true;
      }
      const a = document.activeElement;
      if (a instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur();
      return false;
    },
    dispose() {
      closeChoices();
      hovered?.classList.remove('pad-hover');
      el.remove();
    },
  };
}

/** Step a range slider under the cursor (d-pad left / right on the settings). */
export function stepRange(target: Element | null, dir: 1 | -1): boolean {
  const input = target?.closest('input');
  if (!(input instanceof HTMLInputElement) || input.type !== 'range') return false;
  if (dir > 0) input.stepUp();
  else input.stepDown();
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

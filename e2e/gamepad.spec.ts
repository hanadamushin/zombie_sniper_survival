import { expect, test, type Browser, type Page } from '@playwright/test';

// I1: the gamepad. There is no real controller here: navigator.getGamepads is replaced by a fake
// Xbox 360 pad (`mapping: 'standard'`, or a DirectInput-like one with other numbers) whose buttons
// and axes the test sets. The game reads it once per frame; `__padReads` counts those reads so that
// a "tap" lasts exactly as long as the test means (frames are slow without a GPU).

type PadKind = 'standard' | 'shifted';

declare global {
  interface Window {
    __pad: { id: string; mapping: string; connected: boolean; index: number; timestamp: number; axes: number[]; buttons: { pressed: boolean; touched: boolean; value: number }[]; vibrationActuator: unknown };
    __padOn: boolean;
    __padReads: number;
    __rumbles: unknown[];
    /** Buttons to let go on the read after the one that first saw them down. */
    __padTaps: { b: number; seen: number | null }[];
  }
}

async function installPad(page: Page, kind: PadKind = 'standard'): Promise<void> {
  await page.addInitScript((k: PadKind) => {
    window.__rumbles = [];
    window.__padReads = 0;
    window.__padOn = true;
    window.__padTaps = [];
    window.__pad = {
      id: k === 'standard' ? 'Xbox 360 Controller (XInput STANDARD GAMEPAD)' : 'USB Gamepad (Vendor: 0079 Product: 0006)',
      mapping: k === 'standard' ? 'standard' : '',
      connected: true,
      index: 0,
      timestamp: 0,
      axes: k === 'standard' ? [0, 0, 0, 0] : [0, 0, 0, 0, 0, 0],
      buttons: Array.from({ length: k === 'standard' ? 17 : 13 }, () => ({ pressed: false, touched: false, value: 0 })),
      vibrationActuator: { playEffect: (_t: string, p: unknown) => { window.__rumbles.push(p); return Promise.resolve('complete'); } },
    };
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => {
        window.__padReads++;
        for (const t of [...window.__padTaps]) {
          if (t.seen === null) t.seen = window.__padReads;
          else {
            const x = window.__pad.buttons[t.b]!;
            x.pressed = false;
            x.touched = false;
            x.value = 0;
            window.__padTaps.splice(window.__padTaps.indexOf(t), 1);
          }
        }
        return [window.__padOn ? window.__pad : null, null, null, null];
      },
    });
  }, kind);
}

const reads = (page: Page): Promise<number> => page.evaluate(() => window.__padReads);
/** Wait until the game has read the pad `n` more times. */
async function frames(page: Page, n = 1): Promise<void> {
  const r = await reads(page);
  await page.waitForFunction((x) => window.__padReads >= x, r + n, { timeout: 30_000 });
}
async function button(page: Page, i: number, down: boolean): Promise<void> {
  await page.evaluate(([b, d]) => {
    const x = window.__pad.buttons[b as number]!;
    x.pressed = d as boolean;
    x.touched = d as boolean;
    x.value = d ? 1 : 0;
  }, [i, down] as const);
}
/** Press and let go on the very next frame (shorter than a long press however slow the frames are). */
async function tap(page: Page, i: number): Promise<void> {
  await page.evaluate((b) => {
    const x = window.__pad.buttons[b]!;
    x.pressed = true;
    x.touched = true;
    x.value = 1;
    window.__padTaps.push({ b, seen: null });
  }, i);
  await page.waitForFunction(() => window.__padTaps.length === 0, null, { timeout: 30_000 });
  await frames(page, 1);
}
async function axes(page: Page, values: Record<number, number>): Promise<void> {
  await page.evaluate((v) => {
    for (const [k, x] of Object.entries(v)) window.__pad.axes[Number(k)] = x;
  }, values);
}

/**
 * Steer the pad's cursor (left stick) into an element, one short push on one axis at a time.
 * The pixels a push moves depend on the frame time (software rendering varies a lot), so the gain
 * is learnt from how far the previous push actually went instead of assuming a 0.1 s frame.
 */
async function cursorTo(page: Page, testId: string): Promise<void> {
  const target = page.getByTestId(testId).first();
  await expect(target).toBeVisible();
  const where = (): Promise<[number, number]> =>
    page.evaluate(() => {
      const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(document.querySelector<HTMLElement>('.pad-cursor')?.style.transform ?? '');
      return (m ? [Number(m[1]), Number(m[2])] : [0, 0]) as [number, number];
    });
  let gain = 110; // px per unit of shaped stick, per push
  const trace: string[] = [];
  for (let i = 0; i < 120; i++) {
    const box = (await target.boundingBox())!;
    const at = await where();
    const dx = box.x + box.width / 2 - at[0], dy = box.y + box.height / 2 - at[1];
    const okX = Math.abs(dx) < Math.max(4, box.width / 2 - 4), okY = Math.abs(dy) < Math.max(4, box.height / 2 - 3);
    if (okX && okY) return;
    const axis = !okX && (okY || Math.abs(dx) >= Math.abs(dy)) ? 0 : 1;
    const d = axis === 0 ? dx : dy;
    const want = Math.min(1, (Math.abs(d) * 0.6) / gain); // shaped value: ((|v| - 0.15) / 0.85)^2
    const v = Math.sign(d) * Math.min(1, 0.16 + 0.85 * Math.sqrt(want));
    await axes(page, { [axis]: v });
    await frames(page, 1);
    await axes(page, { 0: 0, 1: 0 });
    await frames(page, 1);
    const after = await where();
    trace.push(`${at.map(Math.round)}→${after.map(Math.round)} box ${[box.x, box.y, box.width, box.height].map(Math.round)} v ${v.toFixed(2)}`);
    const moved = Math.abs(after[axis] - at[axis]);
    const shaped = Math.max(0, (Math.abs(v) - 0.15) / 0.85) ** 2;
    if (moved > 0.5 && shaped > 0.001) gain = Math.max(5, Math.min(20000, 0.5 * gain + 0.5 * (moved / shaped))); // a slow frame (no GPU) can move it far
  }
  throw new Error(`cursor did not reach ${testId}: ${trace.slice(-8).join(' | ')}`);
}
async function click(page: Page, testId: string): Promise<void> {
  await cursorTo(page, testId);
  await tap(page, 0); // A
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

const ready = (page: Page) => page.waitForFunction(() => window.__game?.map != null, null, { timeout: 90_000 });

/** A zombie 50 m away in the open middle of the base, the player aiming at its head (ui.spec's way). */
async function aimAtZombie(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    const p = s.player;
    s.flags.noSway = true;
    p.weapon.mag = Math.max(p.weapon.mag, 3);
    const mid = 512;
    g.debug.clearZombies(mid, mid, 200);
    const zid = g.debug.placeZombie(mid + 50, mid);
    g.debug.teleport(mid, mid, Math.PI / 2, 0);
    const z = s.tactical!.zombies.find((x) => x.id === zid)!;
    z.state = 'wander';
    z.t = 30;
    z.goal = [z.pos[0], z.pos[2]];
    const eye = [p.pos[0], p.pos[1] + p.eye, p.pos[2]] as const;
    const dx = z.pos[0] - eye[0], dz = z.pos[2] - eye[2], dy = z.pos[1] + 1.62 - eye[1];
    const d = Math.hypot(dx, dz);
    g.debug.teleport(p.pos[0], p.pos[2], Math.atan2(-dx, -dz), Math.atan2(dy, d));
  });
}

async function newGameWithMouse(page: Page, seed = 12): Promise<void> {
  await page.goto(`/?seed=${seed}&scenario=0&res=fixed`);
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await page.getByTestId('start-0').click();
  await ready(page);
  await expect(page.getByTestId('area-loading')).toBeHidden();
}

test('a whole round on the pad: title, walk, look, scope, shoot, talk, hire, speed, menu', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await installPad(page);
  await page.goto('/?seed=12&scenario=0&res=fixed');
  await expect(page.getByTestId('title-screen')).toBeVisible();

  // Connected: a notice at the top; touching the pad shows its cursor.
  await expect(page.getByTestId('pad-notice')).toHaveText('コントローラが接続されました');
  await page.screenshot({ path: 'test-results/i1-title-notice.png' });
  await axes(page, { 0: 0.5 });
  await frames(page, 2);
  await axes(page, { 0: 0 });
  await expect(page.getByTestId('pad-cursor')).toBeVisible();

  // The title, the opening and the start chosen with the cursor and A.
  await click(page, 'new-game');
  await expect(page.getByTestId('intro-skip')).toBeVisible({ timeout: 60_000 });
  await click(page, 'intro-skip');
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await click(page, 'start-0');
  await ready(page);
  await expect(page.getByTestId('area-loading')).toBeHidden();
  await frames(page, 2);
  await expect(page.getByTestId('pad-cursor')).toBeHidden(); // the tactical view: no cursor

  // The hints name the pad's controls (the device used last).
  const hint = page.getByTestId('hint-line');
  await expect(hint).toHaveAttribute('data-hint', 'move');
  await expect(hint).toContainText(/左スティックで歩/); // N1: the partner's line ("左スティックで歩いて来て")
  await page.screenshot({ path: 'test-results/i1-hint-pad.png' });

  // Walk with the left stick.
  const pos0 = await page.evaluate(() => [...window.__game!.state!.player.pos]);
  await axes(page, { 1: -1 });
  await page.waitForFunction((p) => {
    const q = window.__game!.state!.player.pos;
    return Math.hypot(q[0] - p[0]!, q[2] - p[2]!) > 1.5;
  }, pos0, { timeout: 60_000 });
  await axes(page, { 1: 0 });

  // Turn with the right stick: right is a smaller yaw, as with the mouse.
  const yaw0 = await page.evaluate(() => window.__game!.state!.player.yaw);
  await axes(page, { 2: 1 });
  await frames(page, 4);
  await axes(page, { 2: 0 });
  await frames(page, 1);
  const yaw1 = await page.evaluate(() => window.__game!.state!.player.yaw);
  const turned = Math.atan2(Math.sin(yaw0 - yaw1), Math.cos(yaw0 - yaw1));
  expect(turned).toBeGreaterThan(0.05);
  // A small tilt turns much less than a full one in the same time (the response curve).
  const small = await page.evaluate(() => window.__game!.state!.player.yaw);
  await axes(page, { 2: 0.3 });
  await frames(page, 4);
  await axes(page, { 2: 0 });
  await frames(page, 1);
  const small1 = await page.evaluate(() => window.__game!.state!.player.yaw);
  expect(Math.abs(Math.atan2(Math.sin(small - small1), Math.cos(small - small1)))).toBeLessThan(turned * 0.25);

  // RB held: the quick reference of the second bindings.
  await button(page, 5, true);
  await frames(page, 2);
  await expect(page.getByTestId('pad-modref')).toBeVisible();
  await expect(page.getByTestId('pad-modref')).toContainText('ナイフ');
  await page.screenshot({ path: 'test-results/i1-modifier.png' });
  await button(page, 5, false);
  await frames(page, 2);
  await expect(page.getByTestId('pad-modref')).toBeHidden();

  // LT: scope; RT: shoot. Until the zombie is down.
  for (let tries = 0; tries < 6; tries++) {
    await aimAtZombie(page);
    const shots = await page.evaluate(() => window.__game!.state!.player.stats.shots);
    await button(page, 6, true); // LT held
    await page.waitForFunction(() => window.__game!.state!.player.aim.scopeT >= 1, null, { timeout: 30_000 });
    await button(page, 7, true); // RT
    await page.waitForFunction((n) => window.__game!.state!.player.stats.shots > n, shots, { timeout: 30_000 });
    await button(page, 7, false);
    await page.waitForTimeout(3000);
    await button(page, 6, false);
    if (await page.evaluate(() => window.__game!.state!.player.stats.kills > 0)) break;
  }
  expect(await page.evaluate(() => window.__game!.state!.player.stats.kills)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__rumbles.length)).toBeGreaterThan(0); // the shot rumbled
  await frames(page, 2);
  expect(await page.evaluate(() => window.__game!.state!.player.scoped)).toBe(false); // LT let go

  // A: talk to somebody hiding (the same as E).
  await page.evaluate(() => {
    const g = window.__game!;
    const h = g.state!.tactical!.hideouts!.find((x) => !x.met)!;
    const spot = g.state!.tactical!.lootSpots.find((l) => l.id === h.spot);
    if (spot?.y !== undefined) g.debug.teleport(h.pos[0], h.pos[1], 0, 0, spot.y);
    else g.debug.teleport(h.pos[0] + 1.5, h.pos[1] + 1.5);
  });
  await frames(page, 2);
  await tap(page, 0);
  await page.waitForFunction(() => window.__game!.state!.colony.candidates.length > 0, null, { timeout: 20_000 });
  await expect(page.getByTestId('hud-hire-hint')).toContainText('Back（指揮）');

  // Back: the command view. The cursor and the tabs (RB) to hire.
  await page.evaluate(() => window.__game!.debug.give('ears', 60));
  await tap(page, 8);
  await expect(page.getByTestId('command-panel')).toBeVisible();
  await frames(page, 2);
  await expect(page.getByTestId('pad-cursor')).toBeVisible();
  for (let i = 0; i < 12 && !(await page.getByTestId('tab-hire').getAttribute('class'))?.includes('active'); i++) await tap(page, 5);
  await expect(page.getByTestId('tab-hire')).toHaveClass(/active/);
  await page.screenshot({ path: 'test-results/i1-command-cursor.png' });
  await cursorTo(page, 'candidate-row');
  const hireBtn = page.getByTestId('candidate-row').first().getByRole('button').first();
  await hireBtn.evaluate((b) => b.setAttribute('data-testid', 'i1-hire'));
  await click(page, 'i1-hire');
  await page.waitForFunction(() => window.__game!.state!.colony.survivors.filter((x) => !x.partner).length === 1, null, { timeout: 20_000 });

  // The d-pad: pause / x1 / x3 / x10.
  const speed = () => page.evaluate(() => window.__game!.state!.time.speed);
  expect(await speed()).toBe(0); // the command layer stops the clock (settings.pauseInCommand)
  await tap(page, 15);
  await expect.poll(speed).toBe(1);
  await tap(page, 15);
  await expect.poll(speed).toBe(3);
  await tap(page, 15);
  await expect.poll(speed).toBe(10);
  await tap(page, 14);
  await tap(page, 14);
  await tap(page, 14);
  await expect.poll(speed).toBe(0);
  await tap(page, 15);
  await expect.poll(speed).toBe(1);

  // Back held: the strategic map; Back: the tactical view again.
  await button(page, 8, true);
  await page.waitForFunction(() => window.__game!.state!.mode === 'world', null, { timeout: 20_000 });
  await button(page, 8, false);
  await frames(page, 2);
  await page.screenshot({ path: 'test-results/i1-world-cursor.png' });
  await tap(page, 8);
  await page.waitForFunction(() => window.__game!.state!.mode === 'tactical', null, { timeout: 20_000 });

  // Start: the menu; the controls list names the pad's buttons.
  await tap(page, 9);
  await expect(page.getByTestId('mode-menu')).toBeVisible();
  await expect(page.getByTestId('menu-help')).toContainText('射撃 … RT');
  await page.screenshot({ path: 'test-results/i1-menu-pad.png' });
  // B: back to the game (as Esc).
  await tap(page, 1);
  await expect(page.getByTestId('mode-menu')).toBeHidden();

  // The keyboard again: the texts follow at once.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mode-menu')).toBeVisible();
  await expect(page.getByTestId('menu-help')).toContainText('射撃 … 左クリック・F');
  await page.screenshot({ path: 'test-results/i1-menu-kbm.png' });

  // Unplugged: a notice.
  await page.evaluate(() => { window.__padOn = false; });
  await expect(page.getByTestId('pad-notice')).toHaveText('コントローラが外れました');
  expect(errors).toEqual([]);
});

test('rebinding: fire on A, kept after a reload, back to the defaults; a keyboard clash is named', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await installPad(page);
  await newGameWithMouse(page);

  const openBindings = async (): Promise<void> => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mode-menu')).toBeVisible();
    await page.getByTestId('menu-tab-settings').click();
    await expect(page.getByTestId('bindings')).toBeVisible();
  };
  await openBindings();
  await page.getByTestId('bind-dev-pad').click();
  await expect(page.getByTestId('bind-pad-status')).toContainText('標準の配置');
  await expect(page.getByTestId('bind-pad-fire-0')).toHaveText('RT');
  await page.getByTestId('bind-pad-fire-0').click();
  await expect(page.getByTestId('bind-pad-fire-0')).toContainText('ボタンを押してください');
  await frames(page, 2);
  await tap(page, 0); // A
  // A was "talk": it is taken off there, and that leaves talking without a binding: asked first.
  await expect(page.getByTestId('bind-warning')).toBeVisible();
  await expect(page.getByTestId('bind-warning')).toContainText('調べる・話す・拾う');
  await expect(page.getByTestId('bind-message')).toContainText('「調べる・話す・拾う」の A を外しました');
  await page.screenshot({ path: 'test-results/i1-bind-warning.png' });
  await page.getByTestId('bind-save-anyway').click();
  await expect(page.getByTestId('bind-pad-fire-0')).toHaveText('A');
  await expect(page.getByTestId('bind-pad-interact-0')).toHaveText('未設定');
  await expect(page.getByTestId('bind-pad-uiClick-0')).toHaveText('A'); // the cursor's A is another layer

  // Back to the game: RT no longer shoots, A does.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mode-menu')).toBeHidden();
  const shotsAfter = async (btn: number): Promise<number> => {
    const before = await page.evaluate(() => {
      const p = window.__game!.state!.player;
      p.weapon.mag = Math.max(p.weapon.mag, 3);
      return p.stats.shots;
    });
    await button(page, btn, true);
    await frames(page, 4);
    await button(page, btn, false);
    await frames(page, 2);
    await page.waitForTimeout(1500);
    return (await page.evaluate(() => window.__game!.state!.player.stats.shots)) - before;
  };
  await page.evaluate(() => window.__game!.debug.clearZombies(512, 512, 300));
  expect(await shotsAfter(7)).toBe(0);
  expect(await shotsAfter(0)).toBeGreaterThan(0);

  // Kept after a reload (localStorage).
  await page.reload();
  await expect(page.getByTestId('title-screen')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('zss.settings.v1')!).padBinds.fire[0])).toBe('b0');
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('start-0').click();
  await ready(page);
  await expect(page.getByTestId('area-loading')).toBeHidden();
  expect(await shotsAfter(0)).toBeGreaterThan(0);

  // Back to the defaults.
  await openBindings();
  await page.getByTestId('bind-dev-pad').click();
  await expect(page.getByTestId('bind-pad-fire-0')).toHaveText('A');
  await page.getByTestId('bind-reset-pad').click();
  await expect(page.getByTestId('bind-pad-fire-0')).toHaveText('RT');
  await expect(page.getByTestId('bind-pad-interact-0')).toHaveText('A');

  // Keyboard: "talk" from E to G takes G off the pin, and says so. Esc gives up a capture.
  await page.getByTestId('bind-dev-kbm').click();
  await page.getByTestId('bind-kbm-reload-0').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('bind-kbm-reload-0')).toHaveText('R');
  await expect(page.getByTestId('mode-menu')).toBeVisible(); // Esc only gave up the capture
  await page.getByTestId('bind-kbm-interact-0').click();
  await expect(page.getByTestId('bind-kbm-interact-0')).toContainText('キーかマウスのボタンを押してください');
  await page.keyboard.press('KeyG');
  await expect(page.getByTestId('bind-kbm-interact-0')).toHaveText('G');
  await expect(page.getByTestId('bind-kbm-pinHere-0')).toHaveText('未設定');
  await expect(page.getByTestId('bind-message')).toContainText('「ピン: ここ」の G を外しました');
  await expect(page.getByTestId('bind-warning')).toBeHidden(); // a pin is not required
  // The controls list follows the new key.
  await expect(page.getByTestId('settings')).toContainText('話す・探索 … G');
  // A mouse button can be a binding too.
  await page.getByTestId('bind-kbm-reload-1').click();
  await page.getByTestId('bind-kbm-reload-1').click({ button: 'middle' });
  await expect(page.getByTestId('bind-kbm-reload-1')).toHaveText('中クリック');
  await expect(page.getByTestId('mode-menu')).toBeVisible();

  // Narrow screen: the table still fits.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByTestId('bind-dev-pad').click();
  await page.getByTestId('bind-table-pad').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/i1-bindings-360.png' });
  const overflow = await page.evaluate(() => {
    const t = document.querySelector<HTMLElement>('[data-testid="bind-table-pad"]')!;
    const panel = t.closest<HTMLElement>('.menu-panel')!;
    return { table: t.getBoundingClientRect().right, panel: panel.getBoundingClientRect().right, scroll: panel.scrollWidth - panel.clientWidth };
  });
  expect(overflow.table).toBeLessThanOrEqual(overflow.panel + 0.5);
  expect(overflow.scroll).toBeLessThanOrEqual(0);
  await page.getByTestId('bind-dev-kbm').click();
  await page.getByTestId('bind-reset-kbm').click();
  await expect(page.getByTestId('bind-kbm-interact-0')).toHaveText('E');
  expect(errors).toEqual([]);
});

test('a pad without the standard mapping: bind the sticks and the trigger by their numbers, walk and shoot', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = trackErrors(page);
  // DirectInput-like: left stick on axes 1 / 2, right stick on 3 / 4, the right trigger is button 11.
  await installPad(page, 'shifted');
  await newGameWithMouse(page);
  await expect(page.getByTestId('pad-notice')).toBeVisible();

  await page.keyboard.press('Escape');
  await page.getByTestId('menu-tab-settings').click();
  await page.getByTestId('bind-dev-pad').click();
  await expect(page.getByTestId('bind-pad-status')).toContainText('標準ではない配置');
  await expect(page.getByTestId('bind-pad-fire-0')).toHaveText('ボタン 7'); // no A / RT names

  const stick = async (row: string, axis: number, value: number, label: string): Promise<void> => {
    await page.getByTestId(`bind-pad-${row}-0`).click();
    await expect(page.getByTestId(`bind-pad-${row}-0`)).toContainText('スティックを倒してください');
    await frames(page, 2);
    await axes(page, { [axis]: value });
    await expect(page.getByTestId(`bind-pad-${row}-0`)).toHaveText(label);
    await axes(page, { [axis]: 0 });
    await frames(page, 2);
  };
  await stick('padMoveX', 1, 1, '軸 1');
  await stick('padMoveY', 2, -1, '軸 2'); // pushed forward: negative is forward
  await stick('padLookX', 3, 1, '軸 3');
  await stick('padLookY', 4, -1, '軸 4');
  await page.getByTestId('bind-pad-fire-0').click();
  await frames(page, 2);
  await tap(page, 11);
  await expect(page.getByTestId('bind-pad-fire-0')).toHaveText('ボタン 11');
  await page.screenshot({ path: 'test-results/i1-bind-shifted.png' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mode-menu')).toBeHidden();

  // Walk forward on axis 2, turn on axis 3, shoot with button 11.
  const pos0 = await page.evaluate(() => [...window.__game!.state!.player.pos]);
  const yaw0 = await page.evaluate(() => window.__game!.state!.player.yaw);
  await axes(page, { 2: -1 });
  await page.waitForFunction((p) => {
    const q = window.__game!.state!.player.pos;
    return Math.hypot(q[0] - p[0]!, q[2] - p[2]!) > 1.5;
  }, pos0, { timeout: 60_000 });
  await axes(page, { 2: 0, 3: 1 });
  await frames(page, 3);
  await axes(page, { 3: 0 });
  expect(Math.abs(await page.evaluate(() => window.__game!.state!.player.yaw) - yaw0)).toBeGreaterThan(0.02);
  const shots = await page.evaluate(() => {
    const p = window.__game!.state!.player;
    p.weapon.mag = Math.max(p.weapon.mag, 3);
    return p.stats.shots;
  });
  await button(page, 11, true);
  await page.waitForFunction((n) => window.__game!.state!.player.stats.shots > n, shots, { timeout: 30_000 });
  await button(page, 11, false);
  expect(errors).toEqual([]);
});

async function mpPage(browser: Browser, pad: boolean): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  if (pad) await installPad(page);
  await page.goto('/?res=fixed&seed=4242');
  await expect(page.getByTestId('title-screen')).toBeVisible();
  return page;
}

test('multiplayer: the guest plays on a pad (walks, shoots); the host sees it', async ({ browser }) => {
  test.setTimeout(400_000);
  const host = await mpPage(browser, false);
  const guest = await mpPage(browser, true);
  const errors = [...trackErrors(host), ...trackErrors(guest)];
  await host.getByTestId('open-multiplayer').click();
  await host.getByTestId('mp-name').fill('ホスト');
  await host.getByTestId('mp-create').click();
  const code = (await host.getByTestId('mp-room-code').textContent())!.trim();
  // The guest gets to the lobby with the pad's cursor (the text fields: A focuses, the keyboard types).
  await axes(guest, { 0: 0.4 });
  await frames(guest, 2);
  await axes(guest, { 0: 0 });
  await click(guest, 'open-multiplayer');
  await click(guest, 'mp-name');
  await expect(guest.getByTestId('mp-name')).toBeFocused();
  await guest.keyboard.type('パッド');
  await click(guest, 'mp-code');
  await guest.keyboard.type(code);
  await axes(guest, { 0: 0.4 });
  await frames(guest, 2);
  await axes(guest, { 0: 0 });
  await click(guest, 'mp-join');
  await expect(guest.getByTestId('mp-lobby')).toBeVisible();
  await click(guest, 'mp-ready');
  await expect(host.getByTestId('mp-start')).toBeEnabled();
  await host.getByTestId('mp-start').click();
  await host.getByTestId('intro-skip').click();
  await host.getByTestId('start-0').click();
  await ready(host);
  await ready(guest);
  await host.evaluate(() => window.__game!.debug.clearZombies(512, 512, 300));

  const guestId = await guest.evaluate(() => window.__game!.net.view.selfId);
  const onHost = () => host.evaluate((id) => {
    const p = window.__game!.state!.players![String(id)]!;
    return { pos: [...p.pos], shots: p.stats.shots };
  }, guestId);
  const before = await onHost();
  await axes(guest, { 1: -1 });
  await expect.poll(async () => {
    const now = await onHost();
    return Math.hypot(now.pos[0]! - before.pos[0]!, now.pos[2]! - before.pos[2]!);
  }, { timeout: 60_000 }).toBeGreaterThan(1.5);
  await axes(guest, { 1: 0 });
  await guest.evaluate(() => {
    const p = window.__game!.state!.player;
    p.weapon.mag = Math.max(p.weapon.mag, 3);
  });
  await button(guest, 7, true);
  await expect.poll(async () => (await onHost()).shots, { timeout: 60_000 }).toBeGreaterThan(before.shots);
  await button(guest, 7, false);
  await guest.screenshot({ path: 'test-results/i1-mp-guest.png' });
  expect(errors).toEqual([]);
});

test('budget: the pad read once a frame, 600 zombies, the three numbers', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = trackErrors(page);
  await installPad(page);
  await newGameWithMouse(page);
  // Play on the pad: the left stick held a little, the right stick turning slowly.
  await axes(page, { 1: -0.3, 2: 0.2 });
  await frames(page, 3);
  // One read of the pad per frame (the frame counter of the main loop against the fake's reads).
  const before = await page.evaluate(() => ({ reads: window.__padReads, ...window.__game!.debug.renderInfo() }));
  // Software rendering with 600 zombies draws only a frame or two a second: wait for a few frames.
  await page.waitForFunction((f0) => window.__game!.debug.renderInfo().frames - f0 >= 5, before.frames, { timeout: 60_000 });
  const after = await page.evaluate(() => ({ reads: window.__padReads, ...window.__game!.debug.renderInfo() }));
  const frameCount = after.frames - before.frames;
  expect(frameCount).toBeGreaterThan(3);
  expect(after.reads - before.reads).toBe(frameCount);
  const perRead = (after.inputMs - before.inputMs) / frameCount;
  await axes(page, { 1: 0, 2: 0 });

  const stats = await page.evaluate(async () => {
    const g = window.__game!;
    const s = g.state!;
    g.debug.spawnZombies(600 - s.tactical!.zombies.length, 160);
    for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 1500));
    const info = g.debug.renderInfo();
    let t0 = performance.now();
    for (let i = 0; i < 120; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const tick = (performance.now() - t0) / 120;
    const draws: number[] = [];
    for (let i = 0; i < 20; i++) {
      t0 = performance.now();
      g.renderer.draw(s, 0, 0);
      draws.push(performance.now() - t0);
    }
    draws.sort((a, b) => a - b);
    return { zombies: s.tactical!.zombies.length, calls: info.calls, triangles: info.triangles, tick, draw: draws[10]! };
  });
  console.log(`I1 budget: pad read ${perRead.toFixed(3)} ms/frame; ${stats.zombies} zombies: ${stats.calls} draw calls, ${stats.triangles} triangles, sim step ${stats.tick.toFixed(3)} ms + draw submission ${stats.draw.toFixed(2)} ms`);
  // Coordinator: an average over a few software-rendered frames (one GC lands in it); 0.2 -> 0.5, and it counts in the 4 ms.
  expect(perRead).toBeLessThan(0.5);
  expect(perRead + stats.tick + stats.draw).toBeLessThan(4);
  expect(stats.zombies).toBeGreaterThanOrEqual(600);
  expect(stats.calls).toBeLessThan(150);
  expect(stats.triangles).toBeLessThan(500_000);
  expect(stats.tick + stats.draw).toBeLessThan(4);
  expect(errors).toEqual([]);
});

test('the cursor opens a drop-down (a survivor\'s job) and picks a cell on the strategic map; A / B can be swapped', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = trackErrors(page);
  await installPad(page);
  await newGameWithMouse(page);
  await page.evaluate(() => window.__game!.debug.addSurvivors(1, 'idle'));
  await frames(page, 2);
  // The command layer, the people tab: the job drop-down of the first survivor.
  await tap(page, 8);
  await expect(page.getByTestId('command-panel')).toBeVisible();
  const id = await page.evaluate(() => window.__game!.state!.colony.survivors.find((x) => !x.partner)!.id); // N1: not the partner
  for (let i = 0; i < 12 && !(await page.getByTestId('tab-people').getAttribute('class'))?.includes('active'); i++) await tap(page, 5);
  await cursorTo(page, `job-${id}`);
  await tap(page, 0);
  await expect(page.getByTestId('pad-choices')).toBeVisible();
  await page.screenshot({ path: 'test-results/i1-choices.png' });
  await page.getByTestId('pad-choice-farming').evaluate((b) => b.setAttribute('data-testid', 'i1-farming'));
  await cursorTo(page, 'i1-farming');
  await tap(page, 0);
  await expect(page.getByTestId('pad-choices')).toBeHidden();
  await expect.poll(() => page.evaluate((sid) => window.__game!.state!.colony.survivors.find((s) => s.id === sid)!.job, id)).toBe('farming');
  // B closes the choices without picking.
  await cursorTo(page, `job-${id}`);
  await tap(page, 0);
  await expect(page.getByTestId('pad-choices')).toBeVisible();
  await tap(page, 1);
  await expect(page.getByTestId('pad-choices')).toBeHidden();
  // The strategic map: A on a cell selects it (the route button appears).
  await button(page, 8, true);
  await page.waitForFunction(() => window.__game!.state!.mode === 'world', null, { timeout: 20_000 });
  await button(page, 8, false);
  await frames(page, 2);
  // Move the cursor right of the middle (the home cell is in the middle).
  await axes(page, { 0: 0.5 });
  await frames(page, 1);
  await axes(page, { 0: 0 });
  await frames(page, 1);
  await tap(page, 0);
  await expect(page.getByTestId('travel-go')).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: 'test-results/i1-map-pick.png' });
  // A / B swapped in one press (the cursor's click is B, talking is B, resupply A); again: back.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mode-menu')).toBeVisible();
  await page.getByTestId('menu-tab-settings').click();
  await page.getByTestId('bind-dev-pad').click();
  await page.getByTestId('bind-swap-ab').click();
  await expect(page.getByTestId('bind-pad-uiClick-0')).toHaveText('B');
  await expect(page.getByTestId('bind-pad-uiBack-0')).toHaveText('A');
  await expect(page.getByTestId('bind-pad-interact-0')).toHaveText('B');
  await expect(page.getByTestId('bind-pad-resupply-0')).toHaveText('A');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('zss.settings.v1')!).padBinds.uiClick[0])).toBe('b1');
  await page.getByTestId('bind-swap-ab').click();
  await expect(page.getByTestId('bind-pad-uiClick-0')).toHaveText('A');
  expect(errors).toEqual([]);
});

import { expect, test, type Page } from '@playwright/test';

// N2: the partner's look. A new game: she is drawn as herself (one skinned body, 3 draw calls near
// with her shadow, at most 6,000 triangles); talking to her opens the naming dialog with her portrait
// and the three looks; the choice changes her at once, shows on her face icons (hint line, people
// list), can be changed again in the settings, and survives a save and a load. Her expression follows
// what happens (talked to, hurt, a horde, the player back on their feet), checked on the data. The
// busiest scene at the base (a raid, four companions with her among them) stays within the budget.
// Screenshots: test-results/partner/*.png; with PARTNER_DOCS=1 into docs/partner/ (the committed set).

const SHOTS = process.env.PARTNER_DOCS ? 'docs/partner' : 'test-results/partner';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

async function startNewGame(page: Page, seed = 12): Promise<void> {
  await page.goto(`/?seed=${seed}&scenario=0&res=fixed`);
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
  await expect(page.getByTestId('area-loading')).toBeHidden();
}

/** Let the UI and the renderer catch up. */
async function sync(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(250);
}

async function pressE(page: Page): Promise<void> {
  // Held until two frames have read it: without a GPU a frame can take longer than a fixed 200 ms.
  const f0 = await page.evaluate(() => {
    window.__game!.debug.setInput({ interact: true });
    return window.__game!.debug.renderInfo().frames;
  });
  await page.waitForFunction((f) => window.__game!.debug.renderInfo().frames >= f + 2, f0, { timeout: 30_000 });
  await page.evaluate(() => window.__game!.debug.setInput(null));
}

/** Put the player (the camera) at (x, z) looking along yaw / pitch, without the eye gliding there. */
async function cameraAt(page: Page, x: number, z: number, yaw: number, pitch: number): Promise<void> {
  await page.evaluate(([x, z, yaw, pitch]) => window.__game!.debug.teleport(x! + 80, z!, yaw, pitch), [x, z, yaw, pitch]);
  await sync(page);
  await page.evaluate(([x, z, yaw, pitch]) => window.__game!.debug.teleport(x!, z!, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(900);
}

const partner = (page: Page) => page.evaluate(() => window.__game!.debug.partner());
const lookOf = (page: Page) => page.evaluate(() => window.__game!.state!.colony.survivors.find((x) => x.partner)!.look ?? 0);

test('N2: choose her look (dialog, settings), it shows everywhere and survives a save; her face follows what happens', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);

  // --- 1. Drawn as herself: near, 3 draw calls, within 6,000 triangles; smiling as she calls ---
  const mate = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    for (let i = 0; i < 60 * 20; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const p = s.colony.survivors.find((x) => x.partner)!;
    return { id: p.id, name: p.name, x: p.pos[0], z: p.pos[1] };
  });
  await cameraAt(page, mate.x + 1.6, mate.z, Math.PI / 2, -0.1);
  await sync(page);
  let info = await partner(page);
  expect(info.shown).toBe(true);
  expect(info.look).toBe(0);
  expect(info.lod).toBe('near');
  expect(info.calls).toBeLessThanOrEqual(3);
  expect(info.tris.near + info.tris.face).toBeLessThanOrEqual(6000);
  expect(info.mood).toEqual({ expr: 'smile', why: 'call' });
  console.log(`[n2] her body: ${info.tris.near} + ${info.tris.face} (face) triangles near, ${info.tris.far} far; ${info.calls} draw calls`);

  // --- 2. Talk: the dialog with her portrait and the three looks ---
  await pressE(page);
  await expect(page.getByTestId('partner-dialog')).toBeVisible();
  // Talked to: she smiles and talks (her mouth, her hands).
  info = await partner(page);
  expect(info.mood).toEqual({ expr: 'smile', why: 'talk' });
  expect(info.talking).toBe(true);
  await expect(page.getByTestId('partner-portrait')).toBeVisible();
  await expect(page.getByTestId('partner-portrait')).toHaveAttribute('data-look', '0');
  const looks = page.getByTestId('partner-look');
  await expect(looks).toHaveCount(3);
  await expect(looks.nth(0)).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/name-1280.png` });
  // Her look changes at once: the state, her portrait, her body.
  await looks.nth(2).click();
  await expect.poll(() => lookOf(page)).toBe(2);
  await expect(page.getByTestId('partner-portrait')).toHaveAttribute('data-look', '2');
  await expect(looks.nth(2)).toHaveAttribute('aria-checked', 'true');
  await sync(page);
  expect((await partner(page)).look).toBe(2);
  // At 360 px the dialog fits.
  await page.setViewportSize({ width: 360, height: 720 });
  await page.waitForTimeout(600);
  const box = (await page.getByTestId('partner-dialog').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  for (const b of await looks.all()) {
    const lb = (await b.boundingBox())!;
    expect(lb.x + lb.width).toBeLessThanOrEqual(360);
  }
  await page.screenshot({ path: `${SHOTS}/name-360.png` });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByTestId('partner-name').fill('ユイ');
  await page.getByTestId('partner-ok').click();
  await page.waitForFunction(() => window.__game!.state!.flags.partnerNamed === true);
  await expect(page.getByTestId('partner-dialog')).toBeHidden({ timeout: 10_000 });

  // --- 3. Her face by her lines (the hint line) and in the people list, in her look ---
  await sync(page);
  await expect(page.getByTestId('hint-line')).toHaveAttribute('data-speaker', 'ユイ');
  await expect(page.getByTestId('hint-face')).toBeVisible();
  await expect(page.getByTestId('hint-face')).toHaveAttribute('data-look', '2');
  await page.screenshot({ path: `${SHOTS}/hint-line.png`, clip: { x: 240, y: 540, width: 800, height: 120 } });
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('command-panel')).toBeVisible();
  await page.getByTestId('tab-people').click();
  const row = page.locator('[data-testid="survivor-row"][data-partner="true"]');
  await expect(row.getByTestId('partner-face')).toBeVisible();
  await expect(row.getByTestId('partner-face')).toHaveAttribute('data-look', '2');
  await page.screenshot({ path: `${SHOTS}/people-list.png` });
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('mode-tactical')).toBeVisible();

  // --- 5. Her face follows what happens (the data: debug.partner().mood) ---
  // Hurt: worried.
  await page.evaluate(() => {
    const p = window.__game!.state!.colony.survivors.find((x) => x.partner)!;
    p.hp = 30;
  });
  await expect.poll(async () => (await partner(page)).mood, { timeout: 15_000 }).toEqual({ expr: 'worry', why: 'injured' });
  await page.evaluate(() => {
    const p = window.__game!.state!.colony.survivors.find((x) => x.partner)!;
    p.hp = 100;
  });
  // The player back on their feet after falling: a start, then a smile.
  await page.evaluate(() => {
    const g = window.__game!;
    g.sim.events.emit({ type: 'playerRevived' });
    g.sim.events.flush();
  });
  expect((await partner(page)).mood).toEqual({ expr: 'surprise', why: 'revived' });
  await expect.poll(async () => (await partner(page)).mood, { timeout: 15_000 }).toEqual({ expr: 'smile', why: 'back' });
  // A horde announced for tomorrow: worried until it has come.
  await page.evaluate(() => {
    const s = window.__game!.state!;
    s.world.pendingHorde = { arrivesDay: s.time.day + 1, arrivesMinute: 1200, size: 30, dir: 0, warned: true };
  });
  await expect.poll(async () => (await partner(page)).mood, { timeout: 20_000 }).toEqual({ expr: 'worry', why: 'hordeComing' });
  await page.evaluate(() => {
    window.__game!.state!.world.pendingHorde = null;
  });
  await expect.poll(async () => (await partner(page)).mood?.expr, { timeout: 20_000 }).not.toBe('worry');

  // --- 6. The settings: change her look again; then save, quit, load ---
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mode-menu')).toBeVisible();
  await page.getByTestId('menu-tab-settings').click();
  await expect(page.getByTestId('set-partner')).toBeVisible();
  const setLooks = page.getByTestId('set-partner-look');
  await expect(setLooks).toHaveCount(3);
  await expect(setLooks.nth(2)).toHaveAttribute('aria-checked', 'true');
  await setLooks.nth(1).click();
  await expect.poll(() => lookOf(page)).toBe(1);
  await expect(page.getByTestId('set-partner-portrait')).toHaveAttribute('data-look', '1');
  await page.getByTestId('set-partner').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/settings.png` });
  await page.getByTestId('menu-tab-game').click();
  await page.getByTestId('save-slot1').click();
  await expect(page.getByTestId('menu-status')).not.toBeEmpty();
  await page.getByTestId('menu-title').click();
  await expect(page.getByTestId('title-screen')).toBeVisible();
  await page.getByTestId('continue').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
  expect(await lookOf(page)).toBe(1);
  await page.evaluate(() => {
    const g = window.__game!;
    const p = g.state!.colony.survivors.find((x) => x.partner)!;
    g.debug.teleport(p.pos[0] + 3, p.pos[1], Math.PI / 2, -0.1);
  });
  await expect.poll(async () => (await partner(page)).look, { timeout: 20_000 }).toBe(1);
  expect(errors).toEqual([]);
});

test('N2: budget — her own draw calls and triangles; the base in a raid with four companions (her among them)', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  const ids = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.flags.unlockAll = true;
    s.flags.partnerNamed = true;
    s.colony.stock.ammo = 600;
    s.colony.stock.food = 80;
    s.player.hp = 1e9;
    g.debug.setClock(10);
    g.renderer.setAutoResolution(false);
    const mate = s.colony.survivors.find((x) => x.partner)!;
    const hired = g.debug.addSurvivors(6, 'farming');
    // Four along: her and three others; the rest stay at home.
    for (const id of [mate.id, ...hired.slice(0, 3)]) g.dispatch({ type: 'companion', survivor: id, on: true });
    return { mate: mate.id };
  });
  await page.waitForFunction(() => window.__game!.debug.companions().length === 4);
  await page.waitForTimeout(1500);

  // --- her own cost: shown vs hidden, near ---
  const own = await page.evaluate(async (mateId) => {
    const g = window.__game!;
    const s = g.state!;
    const m = g.debug.companions().find((c) => c.id === mateId)!;
    const p = s.player.pos;
    s.player.yaw = Math.atan2(-(m.pos[0] - p[0]), -(m.pos[2] - p[2]));
    s.player.pitch = -0.1;
    const measure = (): { calls: number; triangles: number } => {
      g.renderer.draw(s, 0, 0);
      const i = g.debug.renderInfo();
      return { calls: i.calls, triangles: i.triangles };
    };
    await new Promise((r) => setTimeout(r, 800));
    const shown = measure();
    const info = g.debug.partner();
    g.debug.partnerStage({ hidden: true });
    const hidden = measure();
    g.debug.partnerStage({ lod: 'far' });
    const far = measure();
    const farInfo = g.debug.partner();
    g.debug.partnerStage(null);
    return { shown, hidden, far, info, farInfo, dist: Math.hypot(m.pos[0] - p[0], m.pos[2] - p[2]) };
  }, ids.mate);
  console.log(`[n2] her own (at ${own.dist.toFixed(1)} m): ${own.shown.calls - own.hidden.calls} draw calls, ${own.shown.triangles - own.hidden.triangles} triangles near; far ${own.far.calls - own.hidden.calls} calls, ${own.far.triangles - own.hidden.triangles} triangles`);
  expect(own.info.shown).toBe(true);
  expect(own.info.lod).toBe('near');
  expect(own.info.held).not.toBeNull();
  expect(own.shown.calls - own.hidden.calls).toBeLessThanOrEqual(3);
  expect(own.shown.triangles - own.hidden.triangles).toBeLessThanOrEqual(6000);
  expect(own.farInfo.lod).toBe('far');
  expect(own.far.calls - own.hidden.calls).toBeLessThanOrEqual(2);
  expect(own.far.triangles - own.hidden.triangles).toBeLessThan(own.shown.triangles - own.hidden.triangles);

  // --- the raid at the base with the four companions about ---
  const raid = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    g.debug.horde(160, 0.8);
    for (let i = 0; i < 60 * 90 && !(s.build.raid && s.build.raid.toSpawn === 0); i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    return { raid: s.build.raid !== null, zombies: s.tactical!.zombies.length };
  });
  expect(raid.raid).toBe(true);
  const stats = await page.evaluate(async () => {
    const g = window.__game!;
    const s = g.state!;
    // The base, the raiders and the four in view (as the player sees it from beside them).
    const ms = g.debug.companions();
    const p = s.player.pos;
    const cx = ms.reduce((a, m) => a + m.pos[0], 0) / ms.length;
    const cz = ms.reduce((a, m) => a + m.pos[2], 0) / ms.length;
    s.player.yaw = Math.atan2(-(cx - p[0]), -(cz - p[2]));
    s.player.pitch = -0.04;
    for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 1500));
    const info = g.debug.renderInfo();
    let t0 = performance.now();
    for (let i = 0; i < 300; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const tick = (performance.now() - t0) / 300;
    const draws: number[] = [];
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 5; i++) {
        t0 = performance.now();
        g.renderer.draw(s, 0, 1 / 60);
        draws.push(performance.now() - t0);
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    draws.sort((a, b) => a - b);
    return { zombies: s.tactical!.zombies.length, raid: s.build.raid !== null, mates: g.debug.companions().length, shown: g.debug.partner().shown, calls: info.calls, triangles: info.triangles, tick, draw: (draws[9]! + draws[10]!) / 2 };
  });
  console.log(`[n2] raid (${stats.zombies} zombies) + 4 companions with her: ${stats.calls} draw calls, ${stats.triangles} triangles, sim step ${stats.tick.toFixed(3)} ms + draw submission ${stats.draw.toFixed(2)} ms (median)`);
  await page.screenshot({ path: `${SHOTS}/budget-raid.png` });
  expect(stats.mates).toBe(4);
  expect(stats.shown).toBe(true);
  expect(stats.calls).toBeLessThan(150);
  expect(stats.triangles).toBeLessThan(500_000);
  expect(stats.tick + stats.draw).toBeLessThan(4);
  expect(errors).toEqual([]);
});

test('N2: pictures — the three looks (front, side, back), her four faces, gestures, beside the others at 50 / 10 / 2 m', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 720, height: 720 });
  await startNewGame(page);
  // No HUD, no rifle in the hands, no bubble: only her and the base.
  await page.addStyleTag({ content: '#ui { display: none !important; }' });
  const at = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.flags.partnerNamed = true;
    s.player.hp = 1e9;
    g.debug.setClock(10);
    g.renderer.unregister('viewmodel');
    g.renderer.unregister('bubble');
    g.dispatch({ type: 'setSpeed', speed: 0 });
    const p = s.colony.survivors.find((x) => x.partner)!;
    return { x: p.pos[0] - 6, z: p.pos[1] - 1 };
  });

  type Shot = { look?: number; era?: number; yaw: number; dist: number; fov: number; aimY: number; stage?: Record<string, unknown>; face?: Record<string, unknown> | null };
  const shoot = async (name: string, o: Shot): Promise<void> => {
    await page.evaluate(([at, o]) => {
      const g = window.__game!;
      const s = g.state!;
      const p = s.colony.survivors.find((x) => x.partner)!;
      if (o.look !== undefined) p.look = o.look;
      if (o.era !== undefined) s.research.era = o.era as 0 | 1 | 2 | 3;
      g.debug.partnerStage({ pos: [at.x, at.z], yaw: o.yaw, act: 'stand', headYaw: 0, headPitch: 0, talk: false, ...(o.stage ?? {}) }, o.face === undefined ? { expr: 'normal', shut: false, open: false } : o.face);
      g.renderer.view.setFov(o.fov);
    }, [at, o] as const);
    await cameraAt(page, at.x + o.dist, at.z, Math.PI / 2, Math.atan2(o.aimY - 1.7, o.dist));
    await page.screenshot({ path: `${SHOTS}/${name}.png` });
  };
  const VIEW = { front: -Math.PI / 2, side: Math.PI, back: Math.PI / 2, three: -Math.PI / 2 + 0.6 };

  // The three looks, full length: front, side, back.
  for (const look of [0, 1, 2]) {
    for (const v of ['front', 'side', 'back'] as const) await shoot(`look${look}-${v}`, { look, era: 0, yaw: VIEW[v], dist: 3.4, fov: 38, aimY: 0.82 });
  }
  // Her four faces (look 0).
  for (const expr of ['normal', 'smile', 'worry', 'surprise']) await shoot(`face-${expr}`, { look: 0, yaw: VIEW.front, dist: 1.6, fov: 11, aimY: 1.47, face: { expr, shut: false, open: expr === 'surprise' } });
  await shoot('face-blink', { look: 0, yaw: VIEW.front, dist: 1.6, fov: 11, aimY: 1.47, face: { expr: 'normal', shut: true, open: false } });
  // The eras: patched coat (0) to a clean one with a belt and an armband (3).
  for (const era of [1, 2, 3]) await shoot(`era${era}`, { look: 0, era, yaw: VIEW.three, dist: 3.4, fov: 38, aimY: 0.82 });
  // Gestures (look 0, era 0).
  const G: [string, Record<string, unknown>, Record<string, unknown> | null][] = [
    ['wave', { greet: true, headYaw: undefined }, { expr: 'smile', shut: false, open: false }],
    ['talk', { talk: true, headYaw: undefined }, null],
    ['aim-rifle', { act: 'aim', held: 'rifle' }, null],
    ['aim-pistol', { act: 'aim', held: 'pistol' }, null],
    ['ready', { act: 'ready', held: 'rifle' }, null],
    ['call', { act: 'call', headYaw: undefined }, { expr: 'smile', shut: false, open: true }],
    ['injured', { injured: true }, { expr: 'worry', shut: false, open: false }],
    ['rest', { act: 'rest' }, null],
    ['sleep', { act: 'sleep' }, { expr: 'normal', shut: true, open: false }],
  ];
  for (const [name, stage, face] of G) {
    await shoot(`pose-${name}`, { look: 0, era: 0, yaw: name.startsWith('aim') || name === 'ready' ? VIEW.side : VIEW.three, dist: 3.4, fov: 38, aimY: 0.82, stage, face });
    if (name === 'talk') {
      // Her hands go with what she says: a second picture a moment later.
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${SHOTS}/pose-${name}-2.png` });
    }
  }
  // Beside the other people of the base: four of them in a row with her, seen from 50, 10 and 2 m.
  await page.evaluate((at) => {
    const g = window.__game!;
    const s = g.state!;
    const ids = g.debug.addSurvivors(4, 'idle');
    ids.forEach((id, i) => {
      const o = s.colony.survivors.find((x) => x.id === id)!;
      o.task = null;
      const dz = [-2.4, -1.2, 1.2, 2.4][i]!;
      o.pos = [at.x, at.z + dz];
    });
  }, at);
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const d of [50, 10, 2]) await shoot(`lineup-${d}m`, { look: 0, era: 0, yaw: VIEW.front, dist: d, fov: 70, aimY: d > 4 ? 0.9 : 1.1, face: { expr: 'smile', shut: false, open: false } });
  // 50 m through the rifle's 4x scope (as the player picks her out at a distance): the simple far shape.
  await shoot('lineup-50m-scope', { look: 0, era: 0, yaw: VIEW.front, dist: 50, fov: 70 / 4, aimY: 0.9, stage: { lod: undefined }, face: { expr: 'smile', shut: false, open: false } });
  const far = await partner(page);
  expect(far.shown).toBe(true);
  // Beyond PARTNER.farDist (as it looks on screen) she is the simple shape; through the scope the near one.
  expect(far.lod).toBe('near');
  await shoot('lineup-50m', { look: 0, era: 0, yaw: VIEW.front, dist: 50, fov: 70, aimY: 0.9, face: { expr: 'smile', shut: false, open: false } });
  expect((await partner(page)).lod).toBe('far');
  expect(errors).toEqual([]);
});

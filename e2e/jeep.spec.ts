import { expect, test, type Page } from '@playwright/test';

// V1: the jeep, fuel, and the people rescued far from the base. A new game: the jeep stands beside
// the headquarters; E there opens the strategic map; the next cell by jeep takes car time and fuel
// and the jeep is there on arrival; someone hiding there comes under protection (「保護」), and is a
// candidate once the jeep has brought them home. Without fuel 「ジープで行く」 cannot be chosen; people
// walked home are not candidates (not even by E at the jeep standing there: they must ride home). Budget with the
// jeep and eight rescued people in view; the map's route box at 360 px.
// Screenshots: test-results/v1-*.png.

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

/** Let the UI catch up with the sim. */
async function sync(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(250);
}

const clock = (page: Page): Promise<number> => page.evaluate(() => {
  const s = window.__game!.state!;
  return s.time.day * 1440 + s.time.minute;
});

/** Tank, stores and packs together. */
const fuelTotal = (page: Page): Promise<number> => page.evaluate(() => {
  const s = window.__game!.state!;
  return Math.round(((s.world.jeep?.fuel ?? 0) + s.colony.stock.fuel + (s.player.inv.fuel ?? 0)) * 10) / 10;
});

const people = (page: Page): Promise<{ rescued: number; following: number; candidates: number }> => page.evaluate(() => {
  const c = window.__game!.state!.colony;
  return { rescued: (c.rescued ?? []).length, following: (c.rescued ?? []).filter((s) => s.party?.order !== 'wait').length, candidates: c.candidates.length };
});

/** Nobody dead walking about (the tests are about the jeep, not the rifle). */
async function quiet(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    if (!s.tactical) return;
    g.debug.clearZombies(s.player.pos[0], s.player.pos[2], 2000);
    s.tactical.reserve = 0;
    s.tactical.spawnT = 1e9;
  });
}

/** Stand beside the jeep, within reach of E, and let the sim see it. */
async function toJeep(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    for (let i = 0; i < 3; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const at = g.debug.jeep()!.at!;
    // Its long side lies along z when it heads north or south.
    const half = at.rot % 2 === 0 ? 0.9 : 1.95;
    g.debug.teleport(at.x + half + 1.2, at.z, Math.PI / 2, 0);
    for (let i = 0; i < 3; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
  });
  await sync(page);
}

/** Click `cell` on the strategic map (which must be open). */
async function pickCell(page: Page, cell: number): Promise<void> {
  const canvas = page.getByTestId('map-canvas');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('data-scale', /\d/);
  const at = await page.evaluate((id) => {
    const s = window.__game!.state!;
    const el = document.querySelector<HTMLElement>('[data-testid=map-canvas]')!;
    const scale = Number(el.dataset.scale);
    const w = s.world.gridW;
    return { x: Number(el.dataset.ox) + ((id % w) + 0.5) * scale, y: Number(el.dataset.oy) + (Math.floor(id / w) + 0.5) * scale };
  }, cell);
  await canvas.click({ position: at });
}

/** The first plain neighbour of the cell the player is in (a straight leg). */
const neighbour = (page: Page): Promise<number> => page.evaluate(() => {
  const s = window.__game!.state!;
  const w = s.world.gridW;
  return [1, -1, w, -w].map((d) => s.player.cell + d).find((id) => s.world.cells.Z[id]! >= 0)!;
});

/** Run the journey to its end (a game minute a step) and wait for the area of `cell`. */
async function arrive(page: Page, cell: number): Promise<void> {
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    // The click's travel command may still sit in the queue: one short step drains it.
    g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    for (let i = 0; i < 3000 && s.world.travel; i++) g.sim.tick(s, 1, { ...g.debug.noInput });
  });
  expect(await page.evaluate(() => window.__game!.state!.player.cell)).toBe(cell);
  await page.waitForFunction((id) => window.__game?.map != null && window.__game.state!.tactical?.cell === id, cell, { timeout: 120_000 });
  await expect(page.getByTestId('area-loading')).toBeHidden();
  await quiet(page);
  await page.evaluate(() => {
    const g = window.__game!;
    for (let i = 0; i < 5; i++) g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
  });
  await sync(page);
}

/** People hide at the player's feet; E brings them out. Returns how many came. */
async function meet(page: Page, hideouts = 1): Promise<number> {
  const before = await people(page);
  await page.evaluate((n) => {
    const g = window.__game!;
    const s = g.state!;
    g.debug.hideout(n);
    for (let k = 0; k < n * 3 && (s.tactical?.hideouts ?? []).some((h) => !h.met); k++) {
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput, interact: true });
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    }
    for (let i = 0; i < 30; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
  }, hideouts);
  await sync(page);
  const after = await people(page);
  return after.rescued - before.rescued;
}

test('V1: E at the jeep opens the map; the next cell by jeep; someone rescued there is a candidate once driven home', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await startNewGame(page);
  await quiet(page);
  const home = await page.evaluate(() => window.__game!.state!.world.homeCell!);

  // --- 1. The jeep stands beside the headquarters ---
  const start = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    for (let i = 0; i < 5; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const hq = s.build.structures.find((x) => x.def === 'hq')!;
    const j = g.debug.jeep()!;
    const tile = g.map!.tile;
    return { cell: j.cell, at: j.at, fuel: j.fuel, hq: [(hq.tx + 1.5) * tile, (hq.ty + 1.5) * tile], solids: g.map!.solids.filter((x) => x.ref === -2).length };
  });
  expect(start.cell).toBe(home);
  expect(start.at).not.toBeNull();
  expect(Math.hypot(start.at!.x - start.hq[0]!, start.at!.z - start.hq[1]!)).toBeLessThan(14);
  expect(start.solids).toBe(2);
  expect(start.fuel).toBeGreaterThan(0);
  // Seen from a few steps away.
  await page.evaluate(() => {
    const g = window.__game!;
    const at = g.debug.jeep()!.at!;
    g.debug.teleport(at.x - 6, at.z + 7, Math.atan2(-6, 7), -0.12);
  });
  await sync(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/v1-jeep-home.png' });

  // --- 2. E beside it: the strategic map ---
  await toJeep(page);
  const act = page.getByTestId('hud-act');
  await expect(act).toHaveAttribute('data-kind', 'jeep');
  await expect(act).toContainText('ジープに乗る');
  await page.screenshot({ path: 'test-results/v1-jeep-prompt.png' });
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mode-world')).toBeVisible({ timeout: 15_000 });

  // --- 3. The next cell: by jeep (time, fuel, seats) or on foot ---
  const target = await neighbour(page);
  await pickCell(page, target);
  await expect(page.getByTestId('route-info')).toHaveText('経路 1 セル・3時間');
  const jeepButton = page.getByTestId('travel-jeep');
  await expect(jeepButton).toBeEnabled();
  await expect(jeepButton).toHaveText('ジープで行く（所要 30分・燃料 1）');
  await expect(page.getByTestId('travel-go')).toHaveText('歩いて行く（所要 3時間）');
  await expect(page.getByTestId('jeep-info')).toContainText('座席 1/6');
  await expect(page.getByTestId('jeep-stays')).toBeVisible();
  await page.screenshot({ path: 'test-results/v1-map-route.png' });
  const fuel0 = await fuelTotal(page);
  const t0 = await clock(page);
  await jeepButton.click();
  // On the way by jeep, or (a 30-minute drive in the running game) already there: the time and the
  // fuel below tell it was the jeep.
  await expect.poll(() => page.evaluate((to) => {
    const w = window.__game!.state!;
    return w.world.travel?.jeep === true || (w.world.travel === null && w.player.cell === to);
  }, target), { timeout: 30_000 }).toBe(true); // the click reaches the sim on the next frame (slow without a GPU)
  await arrive(page, target);
  const took = (await clock(page)) - t0;
  expect(took).toBeGreaterThanOrEqual(30);
  expect(took).toBeLessThan(60); // on foot: 180
  expect(Math.round((fuel0 - (await fuelTotal(page))) * 10) / 10).toBe(1);
  // The jeep came along and stands near where the party got out.
  const there = await page.evaluate(() => {
    const g = window.__game!;
    const j = g.debug.jeep()!;
    const p = g.state!.player.pos;
    return { cell: j.cell, at: j.at, dist: j.at ? Math.hypot(j.at.x - p[0], j.at.z - p[2]) : -1, solids: g.map!.solids.filter((x) => x.ref === -2).length };
  });
  expect(there.cell).toBe(target);
  expect(there.at).not.toBeNull();
  expect(there.dist).toBeLessThan(40);
  expect(there.solids).toBe(2);

  // --- 4. Someone hiding here: under protection, not a candidate ---
  if (!(await page.getByTestId('mode-tactical').isVisible())) await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  const before = await people(page);
  const came = await meet(page);
  expect(came).toBeGreaterThanOrEqual(1);
  const met = await people(page);
  expect(met.candidates).toBe(before.candidates);
  expect(met.following).toBe(came);
  const row = page.getByTestId('hud-rescued').first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('保護');
  await expect(page.getByTestId('hud-party')).toHaveAttribute('data-rescued', String(came));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/v1-rescued-hud.png' });

  // --- 5. Home by jeep: they are candidates ---
  await toJeep(page);
  await expect(act).toHaveAttribute('data-kind', 'jeep');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mode-world')).toBeVisible({ timeout: 15_000 });
  await pickCell(page, home);
  await expect(jeepButton).toBeEnabled();
  await expect(page.getByTestId('jeep-info')).toContainText(`座席 ${1 + came}/6`);
  await page.screenshot({ path: 'test-results/v1-map-return.png' });
  await jeepButton.click();
  await arrive(page, home);
  const back = await people(page);
  expect(back.rescued).toBe(0);
  expect(back.candidates).toBe(before.candidates + came);
  expect((await page.evaluate(() => window.__game!.debug.jeep()!)).cell).toBe(home);
  // The hire tab lists them; the log says how they came.
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'command' }));
  await expect(page.getByTestId('command-panel')).toBeVisible();
  await page.getByTestId('tab-log').click();
  await expect(page.getByTestId('command-panel')).toContainText('ジープで連れて帰った');
  await page.screenshot({ path: 'test-results/v1-log.png' });
  expect(errors).toEqual([]);
});

test('V1: no fuel, no drive; people walked home are not candidates, not even by E at the jeep there', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await startNewGame(page);
  await quiet(page);
  const home = await page.evaluate(() => window.__game!.state!.world.homeCell!);

  // --- 1. An empty tank and empty stores: 「ジープで行く」 cannot be chosen ---
  await page.evaluate(() => {
    const s = window.__game!.state!;
    s.world.jeep!.fuel = 0;
    s.colony.stock.fuel = 0;
  });
  await page.keyboard.press('KeyM');
  await expect(page.getByTestId('mode-world')).toBeVisible();
  const target = await neighbour(page);
  await pickCell(page, target);
  const jeepButton = page.getByTestId('travel-jeep');
  await expect(jeepButton).toBeVisible();
  await expect(jeepButton).toBeDisabled();
  await expect(page.getByTestId('jeep-nofuel')).toContainText('燃料が足りない');
  await page.screenshot({ path: 'test-results/v1-map-nofuel.png' });
  // The command itself is refused too.
  await page.evaluate((to) => {
    const g = window.__game!;
    g.dispatch({ type: 'travel', to, jeep: true });
    g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
  }, target);
  expect(await page.evaluate(() => window.__game!.state!.world.travel)).toBeNull();

  // --- 2. On foot: the jeep stays at the base ---
  await page.getByTestId('travel-go').click();
  await arrive(page, target);
  expect((await page.evaluate(() => window.__game!.debug.jeep()!)).cell).toBe(home);
  if (!(await page.getByTestId('mode-tactical').isVisible())) await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  const before = await people(page);
  const came = await meet(page);
  expect(came).toBeGreaterThanOrEqual(1);

  // --- 3. Walking home with them: still under protection ---
  await page.keyboard.press('KeyM');
  await expect(page.getByTestId('mode-world')).toBeVisible();
  await pickCell(page, home);
  await expect(page.getByTestId('travel-jeep')).toHaveCount(0);
  await expect(page.getByTestId('jeep-away')).toBeVisible();
  await expect(page.getByTestId('rescued-note')).toContainText('ジープで本拠か駐屯地へ連れて帰らないと雇えない');
  await page.screenshot({ path: 'test-results/v1-map-walk-back.png' });
  await page.getByTestId('travel-go').click();
  await arrive(page, home);
  const walked = await people(page);
  expect(walked.rescued).toBe(came);
  expect(walked.candidates).toBe(before.candidates);
  expect(await page.evaluate(() => window.__game!.state!.colony.log.some((l) => l.text === 'log.rescuedWalked'))).toBe(true);

  // --- 4. The jeep stands at the base: E there is not a drive (the owner's rule), it opens the map ---
  if (!(await page.getByTestId('mode-tactical').isVisible())) await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  await toJeep(page);
  await expect(page.getByTestId('hud-act')).not.toContainText('保護した人をジープから降ろす');
  await page.screenshot({ path: 'test-results/v1-let-off.png' });
  await page.evaluate(() => {
    const g = window.__game!;
    g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput, interact: true });
    g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
  });
  const off = await people(page);
  expect(off.rescued).toBe(came);
  expect(off.candidates).toBe(before.candidates);
  expect(errors).toEqual([]);
});

test('V1: budget with the jeep and eight rescued people in view; the route box at 360 px', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  await quiet(page);
  const home = await page.evaluate(() => window.__game!.state!.world.homeCell!);

  /** Draw calls and triangles of the frames being shown; one sim step (mean of 600) and one draw submission (median of 20). */
  const sample = (): Promise<{ calls: number; triangles: number; tick: number; draw: number }> => page.evaluate(async () => {
    const g = window.__game!;
    const s = g.state!;
    await new Promise((r) => setTimeout(r, 2500));
    for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
    const info = g.debug.renderInfo();
    let t0 = performance.now();
    for (let i = 0; i < 600; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const tick = (performance.now() - t0) / 600;
    const draws: number[] = [];
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 5; i++) {
        t0 = performance.now();
        g.renderer.draw(s, 0, 1 / 60);
        draws.push(performance.now() - t0);
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    draws.sort((a, b) => a - b);
    return { calls: info.calls, triangles: info.triangles, tick, draw: (draws[9]! + draws[10]!) / 2 };
  });
  const line = (p: { calls: number; triangles: number; tick: number; draw: number }): string => `${p.calls} draw calls, ${p.triangles} triangles, sim step ${p.tick.toFixed(3)} ms + draw submission ${p.draw.toFixed(2)} ms (median)`;
  const lookAtJeep = (): Promise<void> => page.evaluate(() => {
    const g = window.__game!;
    for (let i = 0; i < 5; i++) g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
    const at = g.debug.jeep()!.at!;
    g.debug.teleport(at.x + 7, at.z + 6, Math.atan2(7, 6), -0.1);
  });

  // --- 1. The base, the jeep in view ---
  await lookAtJeep();
  const base = await sample();
  console.log(`[v1] base with the jeep in view: ${line(base)}`);
  expect(base.calls).toBeLessThan(150);
  expect(base.triangles).toBeLessThan(500_000);
  expect(base.tick + base.draw).toBeLessThan(4);

  // --- 2. The next cell: the jeep parked, eight people under protection walking behind ---
  const target = await neighbour(page);
  await page.evaluate((to) => {
    const g = window.__game!;
    g.dispatch({ type: 'travel', to, jeep: true });
    g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
  }, target);
  await arrive(page, target);
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  let n = 0;
  for (let k = 0; k < 4 && n < 8; k++) n += await meet(page, 8 - n);
  expect(n).toBe(8);
  await lookAtJeep();
  await page.evaluate(() => {
    const g = window.__game!;
    for (let i = 0; i < 60 * 6; i++) g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
  });
  const full = await sample();
  console.log(`[v1] a cell with the jeep and 8 rescued people: ${line(full)}`);
  await page.screenshot({ path: 'test-results/v1-budget-rescued.png' });
  expect(full.calls).toBeLessThan(150);
  expect(full.triangles).toBeLessThan(500_000);
  expect(full.tick + full.draw).toBeLessThan(4);
  // Six seats: the driver and five of the eight; the box says who stays.
  await page.keyboard.press('KeyM');
  await expect(page.getByTestId('mode-world')).toBeVisible();
  await pickCell(page, home);
  await expect(page.getByTestId('jeep-info')).toContainText('座席 6/6');
  await expect(page.getByTestId('jeep-short')).toContainText('席が足りない：あと 3 人');
  await page.screenshot({ path: 'test-results/v1-map-seats.png' });

  // --- 3. 360 px: the route box and the list of the rescued fit ---
  await page.setViewportSize({ width: 360, height: 740 });
  await sync(page);
  // (the selection stands; at this width the box lies over the map)
  for (const id of ['travel-jeep', 'travel-go', 'jeep-info', 'jeep-short']) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.x, id).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, id).toBeLessThanOrEqual(360);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.screenshot({ path: 'test-results/v1-map-360.png' });
  await page.keyboard.press('KeyM');
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  await sync(page);
  const list = (await page.getByTestId('hud-party').boundingBox())!;
  expect(list.x).toBeGreaterThanOrEqual(0);
  expect(list.x + list.width).toBeLessThanOrEqual(360);
  // On a narrow screen the first three are listed and the rest is a count.
  await expect(page.getByTestId('hud-rescued').nth(2)).toBeVisible();
  await expect(page.getByTestId('hud-rescued').nth(3)).toBeHidden();
  await expect(page.getByTestId('hud-rescued-more')).toHaveText('ほか 5 人');
  await page.screenshot({ path: 'test-results/v1-hud-360.png' });
  expect(errors).toEqual([]);
});

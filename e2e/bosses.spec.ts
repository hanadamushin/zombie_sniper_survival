import { expect, test, type Page } from '@playwright/test';

// B1: the prefecture bosses. Kumamoto from end to end: in the boss's cell the guide says how far its
// territory is ("◯◯の縄張りまで 420m"); inside it wakes and its name and health bar come up at the
// bottom middle; killed (debug damage) a revival base stands in its den and the prefecture is cleared
// nearest the capital first; ten days later it is all yellow-green on the strategic map with a
// 「制覇」 label and the objectives read 「制覇 1 / N」. The other three bosses (Okinawa's pair of
// shisa, Kagawa's long arms, Fukui's dinosaur) appear, wake and fall. Each fight is measured (draw
// calls, triangles, sim step + draw submission) and the bars are checked at 360 px. B2 adds the seven
// of Hokkaido and Tohoku (setsuzo … akabeko); B3–B7 theirs after them.
// Screenshots: test-results/b1-*.png.
//
// B2–B7: add the new boss to OTHERS below (and its perf line comes with it); the helpers
// `startAt` and `walkInto` are the way into any boss's fight.

const KUMAMOTO = 43;
/** Bosses checked by "appears, wakes, falls" (B2–B7 add theirs). */
const OTHERS = ['shisa', 'udon', 'dino', 'setsuzo', 'nebuta', 'tekki', 'mikazuki', 'namahage', 'shogi', 'akabeko', 'natto', 'nemuri', 'daruma', 'namazu', 'rakkasei', 'gunshu', 'shishi', 'koi', 'hotaru', 'kinpaku', 'kiba', 'onbashira', 'ukai', 'unagi', 'shachi', 'iseebi', 'tanuki', 'kitsune', 'tako', 'tekkotsu', 'shika', 'karasu', 'kani', 'orochi', 'oni', 'kaki', 'fugu', 'odori', 'mikan', 'tosa', 'yamakasa', 'mutsugoro', 'jaodori', 'saru', 'haniwa', 'yogan'] as const;
/** Okinawa's pair stand far apart: look from further off so both are in view (Yamagata's pieces stand close). */
const FAR: readonly string[] = ['shisa'];

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

/** Let the UI catch up with the sim. */
async function sync(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(300);
}

/** Run n sim steps by hand (the game is paused: nothing moves between them). The player does not die meanwhile. */
const steps = (page: Page, n: number): Promise<void> => page.evaluate((k) => {
  const g = window.__game!;
  const s = g.state!;
  const hp = Math.max(s.player.hp, 1);
  for (let i = 0; i < k; i++) {
    g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    s.player.hp = hp;
  }
}, n);

/**
 * A new game, then straight to the cell of `boss` (an id of src/data/bosses or a prefecture
 * number); waits until its area is built and drawn, then pauses the game (speed 0: only `steps`
 * moves it). The player stands where one arrives, outside the territory.
 */
export async function startAt(page: Page, boss: string | number, seed = 12): Promise<{ cell: number }> {
  await page.goto(`/?seed=${seed}&scenario=0&res=fixed`);
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
  await expect(page.getByTestId('area-loading')).toBeHidden();
  const cell = await page.evaluate((b) => window.__game!.debug.gotoBoss(b), boss);
  expect(cell, `a lair for ${boss}`).not.toBeNull();
  await page.waitForFunction((c) => window.__game!.map != null && window.__game!.state!.tactical?.cell === c && window.__game!.debug.bossInfo() != null, cell, { timeout: 180_000 });
  await expect(page.getByTestId('area-loading')).toBeHidden({ timeout: 120_000 });
  await page.evaluate(() => window.__game!.dispatch({ type: 'setSpeed', speed: 0 }));
  await page.waitForFunction(() => window.__game!.debug.renderInfo().pending === 0, null, { timeout: 180_000 });
  await steps(page, 2);
  await sync(page);
  return { cell: cell! };
}

/**
 * Into the territory: `share` of its radius from the den, on the side the player came from, facing
 * the den; the zombies near are cleared. A few steps wake the boss.
 */
export async function walkInto(page: Page, share = 0.6): Promise<void> {
  await page.evaluate((k) => {
    const g = window.__game!;
    const s = g.state!;
    const b = g.debug.bossInfo()!;
    const p = s.player.pos;
    const dx = p[0] - b.den[0];
    const dz = p[2] - b.den[1];
    const d = Math.hypot(dx, dz) || 1;
    const x = b.den[0] + (dx / d) * b.radius * k;
    const z = b.den[1] + (dz / d) * b.radius * k;
    g.debug.clearZombies(x, z, 80);
    g.debug.teleport(x, z, Math.atan2(-(b.den[0] - x), -(b.den[1] - z)), -0.05);
  }, share);
  await steps(page, 30);
  await sync(page);
}

/** Stand about `dist` m from the first standing body, in the open with a clear view of it (inside its territory). */
async function lookAtBoss(page: Page, dist = 70): Promise<void> {
  expect(await page.evaluate((r) => window.__game!.debug.bossView(r), dist), 'a spot with a view of the boss').toBe(true);
  await steps(page, 2);
}

interface Sample { calls: number; triangles: number; tick: number; draw: number }

/** The three budget figures (CLAUDE.md): last frame's draw calls / triangles, a sim step (mean of 300), a draw submission (median of 20). */
const sample = (page: Page): Promise<Sample> => page.evaluate(async () => {
  const g = window.__game!;
  const s = g.state!;
  await new Promise((r) => setTimeout(r, 2000));
  for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
  g.renderer.draw(s, 0, 1 / 60);
  const info = g.debug.renderInfo();
  const hp = Math.max(s.player.hp, 1);
  let t0 = performance.now();
  for (let i = 0; i < 300; i++) {
    g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    s.player.hp = hp;
  }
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
  return { calls: info.calls, triangles: info.triangles, tick, draw: (draws[9]! + draws[10]!) / 2 };
});
const line = (p: Sample): string => `${p.calls} draw calls, ${p.triangles} triangles, sim step ${p.tick.toFixed(3)} ms + draw submission ${p.draw.toFixed(2)} ms (median)`;

function withinBudget(p: Sample): void {
  expect(p.calls).toBeLessThan(150);
  expect(p.triangles).toBeLessThan(500_000);
  expect(p.tick + p.draw).toBeLessThan(4);
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The bars lie inside the screen, clear of the party list, the column of prompts, the weapon box and the stance box. */
async function barsClear(page: Page, width: number): Promise<void> {
  const bars = await page.getByTestId('hud-boss').boundingBox();
  expect(bars).not.toBeNull();
  expect(bars!.x).toBeGreaterThanOrEqual(0);
  expect(bars!.x + bars!.width).toBeLessThanOrEqual(width + 0.5);
  for (const id of ['[data-testid=hud-party]', '[data-testid=prompt-stack]', '[data-testid=hud-weapon]', '.hud-box.vitals']) {
    const el = page.locator(id).first();
    if ((await el.count()) === 0 || !(await el.isVisible())) continue;
    // The prompt column is as wide as the screen; what counts is its contents.
    const boxes = id === '[data-testid=prompt-stack]'
      ? await el.locator(':scope > *').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })))
      : [(await el.boundingBox())!];
    for (const b of boxes) expect(overlaps(bars!, b), `the boss bars overlap ${id}`).toBe(false);
  }
}

test('kumamoto: the guide, the fight, the revival base, ten days of clearing and 制覇 1 / N', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = trackErrors(page);
  const { cell } = await startAt(page, 'kuma');

  // --- 1. Outside the territory: how far, which way ---
  const guide = page.getByTestId('hud-boss-guide');
  await expect(guide).toBeVisible();
  await expect(guide).toHaveAttribute('data-boss', 'kuma');
  await expect(guide).toHaveAttribute('data-inside', 'false');
  await expect(guide).toContainText('月輪の大熊の縄張りまで');
  const edge = Number(await guide.getAttribute('data-edge'));
  expect(edge).toBeGreaterThan(0);
  const m = (await guide.innerText()).match(/まで\s*([\d.]+)(k?m)/)!;
  const shown = Number(m[1]) * (m[2] === 'km' ? 1000 : 1);
  expect(Math.abs(shown - edge)).toBeLessThanOrEqual(edge < 1000 ? 6 : 60);
  await expect(page.getByTestId('hud-boss')).toHaveCount(0);
  expect((await page.evaluate(() => window.__game!.debug.bossInfo()!.bodies[0]!.state))).toBe('sleep');
  await page.screenshot({ path: 'test-results/b1-kuma-guide.png' });

  // --- 2. In: it wakes, the bar comes up at the bottom ---
  await walkInto(page);
  await expect(page.getByTestId('hud-boss')).toBeVisible();
  await expect(page.getByTestId('hud-boss-bar')).toHaveCount(1);
  await expect(page.getByTestId('hud-boss-bar')).toContainText('月輪の大熊');
  await expect(page.getByTestId('hud-boss-guide')).toHaveCount(0);
  expect(await page.evaluate(() => window.__game!.debug.bossInfo()!.bodies[0]!.state)).not.toBe('sleep');
  await steps(page, 90); // its minions come, it moves
  await lookAtBoss(page, 60);
  await sync(page);
  await barsClear(page, page.viewportSize()!.width);
  await page.screenshot({ path: 'test-results/b1-kuma-fight.png' });
  const perf = await sample(page);
  console.log(`[b1] kuma awake, its minions out: ${line(perf)}`);
  withinBudget(perf);

  // --- 3. Half its health: the second phase ---
  await page.evaluate(() => window.__game!.debug.hurtBoss(0.55));
  await steps(page, 2);
  await sync(page);
  expect(await page.evaluate(() => window.__game!.debug.bossInfo()!.bodies[0]!.phase)).toBe(1);
  await expect(page.getByTestId('hud-boss-bar')).toHaveAttribute('data-state', 'phase2');

  // --- 4. Down: the revival base in its den ---
  await page.evaluate(() => window.__game!.debug.hurtBoss(1.01));
  await steps(page, 2);
  await sync(page);
  await expect(page.getByTestId('hud-boss-beaten')).toBeVisible();
  await barsClear(page, page.viewportSize()!.width);
  await page.screenshot({ path: 'test-results/b1-kuma-down.png' });
  const base = await page.evaluate(() => {
    const s = window.__game!.state!;
    return { bases: (s.bosses?.bases ?? []).map((b) => ({ cell: b.cell, pref: b.pref, ammo: b.ammo })), beaten: s.bosses?.beaten['43'], day: s.time.day };
  });
  expect(base.beaten).toBe(base.day);
  expect(base.bases).toEqual([expect.objectContaining({ cell, pref: KUMAMOTO })]);
  expect(base.bases[0]!.ammo).toBeGreaterThan(0);

  // --- 5. The days after: the prefecture is cleared nearest the capital first ---
  const first = await page.evaluate((p) => window.__game!.debug.prefSweep(p)!, KUMAMOTO);
  expect(first.beaten).toBe(true);
  expect(first.conquered).toBe(false);
  expect(first.cells[0]).toBe(cell);
  const n = first.cells.length;
  /** Day (after the fall) each cell, nearest the capital first, first had no zombies; -1 never had any. */
  const emptyOn: number[] = first.z.map((z) => (z <= 0 ? -1 : Infinity));
  let conqueredOn = -1;
  for (let d = 1; d <= 12 && conqueredOn < 0; d++) {
    await page.evaluate(() => window.__game!.debug.passDays(1));
    await steps(page, 1);
    const now = await page.evaluate((p) => window.__game!.debug.prefSweep(p)!, KUMAMOTO);
    now.z.forEach((z, i) => {
      if (z <= 0 && emptyOn[i] === Infinity) emptyOn[i] = d;
    });
    if (now.conquered) conqueredOn = d;
  }
  console.log(`[b1] kumamoto: ${n} cells, conquered ${conqueredOn} days after the fall; days the cells were emptied (nearest first): ${emptyOn.join(' ')}`);
  expect(conqueredOn).toBeGreaterThanOrEqual(9);
  expect(conqueredOn).toBeLessThanOrEqual(11);
  const had = emptyOn.filter((d) => d >= 0);
  expect(had.every((d) => Number.isFinite(d))).toBe(true);
  const third = Math.max(1, Math.floor(had.length / 3));
  const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
  expect(mean(had.slice(0, third))).toBeLessThan(mean(had.slice(-third)));
  const last = await page.evaluate((p) => window.__game!.debug.prefSweep(p)!, KUMAMOTO);
  expect(last.z.every((z) => z === 0)).toBe(true);
  expect(last.intel.every((v) => v >= 1)).toBe(true);

  // --- 6. 制覇 1 / N in the objectives ---
  await sync(page);
  const need = await page.evaluate(() => {
    const s = window.__game!.state!;
    return Object.keys(s.bosses!.conquered).length;
  });
  expect(need).toBe(1);
  const objectives = page.getByTestId('objectives-show');
  if (await objectives.isVisible()) await objectives.click();
  await expect(page.getByTestId('objectives-nation')).toContainText(/制覇 1 \/ \d+（全 47）/);

  // --- 7. The strategic map: yellow-green, the border and 「制覇」 ---
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'world' }));
  await expect(page.getByTestId('mode-world')).toBeVisible();
  await expect(page.getByTestId('map-clear-legend')).toBeVisible();
  const canvas = page.getByTestId('map-canvas');
  await expect(canvas).toHaveAttribute('data-scale', /\d/);
  await sync(page);
  await page.screenshot({ path: 'test-results/b1-kuma-map.png' });
  // Cells of the prefecture: how many are painted yellow-green (any pixel of the cell's own box: the
  // place names, the thick border of the conquest and the markers lie over parts of them).
  const painted = await page.evaluate((cells) => {
    const s = window.__game!.state!;
    const el = document.querySelector<HTMLCanvasElement>('[data-testid=map-canvas]')!;
    const ctx = el.getContext('2d')!;
    const k = el.width / el.getBoundingClientRect().width;
    const scale = Number(el.dataset.scale);
    const w = s.world.gridW;
    let green = 0;
    let seen = 0;
    for (const id of cells) {
      const x0 = Math.ceil((Number(el.dataset.ox) + (id % w) * scale) * k);
      const y0 = Math.ceil((Number(el.dataset.oy) + Math.floor(id / w) * scale) * k);
      const n = Math.max(1, Math.floor(scale * k) - 1);
      if (x0 < 0 || y0 < 0 || x0 + n > el.width || y0 + n > el.height) continue;
      const px = ctx.getImageData(x0, y0, n, n).data;
      seen++;
      for (let i = 0; i < px.length; i += 4) {
        if (Math.abs(px[i]! - 0xa6) < 12 && Math.abs(px[i + 1]! - 0xd8) < 12 && Math.abs(px[i + 2]! - 0x4a) < 12) {
          green++;
          break;
        }
      }
    }
    return { green, seen, scale };
  }, first.cells);
  console.log(`[b1] strategic map (${painted.scale} px a cell): ${painted.green} of ${painted.seen} Kumamoto cells painted yellow-green`);
  expect(painted.seen).toBeGreaterThan(5);
  expect(painted.green / painted.seen).toBeGreaterThan(0.9);
  // The cell's own box: the conquered prefecture.
  const at = await page.evaluate((id) => {
    const s = window.__game!.state!;
    const el = document.querySelector<HTMLElement>('[data-testid=map-canvas]')!;
    const scale = Number(el.dataset.scale);
    const w = s.world.gridW;
    return { x: Number(el.dataset.ox) + ((id % w) + 0.5) * scale, y: Number(el.dataset.oy) + (Math.floor(id / w) + 0.5) * scale };
  }, first.cells[Math.floor(n / 2)]!);
  await canvas.click({ position: at });
  await expect(page.getByTestId('info-boss')).toHaveAttribute('data-conquered', '1');
  await expect(page.getByTestId('info-boss')).toContainText('制覇');
  await page.screenshot({ path: 'test-results/b1-kuma-map-info.png' });

  expect(errors).toEqual([]);
});

for (const id of OTHERS) {
  test(`${id}: appears, wakes and falls (perf of the fight)`, async ({ page }) => {
    test.setTimeout(600_000);
    const errors = trackErrors(page);
    const { cell } = await startAt(page, id);
    await expect(page.getByTestId('hud-boss-guide')).toHaveAttribute('data-boss', id);
    await expect(page.getByTestId('hud-boss-guide')).toContainText('縄張りまで');
    const info = await page.evaluate(() => window.__game!.debug.bossInfo()!);
    expect(info.boss).toBe(id);
    expect(info.bodies.every((b) => b.state === 'sleep')).toBe(true);

    await walkInto(page);
    await expect(page.getByTestId('hud-boss')).toBeVisible();
    await expect(page.getByTestId('hud-boss-bar')).toHaveCount(info.bodies.length);
    await steps(page, 90); // its minions come, it moves
    await lookAtBoss(page, FAR.includes(id) ? 90 : 70);
    await sync(page);
    await barsClear(page, page.viewportSize()!.width);
    await page.screenshot({ path: `test-results/b1-${id}-fight.png` });
    const perf = await sample(page);
    console.log(`[b1] ${id} awake, its minions out: ${line(perf)}`);
    withinBudget(perf);

    await page.evaluate(() => window.__game!.debug.hurtBoss(1.01));
    await steps(page, 2);
    await sync(page);
    await expect(page.getByTestId('hud-boss-beaten')).toBeVisible();
    await barsClear(page, page.viewportSize()!.width);
    await page.screenshot({ path: `test-results/b1-${id}-down.png` });
    const after = await page.evaluate(() => {
      const s = window.__game!.state!;
      return { bases: (s.bosses?.bases ?? []).map((b) => b.cell), beaten: Object.keys(s.bosses?.beaten ?? {}).map(Number) };
    });
    expect(after.bases).toEqual([cell]);
    expect(after.beaten).toEqual([info.pref]);
    expect(errors).toEqual([]);
  });
}

test.describe('narrow screen', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('360 px: the two shisa bars fit under the prompts, clear of the party list', async ({ page }) => {
    test.setTimeout(600_000);
    await startAt(page, 'shisa');
    await expect(page.getByTestId('hud-boss-guide')).toBeVisible();
    await page.screenshot({ path: 'test-results/b1-360-guide.png' });
    await walkInto(page);
    await steps(page, 30);
    await lookAtBoss(page, 90);
    await sync(page);
    await expect(page.getByTestId('hud-boss-bar')).toHaveCount(2);
    await barsClear(page, 360);
    for (const bar of await page.getByTestId('hud-boss-bar').all()) {
      const b = (await bar.boundingBox())!;
      expect(b.width).toBeGreaterThan(100);
      expect(b.x + b.width).toBeLessThanOrEqual(360);
    }
    await page.screenshot({ path: 'test-results/b1-360-bars.png' });
  });
});

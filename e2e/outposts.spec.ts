import { expect, test, type Page } from '@playwright/test';

// G1: an outpost that runs itself. Found it, send three people along the road (on the road they
// count nowhere), go there, set its work, let the days pass: the residents feed themselves, build a
// field and a bunk, and the outpost holds more; the base's limit never counts them. Then the budget
// of a full tier-3 outpost (every facility, 24 residents) in its operation area.

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

async function startNewGame(page: Page): Promise<void> {
  await page.goto('/?seed=12&scenario=0&res=fixed');
  await page.getByTestId('new-game').click();
  await expect(page.getByTestId('intro')).toBeVisible();
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.__game!.state!.flags.unlockAll = true;
  });
}

/** Run the simulation by hand (much faster than waiting for software-rendered frames). */
const runSim = (page: Page, seconds: number, until?: string) => page.evaluate(([n, cond]) => {
  const g = window.__game!;
  const stop = cond ? (new Function('g', `return ${cond as string}`) as (x: typeof g) => boolean) : null;
  for (let i = 0; i < (n as number) * 60; i++) {
    g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
    if (stop && i % 30 === 0 && stop(g)) return true;
  }
  return false;
}, [seconds, until ?? null] as const);

/** Game minutes at once (the clock and the minute / hour / day hooks; what the time skip does). */
const skip = (page: Page, minutes: number) => page.evaluate((m) => {
  const g = window.__game!;
  g.state!.flags.skipMinutes = m;
  g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
}, minutes);

/** People by where they are: at home (with the player's party), on the road, in an outpost. */
const whereabouts = (page: Page) => page.evaluate(() => {
  const s = window.__game!.state!;
  const n = { home: 0, transit: 0, outpost: 0 };
  for (const x of s.colony.survivors) {
    if (x.location.kind === 'transit') n.transit++;
    else if (x.location.kind === 'outpost') n.outpost++;
    else n.home++;
  }
  return n;
});

/** Open the strategic map on a cell (its info panel). */
async function mapOn(page: Page, cell: number): Promise<void> {
  if (!(await page.getByTestId('map-canvas').isVisible())) await page.keyboard.press('KeyM');
  const canvas = page.getByTestId('map-canvas');
  await expect(canvas).toHaveAttribute('data-scale', /\d/);
  const at = await page.evaluate((c) => {
    const el = document.querySelector<HTMLElement>('[data-testid=map-canvas]')!;
    const scale = Number(el.dataset.scale);
    const w = window.__game!.state!.world.gridW;
    return { x: Number(el.dataset.ox) + ((c % w) + 0.5) * scale, y: Number(el.dataset.oy) + (Math.floor(c / w) + 0.5) * scale };
  }, cell);
  await canvas.click({ position: at });
}

test('an outpost that runs itself: three people on the road, its work set there, a field and a bunk built, the base\'s limit unchanged', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await startNewGame(page);
  const target = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    const w = s.world.gridW;
    const cell = [1, -1, w, -w].map((d) => s.player.cell + d).find((id) => s.world.cells.Z[id]! >= 0)!;
    s.world.cells.Z[cell] = 6; // cleared
    s.world.cells.visited[cell] = true;
    s.world.cells.intel[cell] = 2;
    g.debug.give('ears', 200);
    g.debug.give('wood', 40);
    g.debug.give('ammo', 200);
    g.debug.give('food', 60);
    g.debug.addSurvivors(5, 'farming');
    s.player.hp = 1e9;
    return cell;
  });
  const before = await whereabouts(page);

  // Found it on the map: the marker reads "1/4" (the founding guard).
  await mapOn(page, target);
  await page.getByTestId('outpost-found').click();
  await expect(page.getByTestId('outpost-label')).toHaveAttribute('data-n', '1');
  await expect(page.getByTestId('outpost-label')).toHaveAttribute('data-cap', '4');
  await expect(page.getByTestId('outpost-label')).toContainText('1/4');

  // Its screen from the base: everything but moving people is greyed out, with the reason.
  await page.getByTestId('outpost-open').click();
  await expect(page.getByTestId('outpost-screen')).toBeVisible();
  await expect(page.getByTestId('outpost-screen')).toHaveAttribute('data-present', 'false');
  await expect(page.getByTestId('outpost-locked')).toContainText('駐屯地にいるときだけ指示できる');
  await expect(page.getByTestId('role-preset-grow')).toBeDisabled();
  await expect(page.getByTestId('role-food')).toBeDisabled();
  await expect(page.getByTestId('fac-first-field')).toBeDisabled();

  // Three people from the base: they set off along the road and count nowhere on the way.
  for (let i = 0; i < 3; i++) {
    const id = await page.evaluate(() => {
      const s = window.__game!.state!;
      return s.colony.survivors.find((x) => x.location.kind === 'home' && x.status === 'ok' && x.job === 'farming')!.id;
    });
    await page.getByTestId('outpost-send').selectOption(String(id));
    await expect.poll(() => page.evaluate((x) => window.__game!.state!.colony.survivors.find((p) => p.id === x)!.location.kind, id)).toBe('transit');
  }
  const onRoad = await whereabouts(page);
  expect(onRoad).toEqual({ home: before.home - 4, transit: 3, outpost: 1 });
  await page.getByTestId('tab-people').click();
  await expect(page.getByTestId('survivor-row').filter({ hasText: '移動中' })).toHaveCount(3);
  await page.screenshot({ path: 'test-results/outposts-on-the-road.png' });

  // They arrive (one cell of road): the outpost is full at tier 1.
  await runSim(page, 240, 'g.state.colony.survivors.every((x) => x.location.kind !== "transit")');
  expect(await whereabouts(page)).toEqual({ home: before.home - 4, transit: 0, outpost: 4 });

  // Go there (fast travel from the map) and set its work: the screen comes alive.
  await mapOn(page, target);
  await page.getByTestId('travel-fast').click();
  await runSim(page, 90, 'g.state.world.travel === null && g.state.player.cell !== g.state.world.homeCell');
  await page.waitForFunction((cell) => window.__game?.map != null && window.__game.state!.tactical?.cell === cell, target, { timeout: 60_000 });
  await page.evaluate(() => {
    const s = window.__game!.state!;
    s.player.hp = 1e9;
    // Wood the scavengers would bring in over a few days (debug: resources may be advanced).
    s.world.outposts[0]!.stock = { ...s.world.outposts[0]!.stock, wood: 40 };
  });
  await mapOn(page, target);
  await page.getByTestId('outpost-open').click();
  await page.getByTestId('tab-outposts').click();
  await expect(page.getByTestId('outpost-screen')).toHaveAttribute('data-present', 'true');
  await expect(page.getByTestId('outpost-locked')).toHaveCount(0);
  await page.getByTestId('role-preset-grow').click();
  await expect.poll(() => page.evaluate(() => window.__game!.state!.world.outposts[0]!.roles)).toEqual({ defense: 20, food: 30, scavenge: 25, build: 25 });
  // The build order is a queue: what the builders can start goes up at once and leaves it.
  const planned = () => page.evaluate(() => {
    const x = window.__game!.state!.world.outposts[0]!;
    return [x.building?.id ?? '-', ...(x.priority ?? [])].join(',');
  });
  await page.getByTestId('fac-first-field').click();
  await expect.poll(planned).toMatch(/field/);
  await page.getByTestId('fac-first-bunk').click();
  await expect.poll(planned).toMatch(/^(field,bunk|bunk,field)/);
  await expect(page.getByTestId('outpost-roles-now')).toContainText('建設');
  await page.screenshot({ path: 'test-results/outposts-screen.png' });
  // 360 px wide: nothing sticks out sideways (the sliders, the facility rows, the selects wrap).
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByTestId('outpost-roles').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/outposts-screen-360.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid=outpost-screen]')!;
    return el.scrollWidth <= el.clientWidth + 1;
  })).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });

  // Days pass (the time skip): food made, a field and a bunk up, room for two more.
  const food0 = await page.evaluate(() => window.__game!.state!.world.outposts[0]!.stock?.food ?? 0);
  let made = 0;
  for (let d = 0; d < 8; d++) {
    await skip(page, 1440);
    made += await page.evaluate(() => window.__game!.state!.world.outposts[0]!.report?.food ?? 0);
    const f = await page.evaluate(() => window.__game!.state!.world.outposts[0]!.facilities ?? {});
    if ((f.field ?? 0) >= 1 && (f.bunk ?? 0) >= 1) break;
  }
  const o = await page.evaluate(() => {
    const x = window.__game!.state!.world.outposts[0]!;
    return { facilities: x.facilities, n: x.garrison.length, hungry: x.hungryDays, food: x.stock!.food };
  });
  console.log(`outpost after the days: ${JSON.stringify(o)}, food made ${made.toFixed(1)} (from ${food0.toFixed(1)})`);
  expect(made).toBeGreaterThan(0);
  expect(o.facilities?.field).toBeGreaterThanOrEqual(1);
  expect(o.facilities?.bunk).toBeGreaterThanOrEqual(1);
  expect(o.n).toBe(4);
  expect(o.hungry).toBe(0);
  await expect(page.getByTestId('outpost-screen')).toHaveAttribute('data-cap', '6');
  await expect(page.getByTestId('fac-field')).toHaveAttribute('data-count', '1');

  // The base's limit counts the people at home only.
  const pop = await page.evaluate(() => {
    const s = window.__game!.state!;
    const home = s.colony.survivors.filter((x) => x.location.kind !== 'outpost' && !(x.location.kind === 'transit' && x.location.to !== null)).length;
    return { home, all: s.colony.survivors.length };
  });
  expect(pop.all - pop.home).toBe(4);
  // (the tab's line is homePopulation / populationCap: residents are not in it)
  await expect(page.getByTestId('home-pop')).toContainText(`本拠の人口 ${pop.home} / 30`);
  // The marker on the map: 4/6 and the food left.
  await mapOn(page, target);
  await expect(page.getByTestId('outpost-label')).toHaveAttribute('data-cap', '6');
  await expect(page.getByTestId('outpost-label')).toContainText('4/6');
  await page.screenshot({ path: 'test-results/outposts-map-label.png' });

  // The compound in its area: the field, the hut, the residents.
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const g = window.__game!;
    g.debug.setClock(10);
    const [cx, cz] = g.debug.outpostSite()!;
    // From the south, past the field strips, looking north over the compound.
    g.debug.teleport(cx, cz + 24, 0, -0.18);
    g.dispatch({ type: 'setMode', mode: 'tactical' });
  });
  await expect(page.getByTestId('mode-tactical')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const p = window.__game!.state!.player;
    p.yaw = 0;
    p.pitch = -0.18;
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/outposts-compound.png' });
  expect(errors).toEqual([]);
});

test('budget: a tier-3 outpost with every facility and 24 residents in its area', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await startNewGame(page);
  const target = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    const w = s.world.gridW;
    const cell = [1, -1, w, -w].map((d) => s.player.cell + d).find((id) => s.world.cells.Z[id]! >= 0)!;
    s.world.cells.Z[cell] = 6;
    s.world.cells.visited[cell] = true;
    s.world.cells.intel[cell] = 2;
    g.debug.give('ears', 300);
    g.debug.give('wood', 40);
    g.debug.give('food', 200);
    g.debug.addSurvivors(1, 'defense');
    g.dispatch({ type: 'foundOutpost', cell });
    g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const o = s.world.outposts[0]!;
    o.tier = 3;
    // Every facility as many times as tier 3 allows.
    o.facilities = { bunk: 3, wall: 3, field: 4, store: 2, watchtower: 1, workshop: 1 };
    o.stock = { ...o.stock, food: 200, wood: 100 };
    o.ammo = 400;
    // 23 more residents, straight in (all four roles).
    const ids = g.debug.addSurvivors(23, 'idle');
    for (const id of ids) {
      const p = s.colony.survivors.find((x) => x.id === id)!;
      p.location = { kind: 'outpost', id: o.id };
      p.task = null;
      o.garrison.push(id);
    }
    const roles = ['defense', 'food', 'scavenge', 'build'] as const;
    o.garrison.forEach((id, i) => (s.colony.survivors.find((x) => x.id === id)!.role = roles[i % 4]));
    s.player.hp = 1e9;
    return { cell, n: o.garrison.length };
  });
  expect(target.n).toBe(24);
  // Into its area the way the game goes there: fast travel from the base.
  await mapOn(page, target.cell);
  await page.getByTestId('travel-fast').click();
  await runSim(page, 90, 'g.state.world.travel === null && g.state.player.cell !== g.state.world.homeCell');
  await page.waitForFunction((cell) => window.__game?.map != null && window.__game.state!.tactical?.cell === cell, target.cell, { timeout: 60_000 });
  await page.keyboard.press('Escape');
  const results: Record<string, { calls: number; triangles: number; tick: number; draw: number; worst: number; drawn: number }> = {};
  for (const [label, hour] of [['work', 10], ['evening', 19], ['night', 23]] as const) {
    const r = await page.evaluate(async (h) => {
      const g = window.__game!;
      const s = g.state!;
      g.debug.setClock(h);
      s.player.hp = 1e9;
      const [cx, cz] = g.debug.outpostSite()!;
      // From the south, looking over the compound (everything in view).
      g.debug.teleport(cx, cz + 26, 0, -0.22);
      g.dispatch({ type: 'setMode', mode: 'tactical' });
      for (let i = 0; i < 30; i++) {
        g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
        g.renderer.draw(s, 0, 1 / 60);
      }
      for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((res) => setTimeout(res, 50));
      let t0 = performance.now();
      for (let i = 0; i < 600; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
      const tick = (performance.now() - t0) / 600;
      const times: number[] = [];
      for (let i = 0; i < 20; i++) {
        t0 = performance.now();
        g.renderer.draw(s, 0, 1 / 60);
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      const info = g.debug.renderInfo();
      return { calls: info.calls, triangles: info.triangles, tick, draw: times[10]!, worst: times[19]!, drawn: s.world.outposts[0]!.garrison.length };
    }, hour);
    results[label] = r;
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/outposts-budget-${label}.png` });
    console.log(`tier-3 outpost (${label}): ${r.calls} draw calls, ${r.triangles} triangles, sim step ${r.tick.toFixed(2)} ms + draw ${r.draw.toFixed(2)} ms (median of 20; worst ${r.worst.toFixed(2)})`);
  }
  for (const r of Object.values(results)) {
    expect(r.calls).toBeLessThan(150);
    expect(r.triangles).toBeLessThan(500_000);
    expect(r.tick + r.draw).toBeLessThan(4);
  }
  expect(errors).toEqual([]);
});

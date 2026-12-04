// E1: a sweep expedition from the command layer. Four people with rifles; the order screen shows
// both purposes side by side (the sweep: lower odds, more kills, more rounds); the sweep goes out,
// its marker on the strategic map is the sweep's; time passes, the party comes back, the cell's Z
// has fallen under 20 (cleared) and the log says so.

import { expect, test, type Page } from '@playwright/test';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

async function startNewGame(page: Page): Promise<void> {
  await page.getByTestId('new-game').click();
  await expect(page.getByTestId('intro')).toBeVisible();
  await page.getByTestId('intro-skip').click();
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await page.getByTestId('start-0').click();
}

const row = async (page: Page, purpose: string): Promise<{ p: number; kills: number; ammo: number }> => {
  const r = page.getByTestId(`exp-compare-${purpose}`);
  return { p: Number(await r.getAttribute('data-p')), kills: Number(await r.getAttribute('data-kills')), ammo: Number(await r.getAttribute('data-ammo')) };
};

test('sweep expedition: lower odds shown, sent, marked on the map, back with the cell cleared', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await page.goto('/?seed=12&scenario=0&res=fixed');
  await startNewGame(page);
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 60_000 });

  const ids = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.flags.unlockAll = true; // rifles for the party
    g.debug.addSurvivors(4, 'scavenging');
    s.colony.stock.ammo = 400;
    // Nobody on watch: keep the home cell quiet while the hours go by.
    s.world.cells.Z[s.world.homeCell!] = 0;
    s.tactical!.zombies.length = 0;
    return s.colony.survivors.map((x) => x.id);
  });
  expect(ids.length).toBe(4);

  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'command' }));
  await expect(page.getByTestId('command-panel')).toBeVisible();
  await page.getByTestId('tab-expedition').click();
  for (const id of ids) await page.getByTestId(`member-${id}`).check();
  // The first target: 60 zombies, scouted.
  const target = Number(await page.getByTestId('exp-target').inputValue());
  await page.evaluate((cell) => {
    const s = window.__game!.state!;
    s.world.cells.Z[cell] = 60;
    s.world.cells.intel[cell] = 2;
  }, target);
  await page.getByTestId('exp-weapon').selectOption('rifleArmor');
  await expect(page.getByTestId('exp-compare')).toBeVisible();

  // Both purposes side by side: the sweep comes back less often, kills more and takes more rounds.
  const scav = await row(page, 'scavenge');
  const sweep = await row(page, 'sweep');
  expect(sweep.p).toBeLessThan(scav.p);
  expect(sweep.kills).toBeGreaterThan(scav.kills);
  expect(sweep.kills).toBeLessThanOrEqual(60);
  expect(sweep.ammo).toBeGreaterThanOrEqual(scav.ammo);
  await page.getByTestId('exp-purpose-sweep').click();
  await expect(page.getByTestId('exp-estimate')).toHaveAttribute('data-purpose', 'sweep');
  await expect(page.getByTestId('exp-estimate')).toContainText(`${sweep.p}%`);
  await page.screenshot({ path: 'test-results/sweep-order.png' });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: 'test-results/sweep-order-360.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });

  const ammo0 = await page.evaluate(() => window.__game!.state!.colony.stock.ammo);
  await page.getByTestId('exp-send').click();
  await expect(page.getByTestId('expedition-running')).toHaveCount(1);
  await expect(page.getByTestId('expedition-running')).toHaveAttribute('data-purpose', 'sweep');
  await expect(page.getByTestId('expedition-running')).toContainText('掃討');
  const out = await page.evaluate(() => {
    const s = window.__game!.state!;
    const e = s.world.expeditions[0]!;
    return { purpose: e.purpose, rounds: e.rounds ?? 0, ammo: s.colony.stock.ammo };
  });
  expect(out.purpose).toBe('sweep');
  expect(Math.abs(out.ammo - (ammo0 - out.rounds))).toBeLessThan(1); // the workshop keeps making rounds meanwhile
  expect(out.rounds).toBe(sweep.ammo);

  // The strategic map: the party's marker and the legend name it a sweep.
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'world' }));
  await expect(page.getByTestId('mode-world')).toBeVisible();
  await expect(page.getByTestId('map-marker-legend')).toContainText('掃討班');
  await page.screenshot({ path: 'test-results/sweep-map.png' });

  // Time passes (game minutes = sim seconds) until the party is back.
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'command' }));
  const back = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    for (let i = 0; i < 24 * 60 * 4 && s.world.expeditions.length > 0; i++) {
      s.tactical!.zombies.length = 0;
      g.sim.tick(s, 0.25, { ...g.debug.noInput });
    }
    return { left: s.world.expeditions.length };
  });
  expect(back.left).toBe(0);
  const z = await page.evaluate((cell) => window.__game!.state!.world.cells.Z[cell]!, target);
  expect(z).toBeLessThan(20);
  await page.getByTestId('tab-log').click();
  await expect(page.getByTestId('colony-log')).toContainText('体を倒した');
  await expect(page.getByTestId('colony-log')).toContainText('掃討済みになった');
  await page.screenshot({ path: 'test-results/sweep-log.png' });
  expect(errors).toEqual([]);
});

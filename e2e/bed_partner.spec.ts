import { expect, test, type Browser, type Page } from '@playwright/test';

// N1: the partner and the bed. A new game: she waits by the headquarters and calls; talking to her
// asks for her name ("ユイ"), which then shows in the people list and the log, and the hints become
// her lines. The bed in the headquarters' bedroom cannot be slept in before the night's attack (the
// reason is shown); once the attack is repelled, E there runs the night fast to 5:00 the next day
// (the colony keeps its books meanwhile). In a room of two, one in bed waits for the other.
// Screenshots: test-results/n1-*.png (also at 360 px).

function trackErrors(page: Page, tag = ''): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${tag}${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${tag}${String(err)}`));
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

/** Stand at the headquarters' bed (facing nothing in particular). */
async function toBed(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__game!;
    const bed = g.debug.beds().find((b) => b.at === 'home')!;
    g.debug.teleport(bed.pos[0], bed.pos[2], 0, 0, bed.pos[1]);
  });
}

/** One press of E (debug input: headless browsers have no pointer lock). */
async function pressE(page: Page): Promise<void> {
  // Held until two frames have read it: without a GPU a frame can take longer than a fixed 200 ms.
  const f0 = await page.evaluate(() => {
    window.__game!.debug.setInput({ interact: true });
    return window.__game!.debug.renderInfo().frames;
  });
  await page.waitForFunction((f) => window.__game!.debug.renderInfo().frames >= f + 2, f0, { timeout: 30_000 });
  await page.evaluate(() => window.__game!.debug.setInput(null));
}

test('N1: the partner is named ユイ; no sleep before the raid (with the reason); after it, the night passes to 5:00', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);

  // --- 1. She is there, by the headquarters, unnamed, and the first hint is hers ---
  const mate = await page.evaluate(() => {
    const s = window.__game!.state!;
    const p = s.colony.survivors.find((x) => x.partner)!;
    return { n: s.colony.survivors.length, name: p.name, trait: p.trait, wage: p.wage, named: s.flags.partnerNamed === true };
  });
  expect(mate.n).toBe(1);
  expect(mate.trait).toBe('partner');
  expect(mate.named).toBe(false);
  const hint = page.getByTestId('hint-line');
  await expect(hint).toHaveAttribute('data-hint', 'move');
  await expect(hint).toHaveAttribute('data-speaker', mate.name);
  await expect(page.getByTestId('hint-speaker')).toHaveText(mate.name);
  await expect(hint).toContainText('話しかけて');

  // Walk up to her (she waits outside the headquarters' door).
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    for (let i = 0; i < 60 * 20; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const p = s.colony.survivors.find((x) => x.partner)!;
    g.debug.teleport(p.pos[0] + 1.2, p.pos[1], Math.atan2(1.2, 0), 0);
  });
  await sync(page);
  await expect(page.getByTestId('hud-act')).toHaveAttribute('data-kind', 'partner');
  await expect(page.getByTestId('hud-act')).toContainText(`${mate.name}に話しかける`);
  await page.screenshot({ path: 'test-results/n1-partner-call.png' });

  // --- 2. Talk: the name field, with candidates; at 360 px it fits ---
  await page.setViewportSize({ width: 360, height: 720 });
  await pressE(page);
  await expect(page.getByTestId('partner-dialog')).toBeVisible();
  await expect(page.getByTestId('partner-pick')).toHaveCount(6);
  const box = (await page.getByTestId('partner-dialog').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await page.screenshot({ path: 'test-results/n1-name-360.png' });
  // A candidate fills the field; typing replaces it.
  await page.getByTestId('partner-pick').filter({ hasText: 'ハル' }).click();
  await expect(page.getByTestId('partner-name')).toHaveValue('ハル');
  await page.getByTestId('partner-name').fill('ユイ');
  await page.getByTestId('partner-ok').click();
  await expect(page.getByTestId('partner-line')).toContainText('「ユイ」と呼ぶと');
  await page.waitForFunction(() => window.__game!.state!.flags.partnerNamed === true);
  await expect(page.getByTestId('partner-dialog')).toBeHidden({ timeout: 10_000 });
  await page.setViewportSize({ width: 1280, height: 720 });
  expect(await page.evaluate(() => window.__game!.state!.colony.survivors.find((x) => x.partner)!.name)).toBe('ユイ');
  // Her name on the hints from now on.
  await sync(page);
  await expect(hint).toHaveAttribute('data-speaker', 'ユイ');
  await page.screenshot({ path: 'test-results/n1-hint-yui.png' });

  // --- 3. The people list and the log ---
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('command-panel')).toBeVisible();
  await page.getByTestId('tab-people').click();
  const row = page.locator('[data-testid="survivor-row"][data-partner="true"]');
  await expect(row.getByTestId('survivor-name')).toHaveText('ユイ');
  await expect(row).toContainText('相棒');
  await page.screenshot({ path: 'test-results/n1-people.png' });
  await page.getByTestId('tab-log').click();
  await expect(page.getByTestId('command-panel')).toContainText('ユイと本拠に着いた');
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('mode-tactical')).toBeVisible();

  // --- 4. 20:00, the night's visitors still to come: the bed says why not ---
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.player.hp = 1e9;
    s.tactical!.spawnT = 1e9;
    g.debug.clearZombies(512, 512, 2000);
    g.debug.setClock(20);
    for (let i = 0; i < 10; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    s.world.cells.Z[s.world.homeCell!] = 40;
  });
  await toBed(page);
  await sync(page);
  await expect(page.getByTestId('hud-act')).toHaveAttribute('data-kind', 'bed');
  await expect(page.getByTestId('hud-act')).toHaveAttribute('data-blocked', 'bedRaidComing');
  await expect(page.getByTestId('hud-act')).toContainText('今夜の襲来がまだ来ていない');
  await pressE(page);
  await expect(page.getByTestId('hud-toast')).toContainText('今夜の襲来がまだ来ていない');
  expect(await page.evaluate(() => window.__game!.state!.sleep ?? null)).toBeNull();
  await page.screenshot({ path: 'test-results/n1-bed-blocked.png' });
  await page.setViewportSize({ width: 360, height: 720 });
  await sync(page);
  const prompt = (await page.getByTestId('hud-act').boundingBox())!;
  expect(prompt.x).toBeGreaterThanOrEqual(0);
  expect(prompt.x + prompt.width).toBeLessThanOrEqual(360);
  await page.screenshot({ path: 'test-results/n1-bed-blocked-360.png' });
  await page.setViewportSize({ width: 1280, height: 720 });

  // --- 5. 22:00: the raid comes and is put down ---
  const raid = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    g.debug.setClock(21.95);
    let started = false;
    for (let i = 0; i < 60 * 600 && !(started && !s.build.raid); i++) {
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
      if (s.build.raid) {
        started = true;
        for (const z of s.tactical!.zombies) {
          if (!z.raid || z.state === 'down') continue;
          z.state = 'down';
          z.t = 0;
          z.hp = 0;
          z.corpseId = s.nextId++;
        }
      }
    }
    return { started, over: !s.build.raid, last: s.build.lastRaid, minute: s.time.minute };
  });
  expect(raid.started).toBe(true);
  expect(raid.over).toBe(true);
  expect(raid.last?.repelled).toBe(true);

  // --- 6. Now the bed: the night runs fast to 5:00 the next day ---
  await toBed(page);
  await sync(page);
  await expect(page.getByTestId('hud-act')).toHaveAttribute('data-kind', 'bed');
  await expect(page.getByTestId('hud-act')).toHaveAttribute('data-blocked', '');
  await expect(page.getByTestId('hud-act')).toContainText('朝まで眠る');
  await page.screenshot({ path: 'test-results/n1-bed-ready.png' });
  const before = await page.evaluate(() => {
    const s = window.__game!.state!;
    return { day: s.time.day, minute: s.time.minute, ledger: s.colony.ledger.length, lastMinute: s.colony.lastMinute, food: s.colony.stock.food };
  });
  await pressE(page);
  await page.waitForFunction(() => window.__game!.state!.sleep != null, null, { timeout: 10_000 });
  await expect(page.getByTestId('sleep-overlay')).toHaveAttribute('data-asleep', 'true');
  await page.screenshot({ path: 'test-results/n1-asleep.png' });
  await page.waitForFunction(() => window.__game!.state!.sleep == null, null, { timeout: 120_000 });
  const after = await page.evaluate(() => {
    const s = window.__game!.state!;
    return { day: s.time.day, minute: s.time.minute, ledger: s.colony.ledger.length, lastMinute: s.colony.lastMinute, food: s.colony.stock.food };
  });
  console.log(`[n1] slept from day ${before.day} ${before.minute} to day ${after.day} ${after.minute}; ledger ${before.ledger} -> ${after.ledger}; food ${before.food.toFixed(1)} -> ${after.food.toFixed(1)}`);
  expect(after.day).toBe(before.day + 1);
  expect(after.minute).toBeGreaterThanOrEqual(300);
  expect(after.minute).toBeLessThan(310);
  expect(after.ledger).toBeGreaterThan(before.ledger); // the day was closed at midnight
  expect(after.lastMinute).toBeGreaterThan(before.lastMinute + 300);
  // The morning card fades after a moment; on a slow page it can be gone before this check.
  if (await page.getByTestId('sleep-overlay').isVisible()) {
    await expect(page.getByTestId('sleep-overlay')).toHaveAttribute('data-asleep', 'false');
    await expect(page.getByTestId('sleep-clock')).toHaveText(`${after.day}日目 05:00`);
    await page.screenshot({ path: 'test-results/n1-morning.png' });
  }
  await expect(page.getByTestId('sleep-overlay')).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId('hud-day')).toContainText(String(after.day));
  expect(errors).toEqual([]);
});

async function newPage(browser: Browser, query: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage();
  await page.goto(`/?res=fixed${query}`);
  await expect(page.getByTestId('title-screen')).toBeVisible();
  return page;
}

const ready = (page: Page) => page.waitForFunction(() => window.__game?.state != null && window.__game?.map != null, null, { timeout: 120_000 });

test('N1: two players — the host in bed waits for the guest; both in bed, the night passes to 5:00', async ({ browser }) => {
  test.setTimeout(600_000);
  const host = await newPage(browser, '&seed=4242');
  const guest = await newPage(browser, '');
  const errors = [...trackErrors(host, 'host: '), ...trackErrors(guest, 'guest: ')];

  await host.getByTestId('open-multiplayer').click();
  await host.getByTestId('mp-name').fill('ホスト');
  await host.getByTestId('mp-create').click();
  await expect(host.getByTestId('mp-lobby')).toBeVisible();
  const code = (await host.getByTestId('mp-room-code').textContent())!.trim();
  await guest.getByTestId('open-multiplayer').click();
  await guest.getByTestId('mp-name').fill('ゲスト');
  await guest.getByTestId('mp-code').fill(code);
  await guest.getByTestId('mp-join').click();
  await expect(guest.getByTestId('mp-lobby')).toBeVisible();
  await guest.getByTestId('mp-ready').click();
  await expect(host.getByTestId('mp-start')).toBeEnabled();
  await host.getByTestId('mp-start').click();
  await host.getByTestId('intro-skip').click();
  await host.getByTestId('start-0').click();
  await ready(host);
  await ready(guest);
  const guestId = await guest.evaluate(() => window.__game!.net.view.selfId);
  const hostCell = await host.evaluate(() => window.__game!.state!.tactical!.cell);
  await expect.poll(() => host.evaluate((id) => window.__game!.state!.players?.[String(id)]?.cell, guestId), { timeout: 30_000 }).toBe(hostCell);

  // Only the host has a partner.
  expect(await host.evaluate(() => window.__game!.state!.colony.survivors.filter((x) => x.partner).length)).toBe(1);

  // A quiet night after the attack: 23:00, nobody left in the cell to come.
  await host.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.world.cells.Z[s.world.homeCell!] = 0;
    s.tactical!.spawnT = 1e9;
    g.debug.clearZombies(512, 512, 2000);
    g.debug.setClock(23);
  });
  // Both walk to the bed; the host lies down first.
  await toBed(host);
  await toBed(guest);
  await sync(host);
  await expect(host.getByTestId('hud-act')).toHaveAttribute('data-kind', 'bed');
  await pressE(host);
  await expect.poll(() => host.evaluate(() => window.__game!.state!.mp?.beds ?? []), { timeout: 10_000 }).toHaveLength(1);
  expect(await host.evaluate(() => window.__game!.state!.sleep ?? null)).toBeNull();
  await expect(host.getByTestId('hud-bed-wait')).toHaveAttribute('data-n', '1');
  await expect(host.getByTestId('hud-bed-wait')).toHaveAttribute('data-of', '2');
  await expect(host.getByTestId('hud-bed-wait')).toContainText('ホスト が眠っています（1/2）');
  await expect(host.getByTestId('hud-act')).toContainText('起きる');
  await expect(guest.getByTestId('hud-bed-wait')).toContainText('ホスト が眠っています（1/2）');
  await host.screenshot({ path: 'test-results/n1-mp-host-waiting.png' });
  await guest.screenshot({ path: 'test-results/n1-mp-guest-sees.png' });
  // The clock still runs at its own pace meanwhile (nothing skipped).
  const day0 = await host.evaluate(() => window.__game!.state!.time.day);

  // The guest hears the night end (the event is forwarded).
  await guest.evaluate(() => {
    const w = window as unknown as { woke: string[] };
    w.woke = [];
    window.__game!.sim.events.tap((e) => {
      if (e.type === 'sleepEnded') w.woke.push(e.reason);
    });
  });
  // The guest lies down too: the night passes.
  await toBed(guest);
  await pressE(guest);
  await host.waitForFunction(() => window.__game!.state!.sleep != null || (window.__game!.state!.time.minute >= 300 && window.__game!.state!.time.minute < 330), null, { timeout: 20_000 });
  await host.waitForFunction(() => window.__game!.state!.sleep == null, null, { timeout: 120_000 });
  const end = await host.evaluate(() => ({ day: window.__game!.state!.time.day, minute: window.__game!.state!.time.minute, beds: window.__game!.state!.mp?.beds ?? [] }));
  expect(end.day).toBe(day0 + 1);
  expect(end.minute).toBeGreaterThanOrEqual(300);
  expect(end.minute).toBeLessThan(310);
  expect(end.beds).toHaveLength(0);
  await expect(host.getByTestId('sleep-clock')).toHaveText(`${end.day}日目 05:00`);
  await expect.poll(() => guest.evaluate(() => window.__game!.state!.time.day), { timeout: 20_000 }).toBe(end.day);
  await expect.poll(() => guest.evaluate(() => (window as unknown as { woke: string[] }).woke), { timeout: 20_000 }).toEqual(['morning']);
  await guest.screenshot({ path: 'test-results/n1-mp-guest-morning.png' });
  expect(errors).toEqual([]);
});

test('N1: budget — the base with the partner and her bubble in view, and the sim step while asleep', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  // Facing her from 8 m, her bubble up.
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    for (let i = 0; i < 60 * 20; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const p = s.colony.survivors.find((x) => x.partner)!;
    g.debug.teleport(p.pos[0] + 6, p.pos[1] + 5, Math.atan2(6, 5), 0.03);
  });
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
  const base = await sample();
  console.log(`[n1] base with the partner's bubble in view: ${line(base)}`);
  await page.screenshot({ path: 'test-results/n1-budget-bubble.png' });
  expect(base.calls).toBeLessThan(150);
  expect(base.triangles).toBeLessThan(500_000);
  expect(base.tick + base.draw).toBeLessThan(4);

  // Asleep: each step runs REST.bed.minutesPerStep game minutes through the hooks.
  const asleep = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.world.cells.Z[s.world.homeCell!] = 0;
    g.debug.setClock(23);
    for (let i = 0; i < 5; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const bed = g.debug.beds().find((b) => b.at === 'home')!;
    g.debug.teleport(bed.pos[0], bed.pos[2], 0, 0, bed.pos[1]);
    g.sim.tick(s, 1 / 60, { ...g.debug.noInput, interact: true });
    if (!s.sleep) return null;
    const times: number[] = [];
    for (let i = 0; i < 60 && s.sleep; i++) {
      const t0 = performance.now();
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return { steps: times.length, median: times[times.length >> 1]!, max: times[times.length - 1]! };
  });
  expect(asleep).not.toBeNull();
  console.log(`[n1] sim step while asleep (${asleep!.steps} steps of 5 game minutes): median ${asleep!.median.toFixed(3)} ms, max ${asleep!.max.toFixed(2)} ms`);
  expect(asleep!.median).toBeLessThan(4);
  expect(errors).toEqual([]);
});

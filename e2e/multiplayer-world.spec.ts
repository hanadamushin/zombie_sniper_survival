import { expect, test, type Browser, type Page } from '@playwright/test';

// MP3: three browsers in one room run one world together. The clock runs at the speed everyone
// chose (x10 only when all three pick it; one on x1 makes it x1). A move on the strategic map is a
// proposal: one refusal and nobody leaves; once all agree the party sets out on one route and
// arrives in the same area. Hiring, building and research are open to everyone in the shared colony,
// the result is the same on every screen, and the log says who did it. One guest's screen is 360 px
// wide (the proposal and the speed votes must fit).

function trackErrors(page: Page, tag: string): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${tag}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${tag}: ${String(err)}`));
  return errors;
}

async function newPage(browser: Browser, query: string, viewport: { width: number; height: number }): Promise<Page> {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto(`/?res=fixed${query}`);
  await expect(page.getByTestId('title-screen')).toBeVisible();
  return page;
}

const ready = (page: Page) => page.waitForFunction(() => window.__game?.state != null && window.__game?.map != null, null, { timeout: 120_000 });
const setMode = (page: Page, mode: 'tactical' | 'command' | 'world') => page.evaluate((m) => window.__game!.dispatch({ type: 'setMode', mode: m }), mode);

/** Open the strategic map on this page and click cell `cell`. */
async function pickCell(page: Page, cell: number): Promise<void> {
  await setMode(page, 'world');
  const canvas = page.getByTestId('map-canvas');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('data-scale', /\d/);
  const at = await page.evaluate((cell) => {
    const w = window.__game!.state!.world.gridW;
    const el = document.querySelector<HTMLElement>('[data-testid=map-canvas]')!;
    const scale = Number(el.dataset.scale);
    return { x: Number(el.dataset.ox) + ((cell % w) + 0.5) * scale, y: Number(el.dataset.oy) + (Math.floor(cell / w) + 0.5) * scale };
  }, cell);
  await canvas.click({ position: at });
  await expect(page.getByTestId('travel-go')).toBeVisible();
}

test('three players: the speed everyone chose, moving together by agreement, one shared colony', async ({ browser }) => {
  test.setTimeout(900_000);
  const host = await newPage(browser, '&seed=4343', { width: 1280, height: 720 });
  const guests = [await newPage(browser, '&netDelay=60', { width: 1280, height: 720 }), await newPage(browser, '&netDelay=60', { width: 360, height: 640 })];
  const pages = [host, ...guests];
  const names = ['ホスト', 'ベニ', 'ミドリ'];
  const errors = pages.flatMap((p, i) => trackErrors(p, names[i]!));

  // --- room ---
  await host.getByTestId('open-multiplayer').click();
  await host.getByTestId('mp-name').fill(names[0]!);
  await host.getByTestId('mp-create').click();
  await expect(host.getByTestId('mp-lobby')).toBeVisible();
  const code = (await host.getByTestId('mp-room-code').textContent())!.trim();
  for (let i = 0; i < 2; i++) {
    const g = guests[i]!;
    await g.getByTestId('open-multiplayer').click();
    await g.getByTestId('mp-name').fill(names[i + 1]!);
    await g.getByTestId('mp-code').fill(code);
    await g.getByTestId('mp-join').click();
    await expect(g.getByTestId('mp-lobby')).toBeVisible();
    await g.getByTestId('mp-ready').click();
  }
  await expect(host.getByTestId('mp-start')).toBeEnabled();
  await host.getByTestId('mp-start').click();
  await host.getByTestId('intro-skip').click();
  await host.getByTestId('start-0').click();
  for (const p of pages) await ready(p);
  const ids = await Promise.all(guests.map((g) => g.evaluate(() => window.__game!.net.view.selfId)));
  const home = await host.evaluate(() => window.__game!.state!.player.cell);
  await expect.poll(() => host.evaluate(() => Object.keys(window.__game!.state!.mp?.members ?? {}).length), { timeout: 30_000 }).toBe(3);
  for (const g of guests) await expect.poll(() => g.evaluate(() => Object.keys(window.__game!.state!.mp?.members ?? {}).length), { timeout: 30_000 }).toBe(3);
  // A quiet base for this test (it is about moving and the colony, not the fight).
  await host.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.world.cells.Z[s.world.homeCell!] = 0;
    g.debug.clearZombies(s.player.pos[0], s.player.pos[2], 2000);
  });

  // --- 1. the speed: x10 when all three choose it, x1 as soon as one goes back ---
  for (const p of pages) await setMode(p, 'command');
  for (const p of pages) await expect(p.getByTestId('mode-command')).toBeVisible();
  for (const p of pages) await expect(p.getByTestId('mp-speed-vote')).toHaveCount(3);
  await host.getByTestId('hud-speed-10').click();
  await guests[0]!.getByTestId('hud-speed-10').click();
  await host.waitForTimeout(800);
  expect(await host.evaluate(() => window.__game!.state!.time.speed)).toBe(1); // the third has not chosen
  await guests[1]!.getByTestId('hud-speed-10').click();
  await expect.poll(() => host.evaluate(() => window.__game!.state!.time.speed), { timeout: 10_000 }).toBe(10);
  for (const p of pages) {
    await expect(p.getByTestId('hud-speed')).toHaveAttribute('data-speed', '10', { timeout: 10_000 });
    await expect(p.locator('[data-testid=mp-speed-vote][data-speed="10"]')).toHaveCount(3, { timeout: 10_000 });
    await expect(p.getByTestId('hud-speed-10')).toHaveClass(/active/);
  }
  await host.screenshot({ path: 'test-results/mp3-speed-x10.png' });
  await guests[0]!.getByTestId('hud-speed-1').click();
  await expect.poll(() => host.evaluate(() => window.__game!.state!.time.speed), { timeout: 10_000 }).toBe(1);
  for (const p of pages) {
    await expect(p.getByTestId('hud-speed')).toHaveAttribute('data-speed', '1', { timeout: 10_000 });
    await expect(p.getByTestId('mp-speed-votes')).toHaveAttribute('data-agreed', 'false');
    await expect(p.locator(`[data-testid=mp-speed-vote][data-id="${ids[0]}"]`)).toHaveAttribute('data-speed', '1');
  }
  await guests[1]!.screenshot({ path: 'test-results/mp3-speed-votes-360.png' });
  await host.getByTestId('hud-speed-1').click();
  await guests[1]!.getByTestId('hud-speed-1').click();
  await expect.poll(() => host.evaluate(() => JSON.stringify(Object.values(window.__game!.state!.mp!.speeds))), { timeout: 10_000 }).toBe('[1,1,1]');

  // --- 2. a proposal one player refuses: nobody leaves ---
  const target = await host.evaluate(() => {
    const s = window.__game!.state!;
    const w = s.world.gridW;
    return [1, -1, w, -w].map((d) => s.player.cell + d).find((id) => s.world.cells.Z[id]! >= 0)!;
  });
  await pickCell(host, target);
  await expect(host.getByTestId('travel-go')).toHaveText('移動を提案する');
  await host.getByTestId('travel-go').click();
  for (const p of pages) await expect(p.getByTestId('mp-proposal')).toBeVisible({ timeout: 10_000 });
  for (const p of pages) await expect(p.getByTestId('mp-vote')).toHaveCount(3);
  await expect(guests[0]!.getByTestId('mp-proposal')).toContainText(names[0]!);
  await guests[0]!.getByTestId('mp-vote-yes').click();
  await expect(host.locator('[data-testid=mp-vote][data-yes=true]')).toHaveCount(2, { timeout: 10_000 });
  await expect(guests[1]!.locator('[data-testid=mp-vote][data-yes=true]')).toHaveCount(2, { timeout: 10_000 });
  await guests[1]!.screenshot({ path: 'test-results/mp3-proposal-360.png' });
  await host.screenshot({ path: 'test-results/mp3-proposal.png' });
  await guests[1]!.getByTestId('mp-vote-no').click();
  for (const p of pages) await expect(p.getByTestId('mp-proposal')).toBeHidden({ timeout: 10_000 });
  await host.waitForTimeout(2000);
  expect(await host.evaluate(() => ({ travel: window.__game!.state!.world.travel, cell: window.__game!.state!.player.cell }))).toEqual({ travel: null, cell: home });
  for (const g of guests) expect(await g.evaluate(() => window.__game!.state!.player.cell)).toBe(home);
  expect(await host.evaluate(() => window.__game!.state!.colony.log.some((e) => e.text === 'log.mpRefused'))).toBe(true);

  // --- 3. a guest proposes from its own map; everyone agrees (the host with O): all go and arrive together ---
  await setMode(host, 'command');
  await pickCell(guests[0]!, target);
  await expect(guests[0]!.getByTestId('travel-together')).toBeVisible();
  await guests[0]!.getByTestId('travel-go').click();
  await expect.poll(() => host.evaluate(() => window.__game!.state!.mp!.proposal?.by ?? null), { timeout: 10_000 }).toBe(ids[0]);
  await expect(host.getByTestId('mp-proposal')).toContainText(names[1]!);
  await host.keyboard.press('KeyO');
  await expect(host.locator('[data-testid=mp-vote][data-yes=true]')).toHaveCount(2, { timeout: 10_000 });
  expect(await host.evaluate(() => window.__game!.state!.world.travel)).toBeNull();
  await guests[1]!.getByTestId('mp-vote-yes').click();
  await expect.poll(() => host.evaluate(() => window.__game!.state!.world.travel?.to ?? null), { timeout: 10_000 }).toBe(target);
  for (const p of pages) await expect(p.getByTestId('mp-proposal')).toBeHidden({ timeout: 10_000 });
  await expect(guests[0]!.getByTestId('travel-status')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => host.evaluate(() => window.__game!.state!.player.cell), { timeout: 120_000 }).toBe(target);
  await host.waitForFunction((cell) => window.__game?.map != null && window.__game.state!.tactical?.cell === cell, target, { timeout: 60_000 });
  // Everyone is in the same area, beside the host, on the host's sim and on their own screens.
  await expect.poll(() => host.evaluate(() => Object.values(window.__game!.state!.players!).map((p) => p.cell).join(',')), { timeout: 30_000 }).toBe(`${target},${target}`);
  const hostPos = await host.evaluate(() => window.__game!.state!.player.pos);
  for (const g of guests) {
    await g.waitForFunction((cell) => window.__game?.map != null && window.__game.state!.tactical?.cell === cell && window.__game.state!.player.cell === cell, target, { timeout: 60_000 });
    const pos = await g.evaluate(() => window.__game!.state!.player.pos);
    expect(Math.hypot(pos[0] - hostPos[0], pos[2] - hostPos[2])).toBeLessThan(10);
  }
  await setMode(guests[0]!, 'tactical');
  await guests[0]!.waitForTimeout(800);
  await guests[0]!.screenshot({ path: 'test-results/mp3-arrived.png' });

  // --- 4. back home together (the host proposes, both agree) ---
  await pickCell(host, home);
  await host.getByTestId('travel-go').click();
  for (const g of guests) await expect(g.getByTestId('mp-vote-yes')).toBeVisible({ timeout: 10_000 });
  // B is in the field (the mouse is the gun's there): O agrees from the keyboard. C clicks.
  expect(await guests[0]!.evaluate(() => window.__game!.state!.mode)).toBe('tactical');
  await guests[0]!.keyboard.press('KeyO');
  await expect(host.locator('[data-testid=mp-vote][data-yes=true]')).toHaveCount(2, { timeout: 10_000 });
  await guests[1]!.getByTestId('mp-vote-yes').click();
  await expect.poll(() => host.evaluate(() => window.__game!.state!.player.cell), { timeout: 120_000 }).toBe(home);
  await host.waitForFunction((cell) => window.__game?.map != null && window.__game.state!.tactical?.cell === cell, home, { timeout: 60_000 });
  for (const g of guests) await g.waitForFunction((cell) => window.__game?.state?.player.cell === cell, home, { timeout: 60_000 });

  // --- 5. one colony: a guest hires, another lays a blueprint, the host starts research ---
  const cand = await host.evaluate(() => {
    const g = window.__game!;
    g.debug.give('ears', 2000);
    g.debug.clearZombies(g.state!.player.pos[0], g.state!.player.pos[2], 2000);
    return g.debug.addCandidates(2);
  });
  for (const p of pages) await setMode(p, 'command');
  // B hires: the button's price is what comes off the shared ears.
  await guests[0]!.getByTestId('tab-hire').click();
  const hireBtn = guests[0]!.getByTestId(`hire-${cand[0]}`);
  await expect(hireBtn).toBeVisible({ timeout: 10_000 });
  const fee = Number((await hireBtn.textContent())!.replace(/[^0-9]/g, ''));
  const earsBefore = await host.evaluate(() => window.__game!.state!.colony.stock.ears);
  await hireBtn.click();
  // C lays a palisade blueprint by the headquarters (what the build tool sends).
  const bp = await host.evaluate(() => {
    const s = window.__game!.state!;
    const hq = s.build.structures.find((x) => x.def === 'hq')!;
    return { tx: hq.tx - 5, ty: hq.ty + 9 };
  });
  await guests[1]!.evaluate((bp) => window.__game!.dispatch({ type: 'placeBlueprint', def: 'palisade', tx: bp.tx, ty: bp.ty, rot: 0 }), bp);
  // The host starts the first research node.
  await host.getByTestId('tab-research').click();
  await host.getByTestId('tech-F1').click();
  await host.getByTestId('tech-start').click();

  // The same colony on every screen.
  const colony = (p: Page) => p.evaluate((id) => {
    const s = window.__game!.state!;
    return {
      hired: s.colony.survivors.some((x) => x.id === id),
      palisades: s.build.structures.filter((x) => x.def === 'palisade').length,
      research: s.research.active.F?.id ?? null,
      who: s.colony.log.filter((e) => e.who).map((e) => `${e.who}:${e.text}`),
    };
  }, cand[0]!);
  await expect.poll(async () => (await colony(host)).hired && (await colony(host)).palisades > 0 && (await colony(host)).research === 'F1', { timeout: 15_000 }).toBe(true);
  expect(earsBefore - (await host.evaluate(() => window.__game!.state!.colony.stock.ears))).toBe(fee);
  const want = await colony(host);
  expect(want.who).toEqual(expect.arrayContaining([`${names[1]}:log.hired`, `${names[2]}:log.mpPlaced`, `${names[0]}:log.mpResearch`]));
  for (const g of guests) await expect.poll(async () => JSON.stringify(await colony(g)), { timeout: 15_000 }).toBe(JSON.stringify(want));
  // The log says who did what, on a guest's screen too.
  await guests[1]!.getByTestId('tab-log').click();
  const log = guests[1]!.getByTestId('colony-log');
  await expect(log).toContainText(`${names[1]}: `);
  await expect(log).toContainText(`${names[2]}: `);
  await expect(log).toContainText(`${names[0]}: `);
  await guests[1]!.screenshot({ path: 'test-results/mp3-log-360.png' });
  await guests[0]!.screenshot({ path: 'test-results/mp3-colony.png' });

  // --- 6. the host's time with three players at home ---
  await setMode(host, 'tactical');
  const perf = await host.evaluate(async () => {
    const g = window.__game!;
    const s = g.state!;
    for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 500));
    const a = g.debug.renderInfo();
    const steps: number[] = [];
    for (let i = 0; i < 120; i++) {
      const t0 = performance.now();
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput }, g.net.peerFrames());
      steps.push(performance.now() - t0);
    }
    const draws: number[] = [];
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        g.renderer.draw(s, 0, 1 / 60);
        draws.push(performance.now() - t0);
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    steps.sort((x, y) => x - y);
    draws.sort((x, y) => x - y);
    return { calls: a.calls, triangles: a.triangles, step: steps.reduce((x, y) => x + y, 0) / steps.length, stepMedian: steps[60]!, draw: draws[10]!, snapMs: g.net.debug.host()!.cost.snapMs };
  });
  console.log(`[mp3] host with 3 players at home: ${perf.calls} draw calls, ${perf.triangles} triangles, sim step ${perf.step.toFixed(3)} ms (median ${perf.stepMedian.toFixed(3)}) + draw submission ${perf.draw.toFixed(2)} ms + snapshot ${perf.snapMs.toFixed(2)} ms`);
  expect(perf.calls).toBeLessThan(150);
  expect(perf.triangles).toBeLessThan(500_000);
  expect(perf.step + perf.draw + perf.snapMs).toBeLessThan(4);

  expect(errors).toEqual([]);
});

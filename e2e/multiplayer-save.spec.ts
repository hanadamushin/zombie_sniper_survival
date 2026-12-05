import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

// MP4: three players play, the host saves, everyone leaves (the host last: the room closes with
// "the host saved"), the host continues the save in a new room, the two others come back with the new
// code and are in their own characters again (what they carried, their health), and a fourth player
// joins the game under way (from the base, with the kit of a new game). Along the way: the team-mates
// on the compass, in the party list and on the strategic map, and the banner when one of them falls.

function trackErrors(page: Page, tag: string): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${tag}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${tag}: ${String(err)}`));
  return errors;
}

async function newPlayer(browser: Browser, query: string, viewport = { width: 1280, height: 720 }): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto(`/?res=fixed${query}`);
  await expect(page.getByTestId('title-screen')).toBeVisible();
  return { ctx, page };
}

const ready = (page: Page) => page.waitForFunction(() => window.__game?.state != null && window.__game?.map != null, null, { timeout: 120_000 });
const setMode = (page: Page, mode: 'tactical' | 'command' | 'world' | 'menu') => page.evaluate((m) => window.__game!.dispatch({ type: 'setMode', mode: m }), mode);

async function join(page: Page, name: string, code: string): Promise<void> {
  await page.getByTestId('open-multiplayer').click();
  await page.getByTestId('mp-name').fill(name);
  await page.getByTestId('mp-code').fill(code);
  await page.getByTestId('mp-join').click();
  await expect(page.getByTestId('mp-lobby')).toBeVisible();
}

/** The host's sim: a player's body by name. */
const body = (host: Page, name: string) =>
  host.evaluate((name) => {
    const s = window.__game!.state!;
    const p = Object.values(s.players ?? {}).find((x) => x.name === name);
    return p ? { id: p.id!, ears: p.inv.ears ?? 0, ammo: p.inv.ammo ?? 0, arrows: p.loadout.arrows, hp: Math.round(p.hp), kills: p.stats.kills, cell: p.cell, pos: p.pos, dead: p.aim.deadT > 0 } : null;
  }, name);

test('three players save, leave, continue in a new room and come back as themselves; a fourth joins under way', async ({ browser }) => {
  test.setTimeout(900_000);
  const H = await newPlayer(browser, '&seed=5151');
  const B = await newPlayer(browser, '&netDelay=60');
  const C = await newPlayer(browser, '&netDelay=60', { width: 360, height: 640 });
  const names = ['ホスト', 'ベニ', 'ミドリ'];
  const errors = [...trackErrors(H.page, names[0]!), ...trackErrors(B.page, names[1]!), ...trackErrors(C.page, names[2]!)];
  const host = H.page;
  const guests = [B.page, C.page];

  // --- 1. a room of three, a game ---
  await host.getByTestId('open-multiplayer').click();
  await host.getByTestId('mp-name').fill(names[0]!);
  // No multiplayer save in this browser yet: nothing to continue.
  await expect(host.getByTestId('mp-create')).toBeVisible();
  await expect(host.getByTestId('mp-resume')).toHaveCount(0);
  await host.getByTestId('mp-create').click();
  await expect(host.getByTestId('mp-lobby')).toBeVisible();
  const code1 = (await host.getByTestId('mp-room-code').textContent())!.trim();
  for (let i = 0; i < 2; i++) {
    await join(guests[i]!, names[i + 1]!, code1);
    await guests[i]!.getByTestId('mp-ready').click();
  }
  await expect(host.getByTestId('mp-start')).toBeEnabled();
  await host.getByTestId('mp-start').click();
  await host.getByTestId('intro-skip').click();
  await host.getByTestId('start-0').click();
  for (const p of [host, ...guests]) await ready(p);
  await expect.poll(() => host.evaluate(() => Object.keys(window.__game!.state!.players ?? {}).length), { timeout: 30_000 }).toBe(2);
  const quiet = () =>
    host.evaluate(() => {
      const g = window.__game!;
      const s = g.state!;
      s.world.cells.Z[s.world.homeCell!] = 0;
      g.debug.clearZombies(s.player.pos[0], s.player.pos[2], 3000);
      s.tactical!.spawnT = 1e9;
    });
  await quiet();
  const home = await host.evaluate(() => window.__game!.state!.world.homeCell!);

  // What each of them has by now (as if they had played a while): different ammunition, arrows,
  // health, kills. (At the base, what else they carry goes into the stores at once.)
  const kit = (names: string[]) => {
    const s = window.__game!.state!;
    const ps = Object.values(s.players!);
    const b = ps.find((p) => p.name === names[1])!;
    const c = ps.find((p) => p.name === names[2])!;
    b.inv.ammo = 37;
    b.hp = 70;
    b.stats.kills = 7;
    c.inv.ammo = 12;
    c.loadout.arrows = 13;
    c.hp = 100;
    c.stats.kills = 3;
    s.player.inv.ammo = 41;
  };
  await host.evaluate(kit, names);
  await expect.poll(() => guests[0]!.evaluate(() => [window.__game!.state!.player.inv.ammo ?? 0, Math.round(window.__game!.state!.player.hp)]), { timeout: 10_000 }).toEqual([37, 70]);

  // --- 2. usability: the team-mates on the compass, in the party list, on the map ---
  for (const p of [host, ...guests]) await setMode(p, 'tactical');
  await expect(guests[0]!.getByTestId('hud-party')).toHaveAttribute('data-players', '2', { timeout: 10_000 });
  await expect(guests[0]!.locator('[data-testid=hud-player]')).toHaveCount(2);
  await expect(guests[0]!.locator(`[data-testid=hud-player]`).first()).toContainText(names[0]!);
  await expect(host.locator('[data-testid=hud-player]')).toHaveCount(2);
  await expect(host.getByTestId('hud-compass-mates')).toHaveAttribute('data-n', '2', { timeout: 10_000 });
  await expect(guests[0]!.getByTestId('hud-compass-mates')).toHaveAttribute('data-n', '2', { timeout: 10_000 });
  await guests[0]!.screenshot({ path: 'test-results/mp4-hud.png' });
  await guests[1]!.screenshot({ path: 'test-results/mp4-hud-360.png' });
  // C falls: everyone else is told across the middle of the screen, the party list says when C is back.
  const cId = (await body(host, names[2]!))!.id;
  // The banner is brief (a few seconds) and four software-rendered pages are slow: each page writes
  // down every banner it shows, and the test reads that list.
  const watch = () => {
    const seen: string[] = [];
    (window as unknown as { __banners: string[] }).__banners = seen;
    const look = () => document.querySelectorAll('[data-testid=banner][data-kind=mate]').forEach((el) => {
      const text = el.textContent ?? '';
      if (!seen.includes(text)) seen.push(text);
    });
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  for (const p of [host, guests[0]!]) await p.evaluate(watch);
  await host.evaluate((id) => window.__game!.dispatch({ type: 'peerFall', amount: 999, pid: id }), cId);
  // The mate's banner (mateDown) comes when the fallen player's death screen is over: 4 s of sim
  // time (BALANCE.player.reviveSeconds). With four software-rendered pages the host's sim runs at
  // about a fifth of real time, so those 4 s took 15-20 s, longer than the poll below. Once the hit
  // has landed, the death screen is cut short on the host; the fall, the banner and the party list
  // are still the app's own.
  await expect.poll(() => host.evaluate((id) => window.__game!.state!.players![String(id)]!.aim.deadT, cId), { timeout: 15_000 }).toBeGreaterThan(0);
  await host.evaluate((id) => {
    const a = window.__game!.state!.players![String(id)]!.aim;
    a.deadT = Math.min(a.deadT, 0.05);
  }, cId);
  await Promise.all([host, guests[0]!].map(async (p) => {
    await expect.poll(() => p.evaluate(() => (window as unknown as { __banners: string[] }).__banners.join('|')), { timeout: 15_000 }).toContain(names[2]!);
    await expect(p.locator(`[data-testid=hud-player][data-id="${cId}"]`)).toHaveAttribute('data-state', 'down', { timeout: 15_000 });
  }));
  await expect(guests[0]!.locator(`[data-testid=hud-player][data-id="${cId}"]`)).toContainText('分で戻る', { timeout: 15_000 });
  await guests[0]!.screenshot({ path: 'test-results/mp4-mate-down.png' });
  // Back on their feet (the revival is brought forward) before the save.
  await host.evaluate((id) => {
    const s = window.__game!.state!;
    const p = s.players![String(id)]!;
    p.reviveAt = Math.min(p.reviveAt ?? 0, s.time.day * 1440 + s.time.minute);
  }, cId);
  await expect.poll(async () => (await body(host, names[2]!))!.dead, { timeout: 20_000 }).toBe(false);
  // The fall left C's pack on the ground: give it back so that the save is checked against known values.
  await host.evaluate(kit, names);
  const beforeB = (await body(host, names[1]!))!;
  const beforeC = (await body(host, names[2]!))!;
  expect([beforeB.ammo, beforeB.hp, beforeB.kills, beforeC.ammo, beforeC.arrows, beforeC.kills]).toEqual([37, 70, 7, 12, 13, 3]);
  await setMode(guests[0]!, 'world');
  await expect(guests[0]!.getByTestId('map-canvas')).toBeVisible();
  await guests[0]!.waitForTimeout(600);
  await guests[0]!.screenshot({ path: 'test-results/mp4-map.png' });
  await setMode(guests[0]!, 'tactical');

  // --- 3. the host saves from its menu; a guest's menu says where the save lives ---
  await setMode(host, 'menu');
  await expect(host.getByTestId('save-mp')).toBeVisible();
  await host.getByTestId('save-mp').click();
  await expect(host.getByTestId('mp-save-status')).toHaveText('セーブしました', { timeout: 10_000 });
  await setMode(guests[1]!, 'menu');
  await expect(guests[1]!.getByTestId('mp-save-guest')).toBeVisible();
  await expect(guests[1]!.getByTestId('save-slot1')).toHaveCount(0);
  await guests[1]!.screenshot({ path: 'test-results/mp4-menu-guest-360.png' });

  // --- 4. everyone leaves: B first (its body waits for it), then the host (the room closes, C is told) ---
  await setMode(guests[0]!, 'menu');
  await guests[0]!.getByTestId('menu-title').click();
  await expect(guests[0]!.getByTestId('title-screen')).toBeVisible();
  await expect.poll(() => host.evaluate(() => (window.__game!.state!.mp!.resting ?? []).map((p) => p.name).join(',')), { timeout: 10_000 }).toBe(names[1]);
  await host.getByTestId('menu-title').click();
  await expect(host.getByTestId('title-screen')).toBeVisible();
  await expect(guests[1]!.getByTestId('mp-ended-reason')).toContainText('セーブ', { timeout: 15_000 });
  await guests[1]!.screenshot({ path: 'test-results/mp4-host-saved-360.png' });
  await guests[1]!.getByTestId('mp-ended').getByRole('button').click();
  await expect(guests[1]!.getByTestId('title-screen')).toBeVisible();
  // The single-player saves never saw any of it.
  for (const p of [host, ...guests]) expect(await p.evaluate(() => window.__game!.debug.saves())).toEqual([]);

  // --- 5. the host continues the save in a new room ---
  await host.getByTestId('open-multiplayer').click();
  await expect(host.getByTestId('mp-resume')).toBeVisible({ timeout: 10_000 });
  await expect(host.getByTestId('mp-resume')).toContainText(names[1]!);
  await expect(host.getByTestId('mp-resume')).toContainText(names[2]!);
  await host.getByTestId('mp-resume').click();
  await expect(host.getByTestId('mp-lobby')).toBeVisible();
  await expect(host.getByTestId('mp-resume-mate')).toHaveCount(2);
  const code2 = (await host.getByTestId('mp-room-code').textContent())!.trim();
  expect(code2).not.toBe(code1);
  // C comes back first this time (the room's ids are new): each finds their own character all the same.
  await join(guests[1]!, names[2]!, code2);
  await guests[1]!.getByTestId('mp-ready').click();
  await join(guests[0]!, names[1]!, code2);
  await guests[0]!.getByTestId('mp-ready').click();
  await expect(host.locator('[data-testid=mp-resume-mate][data-back=true]')).toHaveCount(2, { timeout: 10_000 });
  await host.screenshot({ path: 'test-results/mp4-resume-lobby.png' });
  await expect(host.getByTestId('mp-start')).toBeEnabled();
  await host.getByTestId('mp-start').click();
  for (const p of [host, ...guests]) await ready(p);
  await quiet();
  const afterB = await expect.poll(() => body(host, names[1]!), { timeout: 30_000 }).not.toBeNull().then(() => body(host, names[1]!));
  const afterC = (await body(host, names[2]!))!;
  expect([afterB!.ammo, afterB!.hp, afterB!.kills]).toEqual([37, 70, 7]);
  expect([afterC.ammo, afterC.arrows, afterC.kills]).toEqual([12, 13, 3]);
  // C was in the game when it was saved: where C stood. B had left before: beside the host, as on any return.
  expect(Math.hypot(afterC.pos[0] - beforeC.pos[0], afterC.pos[2] - beforeC.pos[2])).toBeLessThan(0.5);
  const hostPos = await host.evaluate(() => window.__game!.state!.player.pos);
  expect(Math.hypot(afterB!.pos[0] - hostPos[0], afterB!.pos[2] - hostPos[2])).toBeLessThan(4);
  expect(afterB!.id).not.toBe(beforeB.id); // new seats in the new room
  expect(await host.evaluate(() => ({ cell: window.__game!.state!.world.homeCell, ammo: window.__game!.state!.player.inv.ammo ?? 0 }))).toEqual({ cell: home, ammo: 41 });
  // On their own screens: their own pack and health.
  await expect.poll(() => guests[0]!.evaluate(() => [window.__game!.state!.player.inv.ammo ?? 0, Math.round(window.__game!.state!.player.hp)]), { timeout: 15_000 }).toEqual([37, 70]);
  await expect.poll(() => guests[1]!.evaluate(() => [window.__game!.state!.player.inv.ammo ?? 0, window.__game!.state!.player.loadout.arrows]), { timeout: 15_000 }).toEqual([12, 13]);
  expect(await host.evaluate(() => window.__game!.state!.colony.log.filter((e) => e.text === 'log.mpReturned').length)).toBe(2);

  // --- 6. a fourth player joins the game under way: from the base, with a new game's kit ---
  const D = await newPlayer(browser, '&netDelay=60');
  errors.push(...trackErrors(D.page, 'D'));
  await join(D.page, 'ダイ', code2);
  await expect(D.page.getByTestId('mp-waiting')).toContainText('遊んでいる最中');
  await ready(D.page);
  const d = await expect.poll(() => body(host, 'ダイ'), { timeout: 30_000 }).not.toBeNull().then(() => body(host, 'ダイ'));
  const spawn = await host.evaluate(() => window.__game!.map!.spawn.home);
  expect(d!.cell).toBe(home);
  expect(Math.hypot(d!.pos[0] - spawn[0], d!.pos[2] - spawn[1])).toBeLessThan(5);
  expect([d!.ammo, d!.kills]).toEqual([100, 0]); // a new game's kit (BALANCE.player.startAmmo)
  await expect.poll(() => D.page.evaluate(() => {
    const p = window.__game!.state!.player;
    return Math.round(Math.hypot(p.pos[0] - (window.__game!.map!.spawn.home[0]), p.pos[2] - (window.__game!.map!.spawn.home[1])));
  }), { timeout: 15_000 }).toBeLessThan(5);
  for (const p of [host, ...guests]) await expect.poll(() => p.evaluate(() => window.__game!.state!.colony.log.some((e) => e.text === 'log.mpJoined')), { timeout: 15_000 }).toBe(true);
  for (const p of [host, ...guests, D.page]) await expect(p.getByTestId('mp-status')).toContainText('4 人', { timeout: 15_000 });
  await setMode(D.page, 'tactical');
  await expect(D.page.locator('[data-testid=hud-player]')).toHaveCount(3, { timeout: 15_000 });
  await D.page.waitForTimeout(500);
  await D.page.screenshot({ path: 'test-results/mp4-joined.png' });

  // --- 7. traffic of a room of four (README: what the free plan holds), with the zombies back ---
  await host.evaluate(() => {
    window.__game!.state!.tactical!.spawnT = 0;
  });
  await host.waitForTimeout(2000);
  const t0 = await Promise.all([host, ...guests, D.page].map((p) => p.evaluate(() => window.__game!.net.debug.totals())));
  await host.waitForTimeout(10_000);
  const t1 = await Promise.all([host, ...guests, D.page].map((p) => p.evaluate(() => window.__game!.net.debug.totals())));
  const per = t1.map((b, i) => ({ up: (b.up - t0[i]!.up) / 10, down: (b.down - t0[i]!.down) / 10, msgsUp: (b.msgsUp - t0[i]!.msgsUp) / 10, msgsDown: (b.msgsDown - t0[i]!.msgsDown) / 10 }));
  const inbound = per.reduce((n, r) => n + r.msgsUp, 0);
  console.log(`[mp4] room of 4 (10 s): messages into the room ${inbound.toFixed(1)}/s; host up ${(per[0]!.up / 1024).toFixed(1)} KB/s (${per[0]!.msgsUp.toFixed(1)} msg/s), guests up ${per.slice(1).map((r) => `${(r.up / 1024).toFixed(2)} KB/s (${r.msgsUp.toFixed(1)} msg/s)`).join(', ')}, guests down ${per.slice(1).map((r) => `${(r.down / 1024).toFixed(1)} KB/s`).join(', ')}`);

  // --- 8. the host's frame with four players (CLAUDE.md: calls, triangles, sim step + draw + snapshot) ---
  const perf = await host.evaluate(async () => {
    const g = window.__game!;
    const s = g.state!;
    for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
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
    return {
      calls: a.calls, triangles: a.triangles, step: steps.reduce((x, y) => x + y, 0) / steps.length, stepMedian: steps[60]!, draw: draws[10]!,
      snapMs: g.net.debug.host()!.cost.snapMs, zombies: s.tactical!.zombies.filter((z) => z.hp > 0).length, players: 1 + Object.keys(s.players ?? {}).length,
    };
  });
  console.log(`[mp4] host with ${perf.players} players and ${perf.zombies} zombies: ${perf.calls} draw calls, ${perf.triangles} triangles, sim step ${perf.step.toFixed(3)} ms (median ${perf.stepMedian.toFixed(3)}) + draw submission ${perf.draw.toFixed(2)} ms + snapshot ${perf.snapMs.toFixed(2)} ms`);
  expect(perf.players).toBe(4);
  expect(perf.calls).toBeLessThan(150);
  expect(perf.triangles).toBeLessThan(500_000);
  expect(perf.step + perf.draw + perf.snapMs).toBeLessThan(4);

  expect(errors).toEqual([]);
  for (const c of [H.ctx, B.ctx, C.ctx, D.ctx]) await c.close();
});

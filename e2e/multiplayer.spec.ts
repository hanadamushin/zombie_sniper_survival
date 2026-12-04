import { expect, test, type Browser, type Page } from '@playwright/test';

// MP1: two browsers in one room. The host makes a room, the guest joins with the code; both see the
// same world, clock and zombies (the guest's picture within the interpolation of the host's), the
// guest walks and the host sees its body; dropping and rejoining; the host's connection dropping and
// the host leaving. The rooms run in `npm run rooms` (wrangler dev), reached through the preview
// server's /api proxy. The guest's link has 150 ms of extra round trip (?netDelay=150).

function trackErrors(page: Page, tag: string): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${tag}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${tag}: ${String(err)}`));
  return errors;
}

async function newPage(browser: Browser, query: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.goto(`/?res=fixed${query}`);
  await expect(page.getByTestId('title-screen')).toBeVisible();
  return page;
}

async function join(page: Page, code: string, name: string): Promise<void> {
  await page.getByTestId('open-multiplayer').click();
  await page.getByTestId('mp-name').fill(name);
  await page.getByTestId('mp-code').fill(code);
  await page.getByTestId('mp-join').click();
  await expect(page.getByTestId('mp-lobby')).toBeVisible();
}

const ready = (page: Page) => page.waitForFunction(() => window.__game?.state != null && window.__game?.map != null, null, { timeout: 90_000 });

test('two players: a room, one world, reconnecting, the host leaving', async ({ browser }) => {
  test.setTimeout(300_000);
  const host = await newPage(browser, '&seed=4242');
  const guest = await newPage(browser, '&netDelay=150');
  const errors = [...trackErrors(host, 'host'), ...trackErrors(guest, 'guest')];

  // --- room and lobby ---
  await host.getByTestId('open-multiplayer').click();
  await host.getByTestId('mp-name').fill('ホスト');
  await host.getByTestId('mp-create').click();
  await expect(host.getByTestId('mp-lobby')).toBeVisible();
  const code = (await host.getByTestId('mp-room-code').textContent())!.trim();
  expect(code).toMatch(/^[1-9]\d{5}$/);

  // a wrong code is refused on the menu
  await guest.getByTestId('open-multiplayer').click();
  await guest.getByTestId('mp-code').fill(code === '999999' ? '999998' : '999999');
  await guest.getByTestId('mp-join').click();
  await expect(guest.getByTestId('mp-error')).toBeVisible();
  await guest.getByTestId('mp-back').click();

  await join(guest, code, 'ゲスト');
  await expect(host.getByTestId('mp-members')).toContainText('ゲスト');
  await expect(host.getByTestId('mp-start')).toBeDisabled(); // the guest is not ready yet
  await guest.getByTestId('mp-ready').click();
  await expect(host.getByTestId('mp-start')).toBeEnabled();
  await host.screenshot({ path: 'test-results/mp-lobby.png' });

  // --- start: the host chooses where; the guest gets the world ---
  await host.getByTestId('mp-start').click();
  await host.getByTestId('intro-skip').click();
  await host.getByTestId('start-0').click();
  await expect(guest.getByTestId('mp-waiting')).toBeVisible();
  await ready(host);
  await ready(guest);

  const facts = (page: Page) => page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    return { cell: s.tactical?.cell ?? -1, seed: s.tactical?.mapSeed ?? -1, clock: s.time.day * 1440 + s.time.minute + s.time.sub, zombies: s.tactical?.zombies.length ?? 0, pos: s.player.pos, home: s.world.homeCell, selfId: g.net.view.selfId };
  });
  // Some zombies close to the host, coming at it: something to compare.
  await host.evaluate(() => window.__game!.debug.spawnZombies(30, 45));
  await expect.poll(async () => (await facts(guest)).zombies - (await facts(host)).zombies, { timeout: 30_000 }).toBe(0);
  const [hf, gf] = [await facts(host), await facts(guest)];
  expect(gf.cell).toBe(hf.cell);
  expect(gf.seed).toBe(hf.seed);
  expect(gf.home).toBe(hf.home);
  expect(Math.abs(gf.clock - hf.clock)).toBeLessThan(2); // game minutes (1 real second each)
  // the guest stands beside the host, not on it
  const apart = Math.hypot(gf.pos[0] - hf.pos[0], gf.pos[2] - hf.pos[2]);
  expect(apart).toBeGreaterThan(1);
  expect(apart).toBeLessThan(6);

  // --- the same zombies moving the same way: record both sides on the host's clock ---
  await host.evaluate(() => {
    const w = window as unknown as { hostLog: { t: number; z: [number, number, number][] }[] };
    w.hostLog = [];
    const me = window.__game!.state!.player.pos;
    const near = window.__game!.state!.tactical!.zombies
      .filter((z) => z.state !== 'down' && Math.hypot(z.pos[0] - me[0], z.pos[2] - me[2]) < 120)
      .slice(0, 25)
      .map((z) => z.id);
    const tick = () => {
      const zs = window.__game!.state!.tactical!.zombies;
      w.hostLog.push({ t: performance.now(), z: near.map((id) => { const z = zs.find((q) => q.id === id); return z ? [id, z.pos[0], z.pos[2]] as [number, number, number] : [id, NaN, NaN] as [number, number, number]; }) });
      if (w.hostLog.length < 4000) requestAnimationFrame(tick);
    };
    tick();
  });
  await guest.evaluate(() => {
    const w = window as unknown as { guestLog: { rt: number; z: [number, number, number][] }[] };
    w.guestLog = [];
    const tick = () => {
      const g = window.__game!.net.debug.guest()!;
      const zs = window.__game!.state!.tactical!.zombies;
      w.guestLog.push({ rt: g.renderTime(), z: zs.map((z) => [z.id, z.pos[0], z.pos[2]] as [number, number, number]) });
      if (w.guestLog.length < 4000) requestAnimationFrame(tick);
    };
    tick();
  });
  await host.waitForTimeout(8000);
  const hostLog = await host.evaluate(() => (window as unknown as { hostLog: { t: number; z: [number, number, number][] }[] }).hostLog);
  const guestLog = await guest.evaluate(() => (window as unknown as { guestLog: { rt: number; z: [number, number, number][] }[] }).guestLog);
  // Host position of zombie `id` at host time t (linear between the host's frames).
  const hostAt = (id: number, t: number): [number, number] | null => {
    for (let i = 1; i < hostLog.length; i++) {
      const a = hostLog[i - 1]!;
      const b = hostLog[i]!;
      if (b.t < t) continue;
      if (a.t > t) return null;
      const za = a.z.find((q) => q[0] === id);
      const zb = b.z.find((q) => q[0] === id);
      if (!za || !zb || Number.isNaN(za[1]) || Number.isNaN(zb[1])) return null;
      const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return [za[1] + (zb[1] - za[1]) * k, za[2] + (zb[2] - za[2]) * k];
    }
    return null;
  };
  const errs: number[] = [];
  let moved = 0;
  for (const g of guestLog) {
    for (const [id, x, z] of g.z) {
      const h = hostAt(id, g.rt);
      if (!h) continue;
      errs.push(Math.hypot(h[0] - x, h[1] - z));
    }
  }
  const ids = hostLog[0]!.z.map((q) => q[0]);
  for (const id of ids) {
    const a = hostLog[0]!.z.find((q) => q[0] === id)!;
    const b = hostLog.at(-1)!.z.find((q) => q[0] === id)!;
    if (Math.hypot(b[1] - a[1], b[2] - a[2]) > 1) moved++;
  }
  errs.sort((a, b) => a - b);
  const median = errs[Math.floor(errs.length / 2)] ?? NaN;
  const p95 = errs[Math.floor(errs.length * 0.95)] ?? NaN;
  console.log(`[mp] interpolation: ${errs.length} samples of ${ids.length} zombies (${moved} moved > 1 m), host frames ${hostLog.length}, guest frames ${guestLog.length}; error median ${median.toFixed(2)} m, p95 ${p95.toFixed(2)} m, max ${(errs.at(-1) ?? NaN).toFixed(2)} m`);
  expect(errs.length).toBeGreaterThan(50);
  expect(moved).toBeGreaterThan(3);
  expect(median).toBeLessThan(0.6);
  expect(p95).toBeLessThan(2);

  // --- the guest walks; the host sees its body there ---
  const before = (await facts(guest)).pos;
  await guest.evaluate(() => window.__game!.debug.setInput({ moveZ: 1 }));
  await expect.poll(async () => {
    const p = (await facts(guest)).pos;
    return Math.hypot(p[0] - before[0], p[2] - before[2]);
  }, { timeout: 20_000 }).toBeGreaterThan(4);
  await guest.evaluate(() => window.__game!.debug.setInput(null));
  await guest.waitForTimeout(1500);
  const gp = (await facts(guest)).pos;
  const body = await host.evaluate(() => window.__game!.net.bodies(0).map((b) => ({ name: b.name, pos: b.pose.pos })));
  expect(body).toHaveLength(1);
  expect(body[0]!.name).toBe('ゲスト');
  expect(Math.hypot(body[0]!.pos[0] - gp[0], body[0]!.pos[2] - gp[2])).toBeLessThan(1);
  // ...and the guest sees the host's
  const hostBody = await guest.evaluate(() => window.__game!.net.bodies(0).map((b) => ({ name: b.name, pos: b.pose.pos })));
  expect(hostBody[0]?.name).toBe('ホスト');
  // turn the guest towards the host for the screenshot
  await guest.evaluate(() => {
    const g = window.__game!;
    const me = g.state!.player.pos;
    const h = g.net.bodies(0)[0]!.pose.pos;
    g.state!.player.yaw = Math.atan2(-(h[0] - me[0]), -(h[2] - me[2]));
  });
  await guest.waitForTimeout(800);
  await host.screenshot({ path: 'test-results/mp-host.png' });
  await guest.screenshot({ path: 'test-results/mp-guest.png' });

  // --- traffic ---
  const traffic = async () => ({
    guestDown: await guest.evaluate(() => window.__game!.net.view.down),
    guestUp: await guest.evaluate(() => window.__game!.net.view.up),
    hostUp: await host.evaluate(() => window.__game!.net.view.up),
    sizes: await host.evaluate(() => ({ ...window.__game!.net.debug.host()!.sizes, ...window.__game!.net.debug.host()!.cost })),
    zombies: (await facts(host)).zombies,
    rtt: await guest.evaluate(() => window.__game!.net.view.rtt),
  });
  console.log('[mp] traffic (bytes/s, 5 s average):', JSON.stringify(await traffic()));
  // A crowd chasing the host: the busiest case. (The host is kept alive: dying is MP2's business.)
  await host.evaluate(() => {
    const g = window.__game!;
    setInterval(() => {
      const p = g.state?.player;
      if (p && p.hp < 95) p.hp = 100;
      // MP2: the crowd goes for the guest too (the nearest); it is kept alive as well
      for (const q of Object.values(g.state?.players ?? {})) if (q.hp < 95 && q.aim.deadT <= 0) q.hp = 100;
    }, 30);
    g.debug.spawnZombies(120, 70);
    const p = g.state!.player.pos;
    for (const z of g.state!.tactical!.zombies) {
      if (Math.hypot(z.pos[0] - p[0], z.pos[2] - p[2]) < 150) {
        z.state = 'chase';
        z.target = 'player';
        z.goal = [p[0], p[2]];
      }
    }
  });
  await host.waitForTimeout(6000);
  console.log('[mp] traffic with a chasing crowd:', JSON.stringify(await traffic()));

  // --- budget (CLAUDE.md): draw calls, triangles, one sim step / guest frame + the draw submission (median of 20) ---
  const perf = (page: Page, role: 'host' | 'guest') => page.evaluate(async (role) => {
    const g = window.__game!;
    const s = g.state!;
    for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
    const a = g.debug.renderInfo();
    let t0 = performance.now();
    if (role === 'host') for (let i = 0; i < 120; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    else for (let i = 0; i < 120; i++) g.net.guestFrame(s, 1 / 60, { ...g.debug.noInput }, () => {});
    const step = (performance.now() - t0) / 120;
    const draws: number[] = [];
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 5; i++) {
        t0 = performance.now();
        g.renderer.draw(s, 0, 1 / 60);
        draws.push(performance.now() - t0);
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    draws.sort((x, y) => x - y);
    const net = role === 'host' ? g.net.debug.host()!.cost : null;
    return { calls: a.calls, triangles: a.triangles, step, draw: draws[10]!, drawMax: draws.at(-1)!, snapMs: net?.snapMs ?? 0, metaMs: net?.metaMs ?? 0, keyMs: net?.keyMs ?? 0, zombies: s.tactical!.zombies.length };
  }, role);
  const hp = await perf(host, 'host');
  const gp2 = await perf(guest, 'guest');
  const line = (p: typeof hp, what: string) => `${p.calls} draw calls, ${p.triangles} triangles, ${what} ${p.step.toFixed(3)} ms + draw submission ${p.draw.toFixed(2)} ms (max ${p.drawMax.toFixed(2)}), ${p.zombies} zombies`;
  console.log(`[mp] host: ${line(hp, 'sim step')}; snapshot encode ${hp.snapMs.toFixed(2)} ms / ${(1000 / 15).toFixed(0)} ms, meta ${hp.metaMs.toFixed(2)} ms / 2 s, keyframe ${hp.keyMs.toFixed(1)} ms (on a join / a new area)`);
  console.log(`[mp] guest: ${line(gp2, 'guest frame')}`);
  for (const p of [hp, gp2]) {
    expect(p.calls).toBeLessThan(150);
    expect(p.triangles).toBeLessThan(500_000);
    expect(p.step + p.draw + hp.snapMs).toBeLessThan(4);
  }

  // --- the guest's connection drops: it reconnects to its seat and gets the world again ---
  const keys = await guest.evaluate(() => window.__game!.net.debug.guest()!.stats.keys);
  const id = (await facts(guest)).selfId;
  await guest.evaluate(() => window.__game!.net.debug.drop());
  await expect.poll(() => guest.evaluate(() => window.__game!.net.debug.guest()!.stats.keys), { timeout: 30_000 }).toBeGreaterThan(keys);
  expect(await guest.evaluate(() => window.__game!.net.view.link)).toBe('open');
  expect((await facts(guest)).selfId).toBe(id);

  // --- the guest leaves and comes back with the code ---
  await guest.evaluate(() => window.__game!.net.leave());
  await expect(guest.getByTestId('title-screen')).toBeVisible();
  await expect.poll(() => host.evaluate(() => window.__game!.net.view.members.length)).toBe(1);
  await join(guest, code, 'ゲスト');
  await ready(guest);
  expect((await facts(guest)).cell).toBe((await facts(host)).cell);
  await expect.poll(async () => (await facts(guest)).zombies, { timeout: 30_000 }).toBeGreaterThan(0);

  // --- the host's connection drops: the guest is told; the host comes back in time ---
  await host.evaluate(() => window.__game!.net.debug.drop());
  await expect(guest.getByTestId('mp-host-lost')).toBeVisible({ timeout: 15_000 });
  await guest.screenshot({ path: 'test-results/mp-host-lost.png' });
  await expect(guest.getByTestId('mp-host-lost')).toBeHidden({ timeout: 30_000 });

  // --- the host leaves: the game is saved (MP4), the room closes and the guest is told ---
  await host.evaluate(() => window.__game!.net.leave());
  await expect(host.getByTestId('title-screen')).toBeVisible();
  await expect(guest.getByTestId('mp-ended')).toBeVisible({ timeout: 15_000 });
  await expect(guest.getByTestId('mp-ended-reason')).toContainText('ホストがゲームをセーブして部屋を閉じました');
  await guest.screenshot({ path: 'test-results/mp-ended.png' });
  await guest.getByTestId('mp-ended').getByRole('button').click();
  await expect(guest.getByTestId('title-screen')).toBeVisible();
  // single-player saves were not touched by the multiplayer game
  expect(await host.evaluate(() => window.__game!.debug.saves())).toEqual([]);

  expect(errors).toEqual([]);
});

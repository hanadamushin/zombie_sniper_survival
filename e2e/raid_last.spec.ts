// P1 (D): the owner could not find the last zombie of a horde and the attack never ended. With five or
// fewer left the HUD lists each one's bearing and distance (and marks them under the compass); the
// player walks the way the HUD points and puts them down one by one, and the attack is over. Left
// alone (stuck, lost), the last few scatter after 30 quiet game minutes and the attack is over too.
// Screenshots: test-results/raid-last-*.png.

import { expect, test, type Page } from '@playwright/test';

async function startNewGame(page: Page): Promise<void> {
  await page.goto('/?seed=12&scenario=0&res=fixed');
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
}

/** Let the UI catch up with the sim (its sync runs on animation frames). */
async function sync(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(250);
}

/** A horde of `size` from bearing `dir`; the sim runs until all of it is on the map. */
async function horde(page: Page, size: number, dir: number): Promise<void> {
  await page.evaluate(([size, dir]) => {
    const g = window.__game!;
    const s = g.state!;
    s.world.cells.Z[s.world.homeCell!] = 0;
    s.tactical!.spawnT = 1e9;
    g.debug.clearZombies(512, 512, 2000);
    g.debug.setClock(9);
    g.debug.horde(size!, dir!);
    s.world.cells.Z[s.world.homeCell!] = 0;
    for (let i = 0; i < 60 * 60 && !(s.build.raid && s.build.raid.toSpawn === 0); i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
  }, [size, dir] as const);
}

const hud = (page: Page) => page.evaluate(() => {
  const el = document.querySelector<HTMLElement>('[data-testid="hud-raid-left"]');
  const marks = document.querySelector<HTMLElement>('[data-testid="hud-compass-marks"]');
  return el
    ? { n: Number(el.dataset.n), list: el.dataset.list!.split(',').map((e) => ({ dir: e.split(':')[0]!, dist: Number(e.split(':')[1]) })), bearing: Number(el.dataset.bearing), text: el.textContent ?? '', marks: Number(marks?.dataset.n ?? 0) }
    : null;
});

test('P1: the last few of a horde — the HUD shows where each one is, they are hunted down, the attack ends; left alone they scatter', async ({ page }) => {
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await startNewGame(page);
  await page.evaluate(() => {
    const s = window.__game!.state!;
    s.player.hp = 1e9;
    s.flags.noSway = true;
  });

  // A horde of 10 from the south-west: no list while more than five are left.
  await horde(page, 10, (225 * Math.PI) / 180);
  await sync(page);
  expect(await page.evaluate(() => window.__game!.state!.build.raid?.kind)).toBe('horde');
  await expect(page.getByTestId('hud-raid')).toBeVisible();
  expect(await hud(page)).toBeNull();

  // Most of it is put down (the defence did its work): three are left, somewhere out there.
  await page.evaluate(() => {
    const s = window.__game!.state!;
    const raiders = s.tactical!.zombies.filter((z) => z.raid && z.state !== 'down');
    for (const z of raiders.slice(0, raiders.length - 3)) {
      z.state = 'down';
      z.t = 0;
      z.hp = 0;
      z.corpseId = s.nextId++;
    }
    window.__game!.sim.tick(s, 1 / 60, { ...window.__game!.debug.noInput });
  });
  await sync(page);
  const first = (await hud(page))!;
  console.log(`[P1] three left: "${first.text}"`);
  expect(first.n).toBe(3);
  expect(first.list).toHaveLength(3);
  expect(first.marks).toBe(3);
  expect(first.text).toContain('襲来の残り 3 体');
  for (const e of first.list) expect(e.dist).toBeGreaterThan(50);
  // Nearest first, and what the HUD says is where they are.
  expect(first.list.map((e) => e.dist)).toEqual([...first.list.map((e) => e.dist)].sort((a, b) => a - b));
  const truth = await page.evaluate(() => {
    const s = window.__game!.state!;
    const p = s.player.pos;
    return s.tactical!.zombies.filter((z) => z.raid && z.state !== 'down').map((z) => Math.hypot(z.pos[0] - p[0], z.pos[2] - p[2])).sort((a, b) => a - b);
  });
  truth.forEach((d, i) => expect(Math.abs(d - first.list[i]!.dist)).toBeLessThan(15));
  await page.screenshot({ path: 'test-results/raid-last-hud.png' });

  // The hunt: walk the way the HUD's arrow points until the nearest is within 35 m, then shoot it.
  let kills = 0;
  for (let leg = 0; leg < 400 && kills < 3; leg++) {
    const h = await hud(page);
    if (!h) break;
    if (h.list[0]!.dist > 35) {
      await page.evaluate(([bearing]) => {
        const g = window.__game!;
        const s = g.state!;
        s.player.yaw = (-bearing! * Math.PI) / 180;
        s.player.hp = 1e9;
        for (let i = 0; i < 60; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput, moveZ: 1, sprint: true });
        // (stamina is not what this is about)
        s.player.stamina = 1e3;
      }, [h.bearing] as const);
      await sync(page);
      continue;
    }
    // Close: face the nearest raider, scope, fire until it is down.
    const shot = await page.evaluate(() => {
      const g = window.__game!;
      const s = g.state!;
      const p = s.player;
      p.hp = 1e9;
      const near = () => s.tactical!.zombies.filter((z) => z.raid && z.state !== 'down').sort((a, b) => Math.hypot(a.pos[0] - p.pos[0], a.pos[2] - p.pos[2]) - Math.hypot(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]))[0];
      const z = near();
      if (!z) return 'none';
      for (let tries = 0; tries < 12 && z.state !== 'down'; tries++) {
        for (let i = 0; i < 40; i++) {
          const dx = z.pos[0] - p.pos[0];
          const dz = z.pos[2] - p.pos[2];
          p.yaw = Math.atan2(-dx, -dz);
          p.pitch = Math.atan2(z.pos[1] + 1.55 - (p.pos[1] + p.eye), Math.hypot(dx, dz));
          g.sim.tick(s, 1 / 60, { ...g.debug.noInput, scope: true, holdBreath: true, reload: p.weapon.mag === 0 });
        }
        g.sim.tick(s, 1 / 60, { ...g.debug.noInput, scope: true, holdBreath: true, fire: true });
        for (let i = 0; i < 70; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput, scope: true });
      }
      return z.state === 'down' ? 'down' : 'missed';
    });
    if (shot === 'down') kills++;
    for (let i = 0; i < 4; i++) await page.evaluate(() => window.__game!.sim.tick(window.__game!.state!, 1 / 60, { ...window.__game!.debug.noInput }));
    await sync(page);
    if (kills === 2) await page.screenshot({ path: 'test-results/raid-last-one.png' });
  }
  const done = await page.evaluate(() => {
    const s = window.__game!.state!;
    return { raid: s.build.raid, last: s.build.lastRaid, kills: s.player.stats.kills };
  });
  console.log(`[P1] hunted: ${kills} put down by the player, the attack: ${JSON.stringify(done.last)}`);
  expect(kills).toBe(3);
  expect(done.raid).toBeNull();
  expect(done.last).toMatchObject({ kind: 'horde', killed: 10, repelled: true, away: false });
  await sync(page);
  expect(await hud(page)).toBeNull();
  await expect(page.getByTestId('hud-raid')).toHaveCount(0);

  // Left alone: two more that get stuck where they are (held in place) scatter after 30 quiet game minutes.
  await page.evaluate(() => window.__game!.debug.teleport(510, 498, 0, 0));
  await horde(page, 2, Math.PI / 2);
  await sync(page);
  const two = (await hud(page))!;
  expect(two.n).toBe(2);
  const out = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    const ids = s.tactical!.zombies.filter((z) => z.raid && z.state !== 'down').map((z) => z.id);
    const held = new Map(s.tactical!.zombies.filter((z) => ids.includes(z.id)).map((z) => [z.id, [...z.pos]]));
    const t0 = s.time.day * 1440 + s.time.minute;
    let ended = -1;
    let quietLeft = -1;
    for (let i = 0; i < 60 * 45 && s.build.raid; i++) {
      for (const z of s.tactical!.zombies) {
        const at = held.get(z.id);
        if (at) z.pos.splice(0, 3, ...at);
      }
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
      if (i === 60 * 10) quietLeft = s.build.raid ? 30 - (s.time.day * 1440 + s.time.minute - s.build.raid.quietSince!) : -1;
    }
    if (!s.build.raid) ended = s.time.day * 1440 + s.time.minute - t0;
    const left = s.tactical!.zombies.filter((z) => ids.includes(z.id));
    return { ended, quietLeft, raid: s.build.raid, last: s.build.lastRaid, back: left.filter((z) => !z.raid && z.state !== 'down').length, log: s.colony.log.slice(-3).map((e) => e.text) };
  });
  console.log(`[P1] left alone: the attack ended after ${out.ended} game minutes; ${out.back} back among the cell's zombies; log ${out.log.join(', ')}`);
  expect(out.raid).toBeNull();
  expect(out.ended).toBeGreaterThanOrEqual(28);
  expect(out.ended).toBeLessThanOrEqual(32);
  expect(out.quietLeft).toBeGreaterThan(15);
  expect(out.back).toBe(2);
  expect(out.last).toMatchObject({ killed: 0, repelled: true });
  expect(out.log).toContain('log.raidScattered');
  await sync(page);
  expect(await hud(page)).toBeNull();
  expect(errors.filter((e) => !/favicon|404/.test(e))).toEqual([]);
});

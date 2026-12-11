// C1: companions. From a new game: four people hired and taken along from the command layer; they
// walk with the player, follow into a building and up its stairs, shoot zombies with real rounds,
// wait / go there / hold fire on T / Y / U, one is bitten and keeps to the rear, they cross to the
// next cell with the player on the strategic map, come home and go back to work. Budget: four
// companions and 600 zombies. The sim is stepped from the page (a steady 60 Hz however slowly the
// software renderer draws), as in e2e/buildings.spec.ts.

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

type Mate = { id: number; name: string; hp: number; status: string; order: string; hold: boolean; cell: number; ammo: number; pos: [number, number, number]; aiming: boolean; task: string | null };
const mates = (page: Page): Promise<Mate[]> => page.evaluate(() => window.__game!.debug.companions());
const playerPos = (page: Page): Promise<[number, number, number]> => page.evaluate(() => [...window.__game!.state!.player.pos] as [number, number, number]);
const flat = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);

/** `sec` seconds of the sim at 60 Hz, the player standing still. */
async function wait(page: Page, sec: number): Promise<void> {
  await page.evaluate((n) => {
    const g = window.__game!;
    for (let i = 0; i < n; i++) g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
  }, Math.round(sec * 60));
}

/** Walk the player through feet waypoints by stepping the sim; true when every one was reached. */
async function walk(page: Page, pts: [number, number, number][]): Promise<boolean> {
  return page.evaluate((way) => {
    const g = window.__game!;
    const s = g.state!;
    for (const [tx, ty, tz] of way) {
      let ok = false;
      for (let i = 0; i < 60 * 40; i++) {
        const p = s.player;
        const dx = tx - p.pos[0];
        const dz = tz - p.pos[2];
        if (Math.hypot(dx, dz) < 0.3 && Math.abs(ty - p.pos[1]) < 0.5) {
          ok = true;
          break;
        }
        p.yaw = Math.atan2(-dx, -dz);
        g.sim.tick(s, 1 / 60, { ...g.debug.noInput, moveZ: Math.min(1, Math.hypot(dx, dz) / 0.6 + 0.2) });
      }
      if (!ok) return false;
    }
    return true;
  }, pts);
}

/** Waypoints every 6 m along a straight, clear, fairly flat line of `len` m from the player (null if none). */
async function clearStretch(page: Page, len: number): Promise<[number, number, number][] | null> {
  return page.evaluate((n) => {
    const g = window.__game!;
    const p = g.state!.player.pos;
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const pts: [number, number, number][] = [];
      let ok = true;
      for (let d = 6; d <= n && ok; d += 6) {
        const x = p[0] + Math.cos(a) * d;
        const z = p[2] + Math.sin(a) * d;
        const y = g.debug.supportAt(x, z, p[1] + 3);
        const last = pts[pts.length - 1] ?? [p[0], p[1], p[2]];
        ok = Math.abs(y - last[1]) < 1.5 && g.debug.lineClear([last[0], last[1] + 0.6, last[2]], [x, y + 0.6, z]) && g.debug.lineClear([last[0], last[1] + 1.4, last[2]], [x, y + 1.4, z]);
        pts.push([x, y, z]);
      }
      if (ok) return pts;
    }
    return null;
  }, len);
}

/** Counts of the companions' shots (events), kept on the page. */
async function countShots(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __cshots: number };
    w.__cshots = 0;
    window.__game!.sim.events.onAny((e) => {
      if (e.type === 'companionShot') w.__cshots++;
    });
  });
}
const shots = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __cshots: number }).__cshots);

/** A walker `dist` m from the player where everyone can see it (nothing static in between). Returns its id. */
async function walkerInView(page: Page, dist: number): Promise<number> {
  return page.evaluate((d) => {
    const g = window.__game!;
    const p = g.state!.player.pos;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const x = p[0] + Math.cos(a) * d;
      const z = p[2] + Math.sin(a) * d;
      const y = g.debug.supportAt(x, z, p[1] + 20);
      if (Math.abs(y - p[1]) > 3) continue;
      if (!g.debug.lineClear([p[0], p[1] + 1.5, p[2]], [x, y + 1.3, z])) continue;
      if (!g.debug.companions().every((m) => g.debug.lineClear([m.pos[0], m.pos[1] + 1.5, m.pos[2]], [x, y + 1.3, z]))) continue;
      return g.debug.placeZombie(x, z, 'walker', false);
    }
    return -1;
  }, dist);
}
const zombieHp = (page: Page, id: number): Promise<number> => page.evaluate((zid) => window.__game!.state!.tactical!.zombies.find((z) => z.id === zid)?.hp ?? 0, id);

test('companions: take four along, walk, climb, fight, orders, a bite, the next cell and home again; 600 zombies within budget', async ({ page }) => {
  test.setTimeout(420_000);
  const errors = trackErrors(page);
  await page.goto('/?seed=12&scenario=0&res=fixed');
  await startNewGame(page);
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 60_000 });

  // Five hired hands (the debug hire), rifles for the companions (tech), rounds in the stores; the
  // zombies of the start are taken away so that the fights below are the test's own.
  const ids = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.flags.unlockAll = true;
    s.colony.stock.ammo = 400;
    s.colony.stock.food = 60;
    s.world.cells.Z[s.world.homeCell!] = 0;
    s.tactical!.zombies.length = 0;
    g.debug.setClock(10);
    g.renderer.setAutoResolution(false);
    return g.debug.addSurvivors(5, 'farming');
  });
  await countShots(page);

  // --- A: four of them join from the people tab; the fifth cannot (four at most) ---
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('command-panel')).toBeVisible();
  await page.getByTestId('tab-people').click();
  await expect(page.getByTestId('party-summary')).toHaveAttribute('data-n', '0');
  for (const id of ids.slice(0, 4)) await page.getByTestId(`party-${id}`).click();
  await expect(page.getByTestId('party-summary')).toHaveAttribute('data-n', '4');
  await expect(page.getByTestId(`party-${ids[4]}`)).toBeDisabled();
  const joined = await page.evaluate((list) => list.map((id) => {
    const s = window.__game!.state!.colony.survivors.find((x) => x.id === id)!;
    return { loc: s.location.kind, gun: s.party?.issued, ammo: s.party?.ammo ?? 0, job: s.job };
  }), ids);
  expect(joined.slice(0, 4).every((j) => j.loc === 'party' && j.gun === 'rifleAuto' && j.ammo > 0)).toBe(true); // T1: the auto rifle is the first gun issued (COMPANION_ISSUED)
  expect(joined[4]!.loc).toBe('home');
  await page.screenshot({ path: 'test-results/companions-people.png' });
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  await expect(page.getByTestId('mode-tactical')).toBeVisible();
  await wait(page, 2);
  await expect(page.getByTestId('hud-mate')).toHaveCount(4);

  // --- B: a two-storey building near the start; walk to its front with them, then up the stairs ---
  const plan = await page.evaluate(() => {
    const g = window.__game!.debug;
    const p = window.__game!.state!.player.pos;
    const list = g.enterables().map((b) => ({ b, d: Math.hypot((b.x0 + b.x1) / 2 - p[0], (b.z0 + b.z1) / 2 - p[2]) })).sort((a, b) => a.d - b.d);
    for (const { b } of list.slice(0, 40)) {
      const det = g.enterable(b.i);
      if (!det) continue;
      const up = det.rooms.filter((q) => !q.locked && q.level === 1 && q.use !== 'roof');
      if (up.length === 0) continue;
      const room = up[0]!;
      const target: [number, number, number] = [(room.wx0 + room.wx1) / 2, room.wy, (room.wz0 + room.wz1) / 2];
      const path = g.pathTo(target[0], target[1], target[2]);
      if (!path || path.length < 4) continue;
      return { def: b.def, room: { y: room.wy, x: target[0], z: target[2] }, path };
    }
    return null;
  });
  expect(plan, 'a building with an upper floor near the start').not.toBeNull();
  // First 30 m in the open together.
  const open = await clearStretch(page, 30);
  expect(open, 'a clear stretch of 30 m').not.toBeNull();
  expect(await walk(page, open!), 'walked 30 m').toBe(true);
  await wait(page, 4);
  const walked = await playerPos(page);
  const together = await mates(page);
  expect(together.map((m) => flat(m.pos, walked)).every((d) => d < 12), `after 30 m: ${JSON.stringify(together.map((m) => m.pos))}`).toBe(true);
  await page.evaluate(() => {
    const p = window.__game!.state!.player;
    p.yaw += Math.PI; // look back at them
    p.pitch = -0.1;
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/companions-follow.png' });

  // Then to the building (a debug jump: it is a few hundred metres off). They catch up — far
  // behind for a few seconds, they are brought up behind the player.
  const front = await page.evaluate((way) => {
    const [a, b] = [way[0]!, way[1]!];
    const d = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1;
    const x = a[0] + ((a[0] - b[0]) / d) * 6;
    const z = a[2] + ((a[2] - b[2]) / d) * 6;
    window.__game!.debug.teleport(x, z, Math.atan2(-(a[0] - x), -(a[2] - z)), 0);
    return [...window.__game!.state!.player.pos] as [number, number, number];
  }, plan!.path);
  await wait(page, 12);
  const atDoor = await playerPos(page);
  const outside = await mates(page);
  expect(outside.map((m) => flat(m.pos, atDoor)).every((d) => d < 12), `with the player at the door: ${JSON.stringify(outside.map((m) => m.pos))}`).toBe(true);
  expect(await walk(page, plan!.path), `walked up to the ${plan!.def} upper floor`).toBe(true);
  await wait(page, 10);
  const top = await playerPos(page);
  const upstairs = await mates(page);
  const up = upstairs.filter((m) => Math.abs(m.pos[1] - plan!.room.y) < 0.8 && flat(m.pos, top) < 10);
  console.log(`upstairs in ${plan!.def} (floor ${plan!.room.y.toFixed(1)} m): ${up.length}/4 companions — ${upstairs.map((m) => `${m.pos.map((v) => v.toFixed(1)).join(',')}`).join(' / ')}`);
  expect(up.length, 'companions who came up the stairs').toBeGreaterThanOrEqual(3);
  await page.evaluate(() => {
    // Turn round to them (to the middle of the four).
    const g = window.__game!;
    const p = g.state!.player;
    const list = g.debug.companions();
    const cx = list.reduce((s, m) => s + m.pos[0], 0) / list.length;
    const cz = list.reduce((s, m) => s + m.pos[2], 0) / list.length;
    p.yaw = Math.atan2(-(cx - p.pos[0]), -(cz - p.pos[2]));
    p.pitch = -0.15;
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/companions-upstairs.png' });

  // Down and out again, back to the street.
  expect(await walk(page, [...[...plan!.path].reverse(), front]), 'walked back out to the street').toBe(true);
  await wait(page, 8);

  // --- B: zombies in view are shot dead with real rounds (not by the player) ---
  const before = await page.evaluate(() => ({ kills: window.__game!.state!.player.stats.kills, ammo: window.__game!.debug.companions().reduce((s, m) => s + m.ammo, 0) }));
  const targets = [await walkerInView(page, 32), await walkerInView(page, 38)];
  expect(targets.every((id) => id > 0)).toBe(true);
  await page.evaluate((list) => {
    for (const z of window.__game!.state!.tactical!.zombies) if (list.includes(z.id)) z.state = 'chase';
  }, targets);
  for (let k = 0; k < 30 && (await zombieHp(page, targets[0]!)) + (await zombieHp(page, targets[1]!)) > 0; k++) await wait(page, 1);
  const fought = await page.evaluate(() => ({ kills: window.__game!.state!.player.stats.kills, ammo: window.__game!.debug.companions().reduce((s, m) => s + m.ammo, 0), corpses: window.__game!.state!.tactical!.corpses.length }));
  const why = await page.evaluate((list) => JSON.stringify({
    player: window.__game!.state!.player.pos.map((v) => Math.round(v * 10) / 10), hp: window.__game!.state!.player.hp,
    mates: window.__game!.debug.companions().map((m) => ({ pos: m.pos.map((v) => Math.round(v * 10) / 10), aiming: m.aiming, ammo: m.ammo, order: m.order, task: m.task })),
    zombies: window.__game!.state!.tactical!.zombies.filter((z) => list.includes(z.id)).map((z) => ({ pos: z.pos.map((v) => Math.round(v * 10) / 10), hp: z.hp, state: z.state, pid: z.pid })),
  }), targets);
  expect(await zombieHp(page, targets[0]!), why).toBe(0);
  expect(await zombieHp(page, targets[1]!), why).toBe(0);
  expect(fought.kills).toBe(before.kills); // their kills, not the player's
  expect(fought.ammo).toBeLessThan(before.ammo);
  // At least one real round; the second may go down to the same round (it passes through) or, once
  // it is upon them, to a butt-stroke (data/companions.ts melee / closeIn).
  expect(await shots(page)).toBeGreaterThanOrEqual(1);
  console.log(`two walkers: ${await shots(page)} shots, ${(before.ammo - fought.ammo).toFixed(0)} rounds`);

  // --- B: orders. T: wait (they stay while the player walks off), T: follow again ---
  await page.keyboard.press('KeyT');
  await page.waitForFunction(() => window.__game!.debug.companions().every((m) => m.order === 'wait'));
  const parked = await mates(page);
  const here = await playerPos(page);
  const away = await clearStretch(page, 24);
  expect(away).not.toBeNull();
  expect(await walk(page, away!)).toBe(true);
  await wait(page, 3);
  const stayed = await mates(page);
  expect(stayed.every((m, i) => flat(m.pos, parked[i]!.pos) < 1.5)).toBe(true);
  expect(flat(await playerPos(page), here)).toBeGreaterThan(15);
  await expect(page.getByTestId('hud-mate').first()).toHaveAttribute('data-order', 'wait');
  await page.keyboard.press('KeyT');
  await page.waitForFunction(() => window.__game!.debug.companions().every((m) => m.order === 'follow'));
  await wait(page, 10);
  const back = await playerPos(page);
  expect((await mates(page)).every((m) => flat(m.pos, back) < 10)).toBe(true);

  // Y: go where the player looks (the ground 14 m ahead, in the open).
  const point = await page.evaluate(() => {
    const g = window.__game!;
    const p = g.state!.player;
    for (let k = 0; k < 16; k++) {
      const yaw = (k / 16) * Math.PI * 2;
      const x = p.pos[0] - Math.sin(yaw) * 14;
      const z = p.pos[2] - Math.cos(yaw) * 14;
      const y = g.debug.supportAt(x, z, p.pos[1] + 5);
      if (Math.abs(y - p.pos[1]) > 0.5 || !g.debug.lineClear([p.pos[0], p.pos[1] + 1.6, p.pos[2]], [x, y + 0.2, z])) continue;
      p.yaw = yaw;
      p.pitch = Math.atan2(y - (p.pos[1] + p.eye), 14);
      return [x, y, z];
    }
    return null;
  });
  expect(point).not.toBeNull();
  await page.waitForTimeout(200); // the look direction is the page's: let a frame pass before the key
  await page.keyboard.press('KeyY');
  await page.waitForFunction(() => window.__game!.debug.companions().every((m) => m.order === 'goto'));
  await wait(page, 10);
  const went = await mates(page);
  // Four stand round the point a step apart; something solid nearby (V2: a parked car) can push one out to ~4.5 m.
  expect(went.every((m) => flat(m.pos, point!) < 5), `at the point ${JSON.stringify(point)}: ${JSON.stringify(went.map((m) => m.pos))}`).toBe(true);
  await page.keyboard.press('KeyT'); // from "go there" back to following
  await page.waitForFunction(() => window.__game!.debug.companions().every((m) => m.order === 'follow'));
  await wait(page, 6);

  // U: hold fire — a walker in plain view is left alone; U again and it is shot.
  await page.keyboard.press('KeyU');
  await page.waitForFunction(() => window.__game!.debug.companions().every((m) => m.hold));
  await expect(page.getByTestId('hud-mate').first()).toHaveAttribute('data-hold', 'true');
  const held = await walkerInView(page, 34);
  expect(held).toBeGreaterThan(0);
  const shots0 = await shots(page);
  await wait(page, 4);
  expect(await shots(page)).toBe(shots0);
  expect(await zombieHp(page, held)).toBeGreaterThan(0);
  await page.keyboard.press('KeyU');
  await page.waitForFunction(() => window.__game!.debug.companions().every((m) => !m.hold));
  for (let k = 0; k < 20 && (await zombieHp(page, held)) > 0; k++) await wait(page, 1);
  expect(await zombieHp(page, held)).toBe(0);
  expect(await shots(page)).toBeGreaterThan(shots0);

  // --- B: one of them is bitten (a brute that will not go down), falls back to the rear ---
  const bitten = await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    const m = g.debug.companions()[0]!;
    const id = g.debug.placeZombie(m.pos[0] + 1.2, m.pos[2] + 0.4, 'brute', true);
    const z = s.tactical!.zombies.find((q) => q.id === id)!;
    z.hp = 1e6;
    z.pid = -m.id; // after this one
    for (let i = 0; i < 60 * 30; i++) {
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
      const v = s.colony.survivors.find((x) => x.id === m.id)!;
      if (v.status !== 'ok' || v.hp < 50) break;
    }
    g.debug.clearZombies(z.pos[0], z.pos[2], 1);
    const v = s.colony.survivors.find((x) => x.id === m.id)!;
    return { id: m.id, hp: v.hp, status: v.status };
  });
  expect(bitten.hp).toBeGreaterThan(0);
  expect(bitten.hp).toBeLessThan(50);
  expect(['injured', 'infected']).toContain(bitten.status);
  await wait(page, 8);
  const rear = await page.evaluate((id) => {
    const g = window.__game!;
    const p = g.state!.player.pos;
    const list = g.debug.companions();
    const d = (m: { pos: number[] }): number => Math.hypot(m.pos[0]! - p[0], m.pos[2]! - p[2]);
    return { hurt: d(list.find((m) => m.id === id)!), others: Math.max(...list.filter((m) => m.id !== id).map(d)) };
  }, bitten.id);
  console.log(`bitten: hp ${bitten.hp.toFixed(0)} (${bitten.status}); ${rear.hurt.toFixed(1)} m behind the player, the others within ${rear.others.toFixed(1)} m`);
  expect(rear.hurt).toBeGreaterThan(5);
  await expect(page.locator(`[data-testid=hud-mate][data-id="${bitten.id}"]`)).toHaveAttribute('data-state', /injured|infected/);
  await page.screenshot({ path: 'test-results/companions-hud.png' });

  // --- A: to the next cell on the strategic map, together ---
  const home = await page.evaluate(() => window.__game!.state!.world.homeCell!);
  const next = await page.evaluate(() => {
    const s = window.__game!.state!;
    const w = s.world.gridW;
    return [1, -1, w, -w].map((d) => s.player.cell + d).find((id) => s.world.cells.Z[id]! >= 0)!;
  });
  await page.evaluate((to) => window.__game!.dispatch({ type: 'travel', to }), next);
  await expect.poll(() => page.evaluate(() => window.__game!.state!.player.cell), { timeout: 90_000 }).toBe(next);
  await page.waitForFunction((cell) => window.__game?.map != null && window.__game.state!.tactical?.cell === cell && window.__game.state!.mode === 'tactical', next, { timeout: 60_000 });
  await wait(page, 3);
  const there = await mates(page);
  const arrived = await playerPos(page);
  expect(there).toHaveLength(4);
  expect(there.every((m) => m.cell === next && flat(m.pos, arrived) < 15), `in the next cell: ${JSON.stringify(there.map((m) => [m.cell, m.pos]))}`).toBe(true);
  await page.screenshot({ path: 'test-results/companions-next-cell.png' });

  // ...and home again; there they go back to their work.
  await page.evaluate((to) => {
    const s = window.__game!.state!;
    s.tactical!.zombies.length = 0;
    window.__game!.dispatch({ type: 'travel', to });
  }, home);
  await expect.poll(() => page.evaluate(() => window.__game!.state!.player.cell), { timeout: 90_000 }).toBe(home);
  await page.waitForFunction((cell) => window.__game?.map != null && window.__game.state!.tactical?.cell === cell && window.__game.state!.mode === 'tactical', home, { timeout: 60_000 });
  await page.keyboard.press('Tab');
  await page.getByTestId('tab-people').click();
  for (const id of ids.slice(0, 4)) await page.getByTestId(`party-${id}`).click();
  await expect(page.getByTestId('party-summary')).toHaveAttribute('data-n', '0');
  const released = await page.evaluate((list) => list.map((id) => {
    const s = window.__game!.state!.colony.survivors.find((x) => x.id === id)!;
    return { loc: s.location.kind, job: s.job, party: s.party !== undefined };
  }), ids.slice(0, 4));
  expect(released.every((r) => r.loc === 'home' && r.job === 'farming' && !r.party)).toBe(true);

  // --- budget: four companions and 600 zombies (draw calls, triangles, one sim step + one draw) ---
  await page.evaluate((list) => {
    const g = window.__game!;
    const s = g.state!;
    for (const x of s.colony.survivors) if (list.includes(x.id)) {
      x.hp = 100;
      x.status = 'ok';
      x.infectedUntil = null;
    }
    for (const id of list) g.dispatch({ type: 'companion', survivor: id, on: true });
  }, ids.slice(0, 4));
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  await page.waitForFunction(() => window.__game!.debug.companions().length === 4);
  await wait(page, 4);
  const stats = await page.evaluate(async () => {
    const g = window.__game!;
    const s = g.state!;
    // A few more than 600 (the companions shoot some during the measurement); 120 of them come
    // for the group (in sight, in range: the companions look, aim and shoot), the rest wander.
    g.debug.spawnZombies(520 - s.tactical!.zombies.length, 160);
    const p = s.player.pos;
    // Look at the companions, level (the zombies coming for them, the street, the buildings in view).
    const ms = g.debug.companions();
    const cx = ms.reduce((a, m) => a + m.pos[0], 0) / ms.length;
    const cz = ms.reduce((a, m) => a + m.pos[2], 0) / ms.length;
    s.player.yaw = Math.atan2(-(cx - p[0]), -(cz - p[2]));
    s.player.pitch = -0.05;
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const r = 45 + (i % 5) * 5;
      g.debug.placeZombie(p[0] + Math.cos(a) * r, p[2] + Math.sin(a) * r, i % 9 === 0 ? 'runner' : 'walker', true);
    }
    const shots0 = (window as unknown as { __cshots: number }).__cshots;
    for (let w = 0; w < 600 && g.debug.renderInfo().pending > 0; w++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 1500));
    const info = g.debug.renderInfo();
    let t0 = performance.now();
    for (let i = 0; i < 300; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    const tick = (performance.now() - t0) / 300;
    const shotsMeasured = (window as unknown as { __cshots: number }).__cshots - shots0;
    const draws: number[] = [];
    for (let i = 0; i < 20; i++) {
      t0 = performance.now();
      g.renderer.draw(s, 0, 0);
      draws.push(performance.now() - t0);
    }
    draws.sort((a, b) => a - b);
    return { zombies: s.tactical!.zombies.length, chasing: s.tactical!.zombies.filter((z) => z.state === 'chase' || z.state === 'attack').length, shots: shotsMeasured, mates: g.debug.companions().length, calls: info.calls, triangles: info.triangles, tick, draw: draws[10]! };
  });
  console.log(`4 companions + ${stats.zombies} zombies (${stats.chasing} coming; ${stats.shots} companion shots in the 300 steps): ${stats.calls} draw calls, ${stats.triangles} triangles, sim step ${stats.tick.toFixed(3)} ms + draw submission ${stats.draw.toFixed(2)} ms`);
  expect(stats.mates).toBe(4);
  expect(stats.zombies).toBeGreaterThanOrEqual(600);
  expect(stats.calls).toBeLessThan(150);
  expect(stats.triangles).toBeLessThan(500_000);
  expect(stats.tick + stats.draw).toBeLessThan(4);
  await page.screenshot({ path: 'test-results/companions-600.png' });
  expect(errors).toEqual([]);
});

test('companions: the list at the screen edge holds at 360 px', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/?seed=12&scenario=0&res=fixed');
  await startNewGame(page);
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    s.colony.stock.ammo = 200;
    for (const id of g.debug.addSurvivors(4, 'farming')) g.dispatch({ type: 'companion', survivor: id, on: true });
  });
  await expect(page.getByTestId('hud-mate')).toHaveCount(4);
  const box = await page.getByTestId('hud-party').boundingBox();
  const vitals = await page.locator('.vitals').boundingBox();
  const weapon = await page.getByTestId('hud-weapon').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: 'test-results/companions-360.png' });
  // Above the vitals, clear of the weapon box.
  const apart = (a: NonNullable<typeof box>, b: NonNullable<typeof box>): boolean => a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;
  expect(box!.y + box!.height).toBeLessThanOrEqual(vitals!.y + 1);
  expect(apart(box!, weapon!), `list ${JSON.stringify(box)} / weapon ${JSON.stringify(weapon)}`).toBe(true);
  expect(errors).toEqual([]);
});

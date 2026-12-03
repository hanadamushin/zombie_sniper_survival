// W1: weapon variety, played through. A new game: a walker shot with the hunting rifle; then (moved by
// the debug API) to Sendai's cell, where the police station's armory gives a pistol and a shotgun, the
// shotgun and the pistol are used indoors, and the small JGSDF garrison's armory (behind the
// commander's safe's key) the sniper rifle — no free long slot, so it is left on the floor and taken
// with E in place of the weapon in the hands. Then the firing range: the other weapons laid out on
// the table, one picked up, each weapon's first-person view and sight, and the budget.

import { expect, test, type Page } from '@playwright/test';

const SENDAI = 13647; // e2e/placement.spec.ts: the JGSDF garrison; also a police station and koban

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

async function startNewGame(page: Page): Promise<void> {
  await page.goto('/?res=fixed');
  await page.getByTestId('new-game').click();
  await expect(page.getByTestId('intro')).toBeVisible();
  await page.getByTestId('intro-skip').click();
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null && window.__game.state?.mode === 'tactical', null, { timeout: 120_000 });
}

async function settle(page: Page, ms = 800): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForFunction(() => window.__game!.debug.renderInfo().pending === 0, null, { timeout: 90_000 });
  await page.waitForTimeout(ms);
}

/** One sim step and the median of 20 draw submissions, measured directly (CLAUDE.md). */
async function measure(page: Page): Promise<{ calls: number; triangles: number; tick: number; draw: number }> {
  return page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    g.renderer.draw(s, 0, 0);
    const info = g.debug.renderInfo();
    let t0 = performance.now();
    for (let i = 0; i < 120; i++) g.sim.tick(s, 1 / 60, g.debug.noInput);
    const tick = (performance.now() - t0) / 120;
    const draws: number[] = [];
    for (let i = 0; i < 20; i++) {
      t0 = performance.now();
      g.renderer.draw(s, 0, 0);
      draws.push(performance.now() - t0);
    }
    draws.sort((a, b) => a - b);
    return { calls: info.calls, triangles: info.triangles, tick, draw: draws[10]! };
  });
}

/** Walk the player through feet waypoints by stepping the sim; true when every one was reached. */
async function walk(page: Page, pts: [number, number, number][]): Promise<boolean> {
  return page.evaluate((way) => {
    const g = window.__game!;
    const s = g.state!;
    for (const [tx, ty, tz] of way) {
      let ok = false;
      for (let i = 0; i < 60 * 90; i++) {
        const p = s.player;
        const dx = tx - p.pos[0];
        const dz = tz - p.pos[2];
        if (Math.hypot(dx, dz) < 0.3 && Math.abs(ty - p.pos[1]) < 0.4) {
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

/** Walk to the nearest open search point of building i (on a table / holding the key) and press E there. */
async function searchNear(page: Page, i: number, table: string | null, key = false): Promise<boolean> {
  const start = await page.evaluate(() => [...window.__game!.state!.player.pos] as [number, number, number]);
  const spots = await page.evaluate(([bi, tb, k]) => {
    const g = window.__game!;
    const det = g.debug.enterable(bi)!;
    const p = g.state!.player.pos;
    const open = det.search.filter((s) => !det.bp.rooms[s.room]!.locked && (tb === null || s.table === tb) && (!k || s.key === true));
    open.sort((a, b) => Math.abs(a.wpos[1] - p[1]) - Math.abs(b.wpos[1] - p[1]) || Math.hypot(a.wpos[0] - p[0], a.wpos[2] - p[2]) - Math.hypot(b.wpos[0] - p[0], b.wpos[2] - p[2]));
    return open.slice(0, 8).map((s) => g.debug.pathTo(s.wpos[0], s.wpos[1], s.wpos[2]));
  }, [i, table, key] as const);
  for (const path of spots) {
    if (!path) continue;
    await page.evaluate((p) => window.__game!.debug.teleport(p[0], p[2], 0, 0, p[1]), start);
    if (!(await walk(page, path))) continue;
    const got = await page.evaluate(() => {
      const g = window.__game!;
      const s = g.state!;
      const before = s.tactical!.lootSpots.filter((q) => q.taken).length;
      s.tactical!.hideouts = [];
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput, interact: true });
      for (let k = 0; k < 10; k++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
      return s.tactical!.lootSpots.filter((q) => q.taken).length - before;
    });
    if (got === 1) return true;
  }
  return false;
}

/** A zombie `dist` metres ahead (on the player's floor); aim at its head and fire until it is down. */
async function shootAhead(page: Page, dist: number, slotKey?: number): Promise<{ shots: number; weapon: string }> {
  if (slotKey !== undefined) {
    await page.evaluate((k) => window.__game!.debug.setInput({ weaponSlot: k }), slotKey);
    await page.waitForFunction(() => window.__game!.state!.player.loadout.switchT === 0, null, { timeout: 10_000 });
    await page.evaluate(() => window.__game!.debug.setInput(null));
  }
  return page.evaluate((d) => {
    const g = window.__game!;
    const s = g.state!;
    const p = s.player;
    s.flags.noSway = true;
    p.inv.ammo = Math.max(p.inv.ammo ?? 0, 40);
    const shots0 = p.stats.shots;
    const kills0 = p.stats.kills;
    const yaw0 = p.yaw;
    // Something may stand in the way (a house, a tree): try the next direction, up to eight.
    for (let attempt = 0; attempt < 8 && p.stats.kills === kills0; attempt++) {
      const yaw = yaw0 + (attempt * Math.PI) / 4;
      const x = p.pos[0] - Math.sin(yaw) * d;
      const z = p.pos[2] - Math.cos(yaw) * d;
      const id = g.debug.placeZombie(x, z, 'walker', false);
      // Indoors: up on the player's floor (placeZombie puts it on the ground).
      const zb0 = s.tactical!.zombies.find((q) => q.id === id);
      if (zb0) zb0.pos[1] = g.debug.supportAt(x, z, p.pos[1] + 0.3);
      for (let k = 0; k < 60 * 8; k++) {
        const zb = s.tactical!.zombies.find((q) => q.id === id);
        if (!zb || zb.hp <= 0 || zb.state === 'down') break;
        const dx = zb.pos[0] - p.pos[0];
        const dz = zb.pos[2] - p.pos[2];
        p.yaw = Math.atan2(-dx, -dz);
        p.pitch = Math.atan2(zb.pos[1] + 1.6 - (p.pos[1] + p.eye), Math.hypot(dx, dz));
        const fire = k % 20 === 19;
        g.sim.tick(s, 1 / 60, { ...g.debug.noInput, scope: true, fire, reload: p.weapon.mag === 0 });
      }
    }
    s.flags.noSway = false;
    for (let k = 0; k < 30; k++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
    return { shots: p.stats.shots - shots0, weapon: p.weapon.id };
  }, dist);
}

test('a new game: the rifle, the police station\'s pistol and shotgun indoors, the JGSDF armory\'s sniper rifle', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = trackErrors(page);
  const report: string[] = [];
  await startNewGame(page);
  await page.evaluate(() => {
    window.__game!.renderer.setAutoResolution(false);
    window.__game!.debug.setClock(10);
    window.__game!.state!.player.hp = 1e9; // the walks through the city run in real time too
  });
  await settle(page);
  await expect(page.getByTestId('hud-weapon')).toHaveAttribute('data-weapon', 'rifle');
  await expect(page.getByTestId('hud-weapon-name')).toHaveText('狩猟用ボルトアクション');

  // 1. Hunt with the rifle: a walker at 80 m.
  const kills0 = await page.evaluate(() => window.__game!.state!.player.stats.kills);
  const hunt = await shootAhead(page, 80);
  expect(await page.evaluate(() => window.__game!.state!.player.stats.kills)).toBeGreaterThan(kills0);
  report.push(`rifle: a walker at 80 m in ${hunt.shots} shot(s)`);
  await page.screenshot({ path: 'test-results/weapons-rifle.png' });

  // 2. Sendai: the police station's armory.
  await page.evaluate((c) => window.__game!.debug.gotoCell(c), SENDAI);
  await page.waitForFunction((c) => window.__game?.map != null && window.__game.state!.player.cell === c, SENDAI, { timeout: 180_000 });
  await page.evaluate(() => {
    window.__game!.debug.setClock(10);
    window.__game!.state!.player.hp = 1e9;
  });
  await settle(page);
  const police = await page.evaluate(() => {
    const g = window.__game!;
    const b = g.debug.enterables().find((e) => e.def === 'public.police')!;
    const det = g.debug.enterable(b.i)!;
    const door = det.links.find((l) => l.a === -1)!;
    g.debug.teleport(door.wpts[0]![0], door.wpts[0]![2], 0, 0, door.wpts[0]![1]);
    return { i: b.i, racks: det.search.filter((s) => s.table === 'weapons').length, locked: det.search.some((s) => s.key) };
  });
  expect(police.racks, 'the police armory has weapon shelves').toBeGreaterThanOrEqual(2);
  // A locked armory opens with the key from the duty room's key box.
  if (police.locked) expect(await searchNear(page, police.i, null, true), 'the duty room key box').toBe(true);
  expect(await searchNear(page, police.i, 'weapons'), 'first rack').toBe(true);
  expect(await searchNear(page, police.i, 'weapons'), 'second rack').toBe(true);
  const slots = await page.evaluate(() => window.__game!.state!.player.loadout.slots.map((s) => s?.id ?? null));
  expect(slots).toEqual(['rifle', 'shotgun', 'pistol']);
  report.push(`police station (${police.racks} weapon shelves${police.locked ? ', key from the duty room' : ', armory forced'}): slots ${slots.join(' / ')}`);
  await expect(page.getByTestId('hud-slots')).toContainText('散弾');

  // 3. Indoors: the shotgun (key 5) at 6 m, then the pistol (key 6) at 5 m, down the dojo (3F, 16 m long).
  await page.evaluate((bi) => {
    const g = window.__game!;
    const det = g.debug.enterable(bi)!;
    const hall = det.rooms.find((r) => r.use === 'hall' && r.level === 3)!;
    g.debug.teleport(hall.wx0 + 1.5, (hall.wz0 + hall.wz1) / 2, -Math.PI / 2, 0, hall.wy);
  }, police.i);
  await settle(page, 300);
  const sg = await shootAhead(page, 6, 1);
  expect(sg.weapon).toBe('shotgun');
  await settle(page, 300);
  await page.screenshot({ path: 'test-results/weapons-shotgun-indoors.png' });
  const pi = await shootAhead(page, 5, 2);
  expect(pi.weapon).toBe('pistol');
  await page.screenshot({ path: 'test-results/weapons-pistol-indoors.png' });
  const kills = await page.evaluate(() => window.__game!.state!.player.stats.kills);
  expect(kills).toBeGreaterThanOrEqual(kills0 + 3);
  report.push(`indoors: shotgun ${sg.shots} shot(s), pistol ${pi.shots} shot(s); ammo left ${await page.evaluate(() => window.__game!.state!.player.inv.ammo)}`);

  // 4. The garrison: the commander's safe (the key), then the armory's rack.
  const gi = await page.evaluate(() => {
    const g = window.__game!;
    const b = g.debug.enterables().find((e) => /^base\.jgsdf/.test(e.def))!;
    const det = g.debug.enterable(b.i)!;
    const safe = det.search.find((s) => s.key)!;
    const d = (l: (typeof det.links)[number]): number => Math.hypot(l.wpts[0]![0] - safe.wpos[0], l.wpts[0]![2] - safe.wpos[2]);
    const door = det.links.filter((l) => l.a === -1).sort((a, c) => d(a) - d(c))[0]!;
    g.debug.teleport(door.wpts[0]![0], door.wpts[0]![2], 0, 0, door.wpts[0]![1]);
    return b.i;
  });
  expect(await searchNear(page, gi, null, true), 'the safe').toBe(true);
  expect(await searchNear(page, gi, 'weapons'), 'the armory rack').toBe(true);
  const left = await page.evaluate(() => window.__game!.state!.tactical!.pickups?.map((g) => g.item.id) ?? []);
  expect(left).toContain('sniper');
  // Both long slots are full: E takes it in place of the weapon in the hands (the pistol is a sidearm:
  // the long gun that was last in the hands, the shotgun, goes down).
  await page.evaluate(() => window.__game!.debug.setInput({ weaponSlot: 1 }));
  await page.waitForFunction(() => window.__game!.state!.player.loadout.switchT === 0 && window.__game!.state!.player.loadout.active === 1);
  await page.evaluate(() => window.__game!.debug.setInput(null));
  await expect(page.getByTestId('hud-act')).toContainText('狙撃銃');
  await page.evaluate(() => {
    const g = window.__game!;
    g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput, interact: true });
    for (let k = 0; k < 10; k++) g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
  });
  const after = await page.evaluate(() => ({ slots: window.__game!.state!.player.loadout.slots.map((s) => s?.id ?? null), floor: window.__game!.state!.tactical!.pickups!.map((g) => g.item.id) }));
  expect(after.slots).toEqual(['rifle', 'sniper', 'pistol']);
  expect(after.floor).toContain('shotgun');
  report.push(`JGSDF garrison: key from the safe, sniper rifle from the armory (taken in place of the shotgun): ${after.slots.join(' / ')}`);
  await settle(page, 300);
  await page.screenshot({ path: 'test-results/weapons-sniper.png' });
  await page.evaluate(() => window.__game!.debug.setInput({ scope: true }));
  await page.waitForFunction(() => window.__game!.state!.player.aim.scopeT === 1);
  await page.screenshot({ path: 'test-results/weapons-sniper-scope.png' });
  await page.evaluate(() => window.__game!.debug.setInput(null));

  // The budget out in the city with the weapon in the hands.
  await page.evaluate(() => {
    const g = window.__game!;
    const b = g.debug.enterables().find((e) => e.def === 'public.police')!;
    g.debug.teleport((b.x0 + b.x1) / 2, b.z1 + 14, 0, -0.05);
  });
  await settle(page);
  const m = await measure(page);
  report.push(`Sendai street, weapon in the hands: ${m.calls} draw calls, ${m.triangles} triangles, sim ${m.tick.toFixed(2)} + draw ${m.draw.toFixed(2)} ms`);
  await page.screenshot({ path: 'test-results/weapons-city.png' });
  console.log(report.join('\n'));
  expect(m.calls).toBeLessThan(150);
  expect(m.triangles).toBeLessThan(500_000);
  expect(m.tick + m.draw).toBeLessThan(4);
  expect(errors).toEqual([]);
});

test('firing range: the weapons on the table, one picked up, every first-person view and sight, the budget', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await page.goto('/?range=1&res=fixed');
  await page.waitForFunction(() => (window.__game?.state?.tactical?.zombies.length ?? 0) >= 12);
  await page.evaluate(() => window.__game!.renderer.setAutoResolution(false));
  const table = await page.evaluate(() => window.__game!.state!.tactical!.pickups!.map((g) => g.item.id).sort());
  expect(table).toEqual(['antimat', 'bow', 'carbine', 'marksman', 'pistol', 'shotgun', 'sniper']);
  await expect(page.getByTestId('hud-ammo')).toHaveAttribute('data-arrows', '30');
  // Walk to the marksman rifle and press E: it goes into the free long slot.
  await page.evaluate(() => {
    const g = window.__game!;
    const m = g.state!.tactical!.pickups!.find((q) => q.item.id === 'marksman')!;
    g.debug.teleport(m.pos[0], m.pos[2] + 0.8, 0, -0.3);
  });
  await expect(page.getByTestId('hud-act')).toContainText('半自動');
  await page.evaluate(() => window.__game!.debug.setInput({ interact: true }));
  await page.waitForFunction(() => window.__game!.state!.player.loadout.slots[1]?.id === 'marksman');
  await page.evaluate(() => window.__game!.debug.setInput(null));
  // Every weapon in the hands, then through its sight.
  const report: string[] = [];
  for (const id of ['rifle', 'sniper', 'marksman', 'antimat', 'carbine', 'shotgun', 'pistol', 'bow']) {
    await page.evaluate((w) => {
      const g = window.__game!;
      const p = g.state!.player;
      const side = w === 'pistol';
      const slot = side ? 2 : 1;
      const def = { rifle: 4, sniper: 5, marksman: 3, antimat: 4, carbine: 1.5, shotgun: 1.25, pistol: 1.2, bow: 1.4 } as Record<string, number>;
      p.loadout.slots[slot] = { id: w, mag: 5, zeroIdx: 0, zoom: def[w]! };
      if (p.loadout.active === slot) p.loadout.active = side ? 0 : 0;
      g.debug.setInput({ weaponSlot: slot });
    }, id);
    await page.waitForFunction((w) => window.__game!.state!.player.weapon.id === w && window.__game!.state!.player.loadout.switchT === 0, id, { timeout: 15_000 });
    await page.evaluate(() => window.__game!.debug.setInput(null));
    await expect(page.getByTestId('hud-weapon')).toHaveAttribute('data-weapon', id);
    await page.waitForTimeout(300);
    const m = await measure(page);
    report.push(`${id}: ${m.calls} draw calls, ${m.triangles} triangles, sim ${m.tick.toFixed(2)} + draw ${m.draw.toFixed(2)} ms`);
    expect(m.calls).toBeLessThan(150);
    expect(m.tick + m.draw).toBeLessThan(4);
    await page.screenshot({ path: `test-results/weapons-range-${id}.png` });
    await page.evaluate(() => window.__game!.debug.setInput({ scope: true }));
    await page.waitForFunction(() => window.__game!.state!.player.aim.scopeT === 1);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `test-results/weapons-sight-${id}.png` });
    await page.evaluate(() => window.__game!.debug.setInput(null));
    await page.waitForFunction(() => window.__game!.state!.player.aim.scopeT === 0);
  }
  console.log(report.join('\n'));
  // The help's weapon table and the 360 px layout.
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/weapons-360.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(errors).toEqual([]);
});

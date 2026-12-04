import { expect, test, type Browser, type Page } from '@playwright/test';

// MP2: four browsers in one room fight in the same area. Each guest walks, aims and fires in its
// own browser; the host's sim takes their bodies and shots (hit-tested where the zombies were in the
// guest's picture). Zombies go for the nearest player; a player who falls leaves the pack on the
// ground, a team-mate takes it, and the fallen comes back at the base. Pins; traffic and the host's
// time with four players and a crowd. Guests have 100 ms of extra round trip (?netDelay=100).

function trackErrors(page: Page, tag: string): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${tag}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${tag}: ${String(err)}`));
  return errors;
}

async function newPage(browser: Browser, query: string, big: boolean): Promise<Page> {
  const ctx = await browser.newContext({ viewport: big ? { width: 1280, height: 720 } : { width: 480, height: 300 } });
  const page = await ctx.newPage();
  await page.goto(`/?res=fixed${query}`);
  await expect(page.getByTestId('title-screen')).toBeVisible();
  return page;
}

const ready = (page: Page) => page.waitForFunction(() => window.__game?.state != null && window.__game?.map != null, null, { timeout: 120_000 });

test('four players: one area, each their own fight, a fall and a return, a pack taken', async ({ browser }) => {
  test.setTimeout(600_000);
  const host = await newPage(browser, '&seed=4242', true);
  const guests = [
    await newPage(browser, '&netDelay=100', true),
    await newPage(browser, '&netDelay=100', false),
    await newPage(browser, '&netDelay=100', false),
  ];
  const names = ['アオ', 'ベニ', 'ミドリ'];
  const errors = [...trackErrors(host, 'host'), ...guests.flatMap((g, i) => trackErrors(g, names[i]!))];

  // --- room: the host and three guests ---
  await host.getByTestId('open-multiplayer').click();
  await host.getByTestId('mp-name').fill('ホスト');
  await host.getByTestId('mp-create').click();
  await expect(host.getByTestId('mp-lobby')).toBeVisible();
  const code = (await host.getByTestId('mp-room-code').textContent())!.trim();
  for (let i = 0; i < 3; i++) {
    const g = guests[i]!;
    await g.getByTestId('open-multiplayer').click();
    await g.getByTestId('mp-name').fill(names[i]!);
    await g.getByTestId('mp-code').fill(code);
    await g.getByTestId('mp-join').click();
    await expect(g.getByTestId('mp-lobby')).toBeVisible();
    await g.getByTestId('mp-ready').click();
  }
  await expect(host.getByTestId('mp-start')).toBeEnabled();
  await host.getByTestId('mp-start').click();
  await host.getByTestId('intro-skip').click();
  await host.getByTestId('start-0').click();
  await ready(host);
  for (const g of guests) await ready(g);

  const ids: number[] = [];
  for (const g of guests) ids.push(await g.evaluate(() => window.__game!.net.view.selfId));
  // The host's sim has every guest's body in its area, and each guest has been told where it stands.
  const bodies = () => host.evaluate(() => {
    const s = window.__game!.state!;
    return Object.fromEntries(Object.entries(s.players ?? {}).map(([k, p]) => [k, { pos: p.pos, cell: p.cell, hp: p.hp, dead: p.aim.deadT, shots: p.stats.shots, kills: p.stats.kills, inv: p.inv, warp: p.warp ?? 0 }]));
  });
  const hostCell = await host.evaluate(() => window.__game!.state!.tactical!.cell);
  await expect.poll(async () => Object.values(await bodies()).filter((b) => b.cell === hostCell).length, { timeout: 30_000 }).toBe(3);
  for (const g of guests) await expect.poll(() => g.evaluate(() => window.__game!.net.debug.guest()!.stats.selfs), { timeout: 30_000 }).toBeGreaterThan(0);
  // Keep the base quiet for the checks below (its own zombies stay where they are, far off).
  await host.evaluate(() => {
    const g = window.__game!;
    const p = g.state!.player.pos;
    g.debug.clearZombies(p[0], p[2], 120);
  });
  const hostKills = await host.evaluate(() => {
    const w = window as unknown as { kills: { pid?: number; by: unknown }[] };
    w.kills = [];
    window.__game!.sim.events.tap((e) => {
      if (e.type === 'zombieKilled') w.kills.push({ pid: e.pid, by: e.by });
    });
    return 0;
  });
  expect(hostKills).toBe(0);

  // --- 1. everyone walks their own way ---
  const moves = [{ moveZ: 1 }, { moveX: 1 }, { moveZ: -1 }];
  const start = await bodies();
  for (let i = 0; i < 3; i++) await guests[i]!.evaluate((m) => window.__game!.debug.setInput(m), moves[i]!);
  await host.evaluate(() => window.__game!.debug.setInput({ moveX: -1 }));
  await host.waitForTimeout(3000);
  for (const g of guests) await g.evaluate(() => window.__game!.debug.setInput(null));
  await host.evaluate(() => window.__game!.debug.setInput(null));
  await host.waitForTimeout(1500);
  const after = await bodies();
  const moved = ids.map((id) => Math.hypot(after[id]!.pos[0] - start[id]!.pos[0], after[id]!.pos[2] - start[id]!.pos[2]));
  console.log(`[mp2] walked (m): ${moved.map((m) => m.toFixed(1)).join(', ')}`);
  for (const m of moved) expect(m).toBeGreaterThan(1);
  // each body on the host is where that guest's own browser has it
  for (let i = 0; i < 3; i++) {
    const own = await guests[i]!.evaluate(() => window.__game!.state!.player.pos);
    const b = after[ids[i]!]!.pos;
    expect(Math.hypot(own[0] - b[0], own[2] - b[2])).toBeLessThan(1);
  }
  // they went different ways
  const dir = ids.map((id) => [after[id]!.pos[0] - start[id]!.pos[0], after[id]!.pos[2] - start[id]!.pos[2]]);
  expect(Math.abs(dir[0]![1]! - dir[2]![1]!)).toBeGreaterThan(1);

  // --- 2. everyone shoots: a zombie in front of each guest, killed by that guest's shot ---
  for (let i = 0; i < 3; i++) {
    const g = guests[i]!;
    const id = ids[i]!;
    // A walker 14 m away in a direction with nothing in the way.
    const zid = await host.evaluate((id) => {
      const gm = window.__game!;
      const p = gm.state!.players![String(id)]!;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = p.pos[0] - Math.sin(a) * 14;
        const z = p.pos[2] - Math.cos(a) * 14;
        const y = gm.debug.supportAt(x, z, Infinity);
        if (Math.abs(y - p.pos[1]) > 1.5) continue;
        if (!gm.debug.lineClear([p.pos[0], p.pos[1] + 1.6, p.pos[2]], [x, y + 1.2, z])) continue;
        return gm.debug.placeZombie(x, z, 'walker', false);
      }
      return -1;
    }, id);
    expect(zid).toBeGreaterThan(0);
    await expect.poll(() => g.evaluate((zid) => window.__game!.state!.tactical!.zombies.some((z) => z.id === zid), zid), { timeout: 20_000 }).toBe(true);
    await g.evaluate(() => window.__game!.debug.setInput({ scope: true }));
    await g.waitForTimeout(700);
    let dead = false;
    for (let shot = 0; shot < 5 && !dead; shot++) {
      await g.evaluate((zid) => {
        const gm = window.__game!;
        const s = gm.state!;
        const z = s.tactical!.zombies.find((q) => q.id === zid);
        if (!z) return;
        const p = s.player;
        const eye = [p.pos[0], p.pos[1] + p.eye, p.pos[2]];
        const dx = z.pos[0] - eye[0]!;
        const dz = z.pos[2] - eye[2]!;
        p.yaw = Math.atan2(-dx, -dz);
        p.pitch = Math.atan2(z.pos[1] + 1.25 - eye[1]!, Math.hypot(dx, dz));
      }, zid);
      await g.evaluate(() => window.__game!.debug.setInput({ scope: true, fire: true }));
      await g.waitForTimeout(400);
      await g.evaluate(() => window.__game!.debug.setInput({ scope: true, fire: false }));
      await g.waitForTimeout(1300);
      dead = await host.evaluate((zid) => {
        const z = window.__game!.state!.tactical!.zombies.find((q) => q.id === zid);
        return !z || z.hp <= 0 || z.state === 'down';
      }, zid);
    }
    await g.evaluate(() => window.__game!.debug.setInput(null));
    expect(dead).toBe(true);
  }
  // and the host fires too
  await host.evaluate(() => window.__game!.debug.setInput({ fire: true }));
  await host.waitForTimeout(300);
  await host.evaluate(() => window.__game!.debug.setInput(null));
  await host.waitForTimeout(1000);
  const shots = await bodies();
  const kills = await host.evaluate(() => (window as unknown as { kills: { pid?: number; by: unknown }[] }).kills);
  console.log(`[mp2] shots ${ids.map((id) => shots[id]!.shots).join(', ')}; kills by ${JSON.stringify(kills.map((k) => k.pid ?? 'host'))}`);
  for (const id of ids) {
    expect(shots[id]!.shots).toBeGreaterThan(0);
    expect(kills.some((k) => k.pid === id && k.by === 'player')).toBe(true);
  }
  expect(await host.evaluate(() => window.__game!.state!.player.stats.shots)).toBeGreaterThan(0);
  // the shooter's own browser counts the kill as its own (pid stripped)
  expect(await guests[0]!.evaluate(() => window.__game!.state!.player.stats.kills)).toBeGreaterThan(0);

  // --- 3. a zombie goes for the nearest player ---
  // Guest 3 walks off 30 m; a zombie told to chase the host is put 8 m from guest 3.
  const far = await host.evaluate((id) => {
    const gm = window.__game!;
    const p = gm.state!.players![String(id)]!;
    const h = gm.state!.player.pos;
    const away = Math.atan2(p.pos[0] - h[0], p.pos[2] - h[2]);
    for (let k = 0; k < 12; k++) {
      const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5;
      const x = h[0] + Math.sin(a) * 34;
      const z = h[2] + Math.cos(a) * 34;
      const y = gm.debug.supportAt(x, z, Infinity);
      if (Math.abs(y - h[1]) < 3 && gm.debug.lineClear([x, y + 1.2, z], [x + Math.sin(a) * 8, gm.debug.supportAt(x + Math.sin(a) * 8, z + Math.cos(a) * 8, Infinity) + 1.2, z + Math.cos(a) * 8])) return [x, z, a];
    }
    return null;
  }, ids[2]!);
  expect(far).not.toBeNull();
  const [fx, fz, fa] = far as [number, number, number];
  await guests[2]!.evaluate(([x, z]) => window.__game!.debug.teleport(x!, z!), [fx, fz]);
  await expect.poll(async () => { const b = (await bodies())[ids[2]!]!.pos; return Math.hypot(b[0] - fx, b[2] - fz); }, { timeout: 15_000 }).toBeLessThan(1);
  const chaser = await host.evaluate(([x, z, a]) => window.__game!.debug.placeZombie(x! + Math.sin(a!) * 8, z! + Math.cos(a!) * 8, 'walker', true), [fx, fz, fa]);
  expect(chaser).toBeGreaterThan(0);
  await expect.poll(() => host.evaluate((zid) => window.__game!.state!.tactical!.zombies.find((z) => z.id === zid)?.pid ?? null, chaser), { timeout: 15_000 }).toBe(ids[2]);
  const d0 = await host.evaluate(([zid, id]) => {
    const s = window.__game!.state!;
    const z = s.tactical!.zombies.find((q) => q.id === zid)!;
    const p = s.players![String(id)]!;
    return Math.hypot(z.pos[0] - p.pos[0], z.pos[2] - p.pos[2]);
  }, [chaser, ids[2]!]);
  await host.waitForTimeout(2000);
  const d1 = await host.evaluate(([zid, id]) => {
    const s = window.__game!.state!;
    const z = s.tactical!.zombies.find((q) => q.id === zid)!;
    const p = s.players![String(id)]!;
    return Math.hypot(z.pos[0] - p.pos[0], z.pos[2] - p.pos[2]);
  }, [chaser, ids[2]!]);
  console.log(`[mp2] chaser to guest 3: ${d0.toFixed(1)} m -> ${d1.toFixed(1)} m`);
  expect(d1).toBeLessThan(d0);
  // put it down before it bites
  await host.evaluate((zid) => {
    const g = window.__game!;
    const z = g.state!.tactical!.zombies.find((q) => q.id === zid);
    if (z) g.debug.clearZombies(z.pos[0], z.pos[2], 3);
  }, chaser);

  // --- pins: each guest points at something; everyone sees all of them ---
  for (let i = 0; i < 3; i++) await guests[i]!.keyboard.press(['KeyG', 'KeyH', 'KeyJ'][i]!);
  await host.keyboard.press('KeyK');
  for (const p of [host, ...guests]) await expect.poll(() => p.evaluate(() => window.__game!.net.view.pins.length), { timeout: 15_000 }).toBe(4);
  expect(new Set(await host.evaluate(() => window.__game!.net.view.pins.map((p) => p.kind)))).toEqual(new Set(['here', 'enemy', 'rally', 'supply']));
  await expect(host.getByTestId('mp-pin')).toHaveCount(4);

  // --- 4. guest 2 falls: the pack stays; guest 1 takes it; guest 2 comes back at the base ---
  const fallen = ids[1]!;
  const takerEars = (await bodies())[ids[0]!]!.inv.ears ?? 0;
  // Fill the pocket and fall in the same turn: no host frame in between (at the base, a minute
  // boundary there would hand the ears in to the stores before the fall).
  await host.evaluate((id) => {
    const g = window.__game!;
    const p = g.state!.players![String(id)]!;
    p.inv.ears = 7;
    p.inv.medicine = 2;
    g.sim.dispatch({ type: 'peerFall', pid: id, amount: 500 });
  }, fallen);
  await expect(guests[1]!.getByTestId('hud-death')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => host.evaluate((id) => (window.__game!.state!.tactical!.remains ?? []).filter((r) => r.pid === id).length, fallen), { timeout: 30_000 }).toBe(1);
  await expect(guests[1]!.getByTestId('hud-death')).toContainText('所持品はこの場に残る');
  const pack = await host.evaluate((id) => window.__game!.state!.tactical!.remains!.find((r) => r.pid === id)!, fallen);
  expect(pack.inv.ears).toBe(7);
  expect((await bodies())[fallen]!.inv.ears ?? 0).toBe(0);
  // the others see the body and its pack
  await expect.poll(() => guests[0]!.evaluate(() => (window.__game!.state!.tactical!.remains ?? []).length), { timeout: 15_000 }).toBe(1);
  // guest 1 walks up to it (beside it) and presses E
  await guests[0]!.evaluate(([x, z]) => window.__game!.debug.teleport(x! + 0.8, z!), [pack.pos[0], pack.pos[2]]);
  await expect(guests[0]!.getByTestId('hud-act')).toHaveAttribute('data-kind', 'remains', { timeout: 15_000 });
  await guests[0]!.screenshot({ path: 'test-results/mp2-remains.png' });
  await guests[0]!.evaluate(() => window.__game!.debug.setInput({ interact: true }));
  await expect.poll(async () => (await bodies())[ids[0]!]!.inv.ears ?? 0, { timeout: 15_000 }).toBe(takerEars + 7);
  await expect.poll(() => guests[0]!.evaluate(() => window.__game!.state!.player.inv.ears ?? 0), { timeout: 15_000 }).toBe(takerEars + 7);
  // the ears and the medicine went with them (rounds beyond what the taker can carry stay in the pack)
  const rest = await host.evaluate((id) => window.__game!.state!.tactical!.remains!.find((r) => r.pid === id)?.inv ?? {}, fallen);
  expect(rest.ears ?? 0).toBe(0);
  expect(rest.medicine ?? 0).toBe(0);
  // the return (BALANCE.multiplayer.reviveMinutes, shortened here) at the base
  const warp0 = (await bodies())[fallen]!.warp;
  await host.evaluate((id) => {
    const s = window.__game!.state!;
    s.players![String(id)]!.reviveAt = s.time.day * 1440 + s.time.minute;
  }, fallen);
  await expect.poll(async () => (await bodies())[fallen]!.dead, { timeout: 15_000 }).toBe(0);
  const back = (await bodies())[fallen]!;
  expect(back.hp).toBe(100);
  expect(back.warp).toBeGreaterThan(warp0);
  await expect(guests[1]!.getByTestId('hud-death')).toBeHidden({ timeout: 15_000 });
  await expect.poll(async () => {
    const own = await guests[1]!.evaluate(() => window.__game!.state!.player.pos);
    const b = (await bodies())[fallen]!.pos;
    return Math.hypot(own[0] - b[0], own[2] - b[2]);
  }, { timeout: 15_000 }).toBeLessThan(1);
  expect(await guests[1]!.evaluate(() => window.__game!.state!.player.hp)).toBe(100);
  // an empty pack is gone once its owner is up again (one with rounds left stays for the others)
  if (Object.keys(rest).length === 0) expect(await host.evaluate((id) => (window.__game!.state!.tactical!.remains ?? []).filter((r) => r.pid === id).length, fallen)).toBe(0);

  // --- pictures: the host sees three figures with their weapons and names; the pins ---
  await host.evaluate(() => {
    window.__game!.state!.player.pitch = -0.05;
  });
  // the guests stand in a row in front of the host, facing it
  for (let i = 0; i < 3; i++) {
    await guests[i]!.evaluate((i) => {
      const gm = window.__game!;
      const h = gm.net.bodies(0).find((b) => b.name === 'ホスト')!.pose;
      const a = h.yaw;
      const x = h.pos[0] - Math.sin(a) * 9 + Math.cos(a) * (i - 1) * 2.2;
      const z = h.pos[2] - Math.cos(a) * 9 - Math.sin(a) * (i - 1) * 2.2;
      gm.debug.teleport(x, z, a + Math.PI, 0);
    }, i);
  }
  await host.waitForTimeout(2500);
  await host.screenshot({ path: 'test-results/mp2-host.png' });
  await guests[0]!.evaluate(() => {
    const gm = window.__game!;
    const me = gm.state!.player.pos;
    const h = gm.net.bodies(0).find((b) => b.name === 'ホスト')!.pose.pos;
    gm.state!.player.yaw = Math.atan2(-(h[0] - me[0]), -(h[2] - me[2])) + 0.5;
  });
  await guests[0]!.waitForTimeout(1500);
  await guests[0]!.screenshot({ path: 'test-results/mp2-guest.png' });
  // the strategic map shows the party's pins too
  await host.keyboard.press('KeyM');
  await expect(host.getByTestId('mode-world')).toBeVisible();
  await host.waitForTimeout(500);
  await host.screenshot({ path: 'test-results/mp2-map.png' });
  await host.keyboard.press('KeyM');

  // --- 5. traffic and the host's time: four players fighting a crowd in one area ---
  await host.evaluate(() => {
    const g = window.__game!;
    setInterval(() => {
      const s = g.state;
      if (!s) return;
      for (const q of [s.player, ...Object.values(s.players ?? {})]) if (q.hp < 95 && q.aim.deadT <= 0) q.hp = 100;
    }, 30);
    g.debug.spawnZombies(120, 70);
    const p = g.state!.player.pos;
    for (const z of g.state!.tactical!.zombies) {
      if (z.hp > 0 && Math.hypot(z.pos[0] - p[0], z.pos[2] - p[2]) < 150) {
        z.state = 'chase';
        z.target = 'player';
        z.goal = [p[0], p[2]];
      }
    }
  });
  // everyone fires now and then
  for (const g of guests) await g.evaluate(() => {
    let on = false;
    setInterval(() => {
      on = !on;
      window.__game!.debug.setInput({ fire: on, scope: true });
    }, 700);
  });
  await host.waitForTimeout(7000);
  const traffic = {
    hostUp: await host.evaluate(() => window.__game!.net.view.up),
    hostDown: await host.evaluate(() => window.__game!.net.view.down),
    guestDown: await Promise.all(guests.map((g) => g.evaluate(() => window.__game!.net.view.down))),
    guestUp: await Promise.all(guests.map((g) => g.evaluate(() => window.__game!.net.view.up))),
    sizes: await host.evaluate(() => window.__game!.net.debug.host()!.sizes),
    shots: await host.evaluate(() => [...window.__game!.net.debug.host()!.peers.values()].map((p) => p.shots)),
  };
  console.log('[mp2] traffic (bytes/s, 5 s average):', JSON.stringify(traffic));
  // Budget of the room link: well under a home upload (the host sends 3 copies of everything).
  expect(traffic.hostUp).toBeLessThan(150_000);
  for (const u of traffic.guestUp) expect(u).toBeLessThan(10_000);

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
    const net = g.net.debug.host()!.cost;
    return {
      calls: a.calls, triangles: a.triangles, step: steps.reduce((x, y) => x + y, 0) / steps.length, stepMedian: steps[60]!, draw: draws[10]!,
      snapMs: net.snapMs, zombies: s.tactical!.zombies.filter((z) => z.hp > 0).length, players: 1 + Object.keys(s.players ?? {}).length,
    };
  });
  console.log(`[mp2] host with ${perf.players} players and ${perf.zombies} zombies: ${perf.calls} draw calls, ${perf.triangles} triangles, sim step ${perf.step.toFixed(3)} ms (median ${perf.stepMedian.toFixed(3)}) + draw submission ${perf.draw.toFixed(2)} ms + snapshot ${perf.snapMs.toFixed(2)} ms`);
  expect(perf.calls).toBeLessThan(150);
  expect(perf.triangles).toBeLessThan(500_000);
  expect(perf.step + perf.draw + perf.snapMs).toBeLessThan(4);
  for (const g of guests) await g.evaluate(() => window.__game!.debug.setInput(null));

  expect(errors).toEqual([]);
});

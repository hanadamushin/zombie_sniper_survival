import { expect, test, type Page } from '@playwright/test';

// P2: the base's clearing is small and ringed by trees. Hold E beside a tree: wood, a stump, room
// to build. The felled trees survive save and load; a building goes up on the cleared (and levelled)
// ground. Budget at the base after felling.

const SHOTS = 'tmp/p2';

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
  await page.waitForFunction(() => window.__game?.map != null);
  await page.evaluate(() => {
    const g = window.__game!;
    g.state!.flags.unlockAll = true;
    g.state!.flags.partnerNamed = true; // (her first talk is e2e/bed_partner.spec.ts)
    g.state!.world.cells.Z[g.state!.world.homeCell!] = 0;
    g.debug.clearZombies(512, 512, 2000);
  });
}

/** Wait until the renderer has drawn a few frames (and has nothing left to build). */
async function settle(page: Page, frames = 3): Promise<void> {
  const f0 = await page.evaluate(() => window.__game!.debug.renderInfo().frames);
  await page.waitForFunction((f) => window.__game!.debug.renderInfo().frames >= f && window.__game!.debug.renderInfo().pending === 0, f0 + frames, { timeout: 120_000 });
}

/** Stand beside a tree (on the side towards the base), looking at its trunk. */
const standAt = (page: Page, tree: number, back = 1.3) => page.evaluate(([ti, b]) => {
  const g = window.__game!;
  const m = g.map!;
  const x = m.trees.x[ti!]!, z = m.trees.z[ti!]!;
  const d = Math.hypot(x - 512, z - 512) || 1;
  const px = x - ((x - 512) / d) * b!, pz = z - ((z - 512) / d) * b!;
  g.debug.teleport(px, pz, Math.atan2(-(x - px), -(z - pz)), 0.05);
}, [tree, back] as const);

test('P2: fell a tree with E (wood, a stump), it stays felled after save and load, and a hut goes up on the cleared ground', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);

  // --- 1. The clearing: 60 m, the trees begin right outside it ---
  const info = await page.evaluate(() => {
    const g = window.__game!;
    const m = g.map!;
    let nearest = Infinity;
    for (let i = 0; i < m.trees.n; i++) nearest = Math.min(nearest, Math.hypot(m.trees.x[i]! - 512, m.trees.z[i]! - 512));
    return { cell: g.state!.player.cell, land: m.params.land, trees: m.trees.n, nearest, homeFlat: g.state!.world.homeFlat ?? null, version: g.state!.version };
  });
  console.log(`home cell ${info.cell} (${info.land}): ${info.trees} trees, the nearest ${info.nearest.toFixed(1)} m from the middle`);
  expect(info.homeFlat).toBeNull();
  expect(info.nearest).toBeGreaterThan(60);
  expect(info.nearest).toBeLessThan(85);

  // --- 2. A hut's site among the trees: refused for the trees, fine once they are gone ---
  const site = await page.evaluate(() => {
    const g = window.__game!;
    const m = g.map!;
    const onSite = (tx: number, ty: number): number[] => {
      const out: number[] = [];
      for (let i = 0; i < m.trees.n; i++) {
        const x = m.trees.x[i]!, z = m.trees.z[i]!;
        if (x > tx * 4 - 0.8 && x < (tx + 2) * 4 + 0.8 && z > ty * 4 - 0.8 && z < (ty + 2) * 4 + 0.8) out.push(i);
      }
      return out;
    };
    for (let r = 17; r < 27; r++) {
      for (let k = 0; k < 96; k++) {
        const a = (k / 96) * Math.PI * 2;
        const tx = Math.round(128 + Math.cos(a) * r), ty = Math.round(128 + Math.sin(a) * r);
        if (g.debug.siteError('hut', tx, ty) !== 'tree' || g.debug.siteError('hut', tx, ty, true) !== null) continue;
        const trees = onSite(tx, ty);
        if (trees.length < 1 || trees.length > 3) continue;
        // Uneven enough that the ground gets levelled.
        let lo = Infinity, hi = -Infinity;
        for (let y = ty; y <= ty + 2; y++) for (let x = tx; x <= tx + 2; x++) {
          const h = m.height[y * m.n + x]!;
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
        if (hi - lo < 0.4) continue;
        return { tx, ty, trees, span: hi - lo };
      }
    }
    return null;
  });
  expect(site).not.toBeNull();
  const { tx, ty, trees } = site!;
  console.log(`site: hut at tile ${tx},${ty} (${(Math.hypot(tx * 4 + 4 - 512, ty * 4 + 4 - 512)).toFixed(0)} m out), ${trees.length} tree(s) on it, ground differs by ${site!.span.toFixed(2)} m`);

  // --- 3. Beside the first tree: the prompt; hold E: the bar fills, the tree comes down ---
  const first = trees[0]!;
  await standAt(page, first, 4.5);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/fell-0-before.png` });
  await expect(page.getByTestId('hud-fell')).toHaveCount(0); // (too far)
  await standAt(page, first);
  await settle(page);
  await expect(page.getByTestId('hud-fell')).toBeVisible();
  await expect(page.getByTestId('hud-fell')).toContainText('長押し: 木を切る（木材 +');
  await expect(page.getByTestId('hud-fell')).toHaveAttribute('data-tree', String(first));
  const wood0 = await page.evaluate(() => window.__game!.state!.colony.stock.wood);
  await page.evaluate(() => window.__game!.debug.setInput({ interactHeld: true }));
  // Half-way: the bar is filling and nothing is felled yet.
  await page.waitForFunction(() => window.__game!.state!.player.aim.interactT > 0.8, null, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__game!.state!.build.felled ?? [])).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/fell-1-holding.png` });
  await page.waitForFunction((ti) => (window.__game!.state!.build.felled ?? []).includes(ti), first, { timeout: 120_000 });
  await page.evaluate(() => window.__game!.debug.setInput(null));
  const wood1 = await page.evaluate(() => window.__game!.state!.colony.stock.wood);
  expect(wood1).toBeGreaterThanOrEqual(wood0 + 3);
  expect(wood1).toBeLessThanOrEqual(wood0 + 8);
  await expect(page.getByTestId('hud-toast')).toContainText('木を切り倒した: 木材 +');
  await settle(page);
  const g1 = await page.evaluate(() => window.__game!.debug.ground());
  expect(g1.felled).toEqual([first]);
  expect(g1.stumps).toEqual([first]);
  await standAt(page, first, 4.5);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/fell-2-stump.png` });
  // Nothing stops a walk through where the trunk stood.
  const through = await page.evaluate((ti) => {
    const g = window.__game!;
    const m = g.map!;
    return g.debug.lineClear([m.trees.x[ti]! - 2, m.trees.y[ti]! + 1, m.trees.z[ti]!], [m.trees.x[ti]! + 2, m.trees.y[ti]! + 1, m.trees.z[ti]!]);
  }, first);
  expect(through).toBe(true);

  // The other trees on the site, the same way (by hand, E held).
  for (const ti of trees.slice(1)) {
    await standAt(page, ti);
    await settle(page, 2);
    await page.evaluate(() => window.__game!.debug.setInput({ interactHeld: true }));
    await page.waitForFunction((t) => (window.__game!.state!.build.felled ?? []).includes(t), ti, { timeout: 120_000 });
    await page.evaluate(() => window.__game!.debug.setInput(null));
  }
  expect(await page.evaluate(([x, y]) => window.__game!.debug.siteError('hut', x!, y!), [tx, ty])).toBeNull();

  // --- 4. Save, back to the title, continue: the trees are still down ---
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-tab-game').click();
  await page.getByTestId('save-slot1').click();
  await expect(page.getByTestId('menu-status')).not.toBeEmpty();
  await page.getByTestId('menu-title').click();
  await expect(page.getByTestId('title-screen')).toBeVisible();
  await page.getByTestId('continue').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
  await settle(page);
  const g2 = await page.evaluate(() => ({ ground: window.__game!.debug.ground(), felled: window.__game!.state!.build.felled ?? [], version: window.__game!.state!.version }));
  expect(g2.felled).toEqual(trees);
  expect(g2.ground.felled.sort()).toEqual([...trees].sort());
  expect(g2.version).toBeGreaterThanOrEqual(16);
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'tactical' }));
  await standAt(page, first, 4.5);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/fell-3-loaded.png` });

  // --- 5. The build screen says why a wooded tile is refused; the cleared site takes the hut, on levelled ground ---
  const wooded = await page.evaluate(() => {
    const g = window.__game!;
    for (let r = 17; r < 27; r++) for (let k = 0; k < 96; k++) {
      const x = Math.round(128 + Math.cos((k / 96) * Math.PI * 2) * r), y = Math.round(128 + Math.sin((k / 96) * Math.PI * 2) * r);
      if (g.debug.siteError('hut', x, y) === 'tree') return [x, y];
    }
    return null;
  });
  expect(wooded).not.toBeNull();
  await page.evaluate(([x, y]) => {
    const g = window.__game!;
    g.state!.flags.unlockAll = true;
    g.debug.give('wood', 60);
    g.debug.addSurvivors(3, 'construction');
    g.dispatch({ type: 'placeBlueprint', def: 'hut', tx: x!, ty: y!, rot: 0 });
  }, [tx, ty]);
  await page.waitForFunction(() => window.__game!.state!.build.structures.some((s) => s.def === 'hut'), null, { timeout: 60_000 });
  const placed = await page.evaluate(([x, y]) => {
    const g = window.__game!;
    const m = g.map!;
    const st = g.state!.build.structures.find((s) => s.def === 'hut')!;
    let lo = Infinity, hi = -Infinity;
    for (let yy = y!; yy <= y! + 2; yy++) for (let xx = x!; xx <= x! + 2; xx++) {
      const h = m.height[yy * m.n + xx]!;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return { pad: st.pad ?? null, padWork: st.padWork ?? 0, span: hi - lo, stumps: g.debug.ground().stumps };
  }, [tx, ty]);
  console.log(`hut placed: ground levelled to ${placed.pad?.toFixed(2)} m, +${placed.padWork} construction output`);
  expect(placed.pad).not.toBeNull();
  expect(placed.padWork).toBeGreaterThan(0);
  expect(placed.span).toBeLessThan(0.001);
  expect(placed.stumps.filter((s) => trees.includes(s))).toEqual([]); // (under the hut)
  // The builders raise it.
  const built = await page.evaluate(() => {
    const g = window.__game!;
    for (let i = 0; i < 60 * 60 * 30; i++) {
      g.sim.tick(g.state!, 1 / 60, { ...g.debug.noInput });
      if (i % 60 === 0 && g.state!.build.structures.some((s) => s.def === 'hut' && s.progress >= 1)) return true;
    }
    return false;
  });
  expect(built).toBe(true);
  await page.evaluate(([x, y]) => {
    const g = window.__game!;
    g.debug.setClock(12);
    const cx = (x! + 1) * 4, cz = (y! + 1) * 4;
    const d = Math.hypot(cx - 512, cz - 512);
    const px = cx - ((cx - 512) / d) * 13, pz = cz - ((cz - 512) / d) * 13;
    g.debug.teleport(px, pz, Math.atan2(-(cx - px), -(cz - pz)), 0.02);
  }, [tx, ty]);
  await settle(page, 4);
  await page.screenshot({ path: `${SHOTS}/fell-4-hut.png` });

  // The build screen: a wooded tile is refused with its reason.
  await page.evaluate(() => window.__game!.dispatch({ type: 'setMode', mode: 'command' }));
  await expect(page.getByTestId('mode-command')).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(([x, y]) => window.__game!.debug.siteError('hut', x!, y!), wooded!)).toBe('tree');

  expect(errors).toEqual([]);
});

test('P2: the budget holds at the base after felling', async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  // Fell the 30 trees nearest to the base, stand at the edge of the clearing looking at the stumps and the wood behind them.
  const felled = await page.evaluate(() => {
    const g = window.__game!;
    const m = g.map!;
    const order = Array.from({ length: m.trees.n }, (_, i) => i).sort((a, b) => Math.hypot(m.trees.x[a]! - 512, m.trees.z[a]! - 512) - Math.hypot(m.trees.x[b]! - 512, m.trees.z[b]! - 512));
    const pick = order.slice(0, 30);
    for (const ti of pick) g.debug.fell(ti);
    const t = pick[0]!;
    const x = m.trees.x[t]!, z = m.trees.z[t]!;
    const d = Math.hypot(x - 512, z - 512);
    g.debug.teleport(512 + ((x - 512) / d) * 50, 512 + ((z - 512) / d) * 50, Math.atan2(-(x - 512), -(z - 512)), 0);
    return g.debug.ground();
  });
  expect(felled.felled.length).toBe(30);
  expect(felled.stumps.length).toBe(30);
  await settle(page, 4);
  await page.screenshot({ path: `${SHOTS}/fell-5-thirty.png` });
  const p = await page.evaluate(async () => {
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
  console.log(`base after felling 30 trees: ${p.calls} draw calls, ${p.triangles} triangles, sim step ${p.tick.toFixed(3)} ms + draw submission ${p.draw.toFixed(2)} ms (median)`);
  expect(p.calls).toBeLessThan(150);
  expect(p.triangles).toBeLessThan(500_000);
  expect(p.tick + p.draw).toBeLessThan(4);
});

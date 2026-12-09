// V2: the cars and signals of the real areas. In the heaviest city areas, from the highest firing
// position over the middle and on the ground by the densest cluster of cars, measure the three budgets
// (draw calls, triangles, sim + draw submission) with the vehicles drawn and hidden (before / after),
// then a suburb and a farming village. Screenshots: test-results/v2-*.png. PLACES=name,name runs only those.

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
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 60_000 });
}

async function settle(page: Page, ms = 1200): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForFunction(() => window.__game!.debug.renderInfo().pending === 0, null, { timeout: 90_000 });
  await page.waitForTimeout(ms);
}

interface Sample {
  calls: number;
  triangles: number;
  tick: number;
  draw: number;
  near: number;
  far: number;
  signals: number;
  meshes: number;
}

/**
 * The three budgets (as e2e/realmap_all.spec.ts), with the vehicles hidden (before) and shown (after).
 * The calls and triangles of both are read from two draws back to back (the sim ticks between the
 * samples would otherwise move the zombies and the camera's surroundings); then each is timed.
 */
async function measure(page: Page): Promise<{ before: Sample; after: Sample }> {
  return page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    const sample = (on: boolean): Sample => {
      g.debug.vehicles(on);
      g.renderer.draw(s, 0, 0);
      const info = g.debug.renderInfo();
      const v = g.debug.vehicles();
      return { calls: info.calls, triangles: info.triangles, tick: 0, draw: 0, near: v.near, far: v.far, signals: v.signals, meshes: v.meshes };
    };
    const before = sample(false);
    const after = sample(true);
    for (const [m, on] of [[before, false], [after, true]] as const) {
      g.debug.vehicles(on);
      let t0 = performance.now();
      for (let i = 0; i < 60; i++) g.sim.tick(s, 1 / 60, { ...g.debug.noInput });
      m.tick = (performance.now() - t0) / 60;
      // Median of 20 draws: one garbage-collection pause must not decide the result.
      const draws: number[] = [];
      for (let i = 0; i < 20; i++) {
        t0 = performance.now();
        g.renderer.draw(s, 0, 0);
        draws.push(performance.now() - t0);
      }
      draws.sort((a, b) => a - b);
      m.draw = draws[10]!;
    }
    g.debug.vehicles(true);
    return { before, after };
  });
}

async function enter(page: Page, cell: number): Promise<void> {
  expect(await page.evaluate((c) => window.__game!.debug.gotoCell(c), cell)).toBe(cell);
  await page.waitForFunction((c) => {
    const info = window.__game!.debug.realInfo();
    return info !== null && info.cell === c && info.real;
  }, cell, { timeout: 60_000 });
}

/** From the highest firing position over the middle ('vantage'), on the ground by the densest cluster of cars, or above it. */
async function view(page: Page, where: 'vantage' | 'ground' | 'above'): Promise<void> {
  await page.evaluate((w) => {
    const g = window.__game!;
    const map = g.map!;
    if (w === 'vantage') {
      const v = [...map.vantages].sort((a, b) => b.pos[1] - Math.hypot(b.pos[0] - 512, b.pos[2] - 512) * 0.05 - (a.pos[1] - Math.hypot(a.pos[0] - 512, a.pos[2] - 512) * 0.05))[0]!;
      g.debug.teleport(v.pos[0], v.pos[2], Math.atan2(-(512 - v.pos[0]), -(512 - v.pos[2])), -0.14, v.pos[1]);
    } else {
      const vs = map.vehicles ?? [];
      let best = vs[0]!;
      let most = -1;
      for (const v of vs) {
        const n = vs.filter((q) => Math.hypot(q.x - v.x, q.z - v.z) < 40).length;
        if (n > most) {
          most = n;
          best = v;
        }
      }
      const x = best.x + 12;
      const z = best.z + 9;
      const up = w === 'above' ? 40 : 0;
      const yaw = Math.atan2(-(best.x - x), -(best.z - z));
      const pitch = up ? -Math.atan2(up + 1.6, Math.hypot(12, 9)) : -0.08;
      g.debug.teleport(x, z, yaw, pitch, up ? g.debug.supportAt(x, z, 1000) + up : undefined);
    }
    g.debug.setClock(10);
    g.dispatch({ type: 'setSpeed', speed: 0 });
  }, where);
}

const HEAVY: { name: string; cell: number }[] = [
  { name: 'sapporo_kita', cell: 4633 },
  { name: 'utsunomiya', cell: 16811 },
  { name: 'tokyo_station', cell: 18480 },
  { name: 'shinjuku', cell: 18312 },
  { name: 'nagoya', cell: 19289 },
  { name: 'osaka_umeda', cell: 20112 },
];
const LIGHT: { name: string; cell: number }[] = [
  { name: 'suburb', cell: 16810 },
  { name: 'rural', cell: 16643 },
];

test('V2: cars and signals in the heaviest areas, within the budgets (with and without them)', async ({ page }) => {
  test.setTimeout(2_400_000);
  const errors = trackErrors(page);
  await page.goto('/?seed=12&scenario=0');
  await startNewGame(page);
  const only = process.env.PLACES?.split(',');
  const rows: string[] = [];
  const fmt = (m: Sample): string => `${m.calls} calls, ${(m.triangles / 1e4).toFixed(1)}万 tris, sim ${m.tick.toFixed(2)} + draw ${m.draw.toFixed(2)} ms`;
  for (const p of [...HEAVY, ...LIGHT].filter((q) => !only || only.includes(q.name))) {
    await enter(page, p.cell);
    const counts = await page.evaluate(() => ({ v: window.__game!.map!.vehicles?.length ?? 0, s: window.__game!.map!.signals?.length ?? 0 }));
    expect(counts.v, p.name).toBeGreaterThan(0);
    for (const where of ['vantage', 'ground', 'above'] as const) {
      await view(page, where);
      await settle(page);
      const { before, after } = await measure(page);
      rows.push(`${p.name} ${p.cell} ${where} (${counts.v} cars, ${counts.s} poles; drawn ${after.near} models + ${after.far} boxes, ${after.signals} poles, ${after.meshes} meshes): before ${fmt(before)} → after ${fmt(after)}`);
      console.log(rows.at(-1));
      await page.screenshot({ path: `test-results/v2-${p.name}-${where}.png` });
      expect.soft(after.calls, `${p.name} ${where}`).toBeLessThan(150);
      expect.soft(after.triangles, `${p.name} ${where}`).toBeLessThan(500_000);
      expect.soft(after.tick + after.draw, `${p.name} ${where}`).toBeLessThan(4);
      // The layer costs a draw call per mesh it fills at most (a mesh per kind, one for the boxes and the poles).
      expect.soft(after.meshes, `${p.name} ${where}`).toBeLessThanOrEqual(7);
      expect.soft(after.calls - before.calls, `${p.name} ${where}`).toBeLessThanOrEqual(after.meshes);
    }
  }
  console.log(`[V2 vehicles]\n${rows.join('\n')}`);
  expect(errors).toEqual([]);
});

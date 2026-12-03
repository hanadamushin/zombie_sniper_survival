// P1: the owner met an invisible wall at the bottom of a house's entrance steps. In the start area
// (22758, a farming village on a slope): the house with the tallest flight near the start is walked up
// with "forward" held from 2.5 m before its bottom step (the real simulation), and its step boxes — the
// collision, as the sim sees it — are drawn over the picture from the front, from above and from the side.
// Screenshots: test-results/p1-steps-*.png. The count over the whole country is tools/real/doors.ts --player.

import { expect, test, type Page } from '@playwright/test';

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

async function settle(page: Page, ms = 900): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForFunction(() => window.__game!.debug.renderInfo().pending === 0, null, { timeout: 120_000 });
  await page.waitForTimeout(ms);
}

/** Hold the camera at `eye` looking at `at` (null: the game's own camera), and outline `boxes` over the canvas. */
async function view(page: Page, eye: [number, number, number] | null, at: [number, number, number] | null, boxes: Box[]): Promise<void> {
  await page.evaluate(
    ([eye, at, boxes]) => {
      type V3 = { x: number; y: number; z: number; set(x: number, y: number, z: number): V3; project(c: unknown): V3 };
      type Cam = { position: V3; lookAt(x: number, y: number, z: number): void; updateMatrixWorld(): void; constructor: unknown };
      const g = window.__game!;
      const w = window as unknown as { __p1cam?: Cam; __p1hold?: [number[], number[]] | null };
      if (!w.__p1cam) {
        // The camera, by a sub-renderer of the test's own; registered last, its update runs after the game's camera.
        g.renderer.register({
          id: 'p1-steps',
          init: (ctx) => (w.__p1cam = ctx.camera as unknown as Cam),
          update: () => {
            const h = w.__p1hold;
            if (!h || !w.__p1cam) return;
            w.__p1cam.position.set(h[0][0]!, h[0][1]!, h[0][2]!);
            w.__p1cam.lookAt(h[1][0]!, h[1][1]!, h[1][2]!);
            w.__p1cam.updateMatrixWorld();
          },
        });
      }
      w.__p1hold = eye && at ? [eye, at] : null;
      // The outline: a 2D canvas over the game's, redrawn every frame from the camera as it is.
      let c = document.getElementById('p1-boxes') as HTMLCanvasElement | null;
      if (!c) {
        c = document.createElement('canvas');
        c.id = 'p1-boxes';
        c.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:50';
        document.body.appendChild(c);
      }
      const canvas = c;
      canvas.width = innerWidth;
      canvas.height = innerHeight;
      const cx = canvas.getContext('2d')!;
      const cam = w.__p1cam!;
      const V = (cam.position as unknown as { constructor: new () => V3 }).constructor;
      const draw = (): void => {
        cx.clearRect(0, 0, canvas.width, canvas.height);
        cx.lineWidth = 2;
        for (const [k, b] of (boxes as Box[]).entries()) {
          const pts = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const v = new V().set(i & 1 ? b.x1 : b.x0, i & 2 ? b.y1 : b.y0, i & 4 ? b.z1 : b.z0).project(cam);
            return [(v.x * 0.5 + 0.5) * canvas.width, (-v.y * 0.5 + 0.5) * canvas.height, v.z] as const;
          });
          cx.strokeStyle = k === 0 ? '#ff3b3b' : '#3bff6e';
          for (const [a, d] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const) {
            if (pts[a]![2] > 1 || pts[d]![2] > 1) continue;
            cx.beginPath();
            cx.moveTo(pts[a]![0], pts[a]![1]);
            cx.lineTo(pts[d]![0], pts[d]![1]);
            cx.stroke();
          }
        }
        if (document.getElementById('p1-boxes') === canvas) requestAnimationFrame(draw);
      };
      requestAnimationFrame(draw);
    },
    [eye, at, boxes] as const,
  );
}

test('P1: the player walks up a house\'s entrance steps on a slope; the step boxes are the steps drawn', async ({ page }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/');
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const g = window.__game!;
    g.debug.setClock(10);
    g.state!.tactical!.zombies.length = 0;
  });

  // The house with the tallest flight within 300 m of the player: its step boxes (stair solids of the building).
  const pick = await page.evaluate(() => {
    const g = window.__game!;
    const map = g.map!;
    const p = g.state!.player.pos;
    const by = new Map<number, Box[]>();
    for (const s of map.solids) {
      if (s.kind !== 'stair') continue;
      const b = map.buildings[s.ref];
      if (b?.enter === undefined) continue;
      const def = map.placements[b.enter]!.def;
      if (!def.startsWith('house.')) continue;
      if (Math.hypot((s.x0 + s.x1) / 2 - p[0], (s.z0 + s.z1) / 2 - p[2]) > 300) continue;
      (by.get(b.enter) ?? by.set(b.enter, []).get(b.enter)!).push({ x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, z0: s.z0, z1: s.z1 });
    }
    let best: { enter: number; def: string; boxes: Box[]; rise: number } | null = null;
    for (const [enter, boxes] of by) {
      // One flight: from the lowest box, the boxes that touch one already in it.
      boxes.sort((a, b) => a.y1 - b.y1);
      const lo = boxes[0]!;
      const flight = [lo];
      const touch = (a: Box, b: Box): boolean => a.x0 <= b.x1 + 0.05 && b.x0 <= a.x1 + 0.05 && a.z0 <= b.z1 + 0.05 && b.z0 <= a.z1 + 0.05;
      for (let grew = true; grew; ) {
        grew = false;
        for (const b of boxes) {
          if (flight.includes(b) || !flight.some((f) => touch(f, b))) continue;
          flight.push(b);
          grew = true;
        }
      }
      flight.sort((a, b) => a.y1 - b.y1);
      const rise = flight[flight.length - 1]!.y1 - lo.y1;
      if (flight.length >= 3 && (!best || rise > best.rise)) best = { enter, def: map.placements[enter]!.def, boxes: flight, rise };
    }
    return best;
  });
  expect(pick, 'a house with a flight of steps near the start').not.toBeNull();
  const { boxes } = pick!;
  const lo = boxes[0]!;
  const hi = boxes[boxes.length - 1]!;
  const c = (b: Box): [number, number] => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  const [lx, lz] = c(lo);
  const [hx, hz] = c(hi);
  const len = Math.hypot(hx - lx, hz - lz) || 1;
  const dx = (hx - lx) / len;
  const dz = (hz - lz) / len;
  const sx = lx - dx * 2.5;
  const sz = lz - dz * 2.5;
  console.log(`[P1] ${pick!.def}: ${boxes.length} step boxes, top ${hi.y1.toFixed(2)} m, bottom step ${lo.y1.toFixed(2)} m, flight rises ${(hi.y1 - lo.y1).toFixed(2)} m`);

  // Front: from where the player stands, looking up the steps.
  const yaw = Math.atan2(-dx, -dz);
  await page.evaluate(([x, z, yaw]) => window.__game!.debug.teleport(x!, z!, yaw!, 0.15), [sx, sz, yaw] as const);
  await settle(page);
  await view(page, null, null, boxes);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/p1-steps-front.png' });

  // Walk up with "forward" held (the real simulation, as the game runs it).
  const walk = await page.evaluate(([yaw]) => {
    const g = window.__game!;
    const s = g.state!;
    s.player.yaw = yaw!;
    const start = s.player.pos[1];
    let top = start;
    for (let i = 0; i < 6 * 60; i++) {
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput, moveZ: 1 });
      top = Math.max(top, s.player.pos[1]);
    }
    return { start, top, end: [...s.player.pos] };
  }, [yaw] as const);
  console.log(`[P1] the walk: from ${walk.start.toFixed(2)} m up to ${walk.top.toFixed(2)} m, ends at (${walk.end.map((v) => v.toFixed(2)).join(', ')})`);
  expect(walk.top, 'the player got to the top of the steps').toBeGreaterThan(hi.y1 - 0.05);

  // From above and from the side, the camera held still, the boxes outlined (red: the bottom step).
  const midX = (lx + hx) / 2;
  const midZ = (lz + hz) / 2;
  const midY = (lo.y1 + hi.y1) / 2;
  await view(page, [midX - dx * 0.5, hi.y1 + 6, midZ - dz * 0.5], [midX, midY, midZ], boxes);
  await settle(page, 600);
  await page.screenshot({ path: 'test-results/p1-steps-top.png' });
  await view(page, [midX + dz * 4, midY + 0.6, midZ - dx * 4], [midX, midY, midZ], boxes);
  await settle(page, 600);
  await page.screenshot({ path: 'test-results/p1-steps-side.png' });
  await view(page, null, null, []);
  expect(errors.filter((e) => !/favicon|404/.test(e))).toEqual([]);
});

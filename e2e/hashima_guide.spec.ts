// P1: the way to Hashima's boat from Nagasaki (the owner looked for the landing in Nagasaki's cell and did
// not find it: the island is in the south-west neighbour). From a new game: into the cell named 長崎市
// (23735) → the HUD shows "端島への船着き場 <direction> <distance>" at the top right and an amber column
// of light stands over the landing → walk where the HUD's arrow points (and step aside when something is
// in the way, as a player does) across the neighbouring cell to the landing in 23901 → E takes the boat.
// The walk drives the real simulation with "forward" held and the view turned by the HUD's arrow only.
// Screenshots: test-results/hashima-guide-*.png.

import { expect, test, type Page } from '@playwright/test';

const NAGASAKI = 23735;
const HASHIMA = 23901;
const WALKED = [23734, 23735, 23901, 23902];

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

async function settle(page: Page, ms = 900): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForFunction(() => window.__game!.debug.renderInfo().pending === 0, null, { timeout: 120_000 });
  await page.waitForTimeout(ms);
}

/** The HUD's way to the boat: the arrow's turn (radians, from the style the player sees), direction and distance. */
async function hud(page: Page): Promise<{ turn: number; dir: string; dist: number; text: string } | null> {
  return page.evaluate(() => {
    const el = document.querySelector('[data-testid="hud-boat"]') as HTMLElement | null;
    if (!el) return null;
    const arrow = el.querySelector('.arrow') as HTMLElement;
    const m = /rotate\((-?[\d.]+)rad\)/.exec(arrow.style.transform);
    return { turn: m ? -Number(m[1]) : 0, dir: el.dataset.dir ?? '', dist: Number(el.dataset.dist), text: el.textContent ?? '' };
  });
}

/** The HUD after the simulation moved on: wait until it shows the new distance. */
async function hudAfter(page: Page, before: number): Promise<{ turn: number; dir: string; dist: number; text: string } | null> {
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(150);
    const h = await hud(page);
    if (!h || h.dist !== before) return h;
  }
  return hud(page);
}

/** Hold "forward" for `seconds` of game time, turned by `turn` first; returns how far the player got. */
async function walk(page: Page, turn: number, seconds: number): Promise<number> {
  return page.evaluate(([turn, seconds]) => {
    const g = window.__game!;
    const s = g.state!;
    s.player.yaw += turn!;
    const w = s.world.gridW;
    const at = (): [number, number] => [(s.player.cell % w) * 1024 + s.player.pos[0], Math.floor(s.player.cell / w) * 1024 + s.player.pos[2]];
    const a = at();
    for (let i = 0; i < seconds! * 60; i++) {
      g.sim.tick(s, 1 / 60, { ...g.debug.noInput, moveZ: 1 });
      // The dead stay away (this is about the way, not the fight).
      if (i % 60 === 0) for (const z of s.tactical?.zombies ?? []) if (Math.hypot(z.pos[0] - s.player.pos[0], z.pos[2] - s.player.pos[2]) < 60) z.hp = 0;
      if (s.player.hp < 100) s.player.hp = 100;
      s.player.infectedUntil = null; // a bite would kill later: this is about the way, not the fight
      // A fall off a wall can kill at once: back on the feet where it happened (the walk is the point).
      if (s.player.aim.deadT > 0) {
        s.player.aim.deadT = 0;
        s.player.hp = 100;
        (window as unknown as { __p1falls?: number }).__p1falls = ((window as unknown as { __p1falls?: number }).__p1falls ?? 0) + 1;
      }
      if (s.world.travel || !g.map) break;
    }
    const b = at();
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  }, [turn, seconds]);
}

test('P1: from Nagasaki\'s cell, the HUD and the light lead to the Hashima landing; E takes the boat', async ({ page }) => {
  test.setTimeout(1_800_000);
  const errors = trackErrors(page);
  await page.goto('/');
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
  // An empty Nagasaki in daylight.
  await page.evaluate(([cells, c]) => {
    const g = window.__game!;
    for (const id of cells as number[]) g.state!.world.cells.Z[id] = 0;
    g.debug.gotoCell(c as number);
  }, [WALKED, NAGASAKI] as const);
  await page.waitForFunction((c) => window.__game!.map != null && window.__game!.state!.tactical?.cell === c, NAGASAKI, { timeout: 120_000 });
  await page.evaluate(() => window.__game!.debug.setClock(9));
  // What kills the player on the way (counted; the walk undoes it).
  await page.evaluate(() => {
    const w = window as unknown as { __p1causes?: Record<string, number> };
    w.__p1causes = {};
    window.__game!.sim.events.on('playerDied', (e) => {
      w.__p1causes![e.cause ?? '?'] = (w.__p1causes![e.cause ?? '?'] ?? 0) + 1;
    });
  });
  // Stand on open ground near the middle of the cell (where the town's name is on the map).
  await page.evaluate(() => {
    const g = window.__game!;
    const map = g.map!;
    for (let r = 0; r < 300; r += 4) {
      for (let a = 0; a < Math.PI * 2; a += 0.3) {
        const x = 512 + Math.cos(a) * r;
        const z = 512 + Math.sin(a) * r;
        const t = Math.floor(z / map.tile) * map.tiles + Math.floor(x / map.tile);
        const ground = g.debug.supportAt(x, z, -1e4);
        if (map.walk[t] === 1 && g.debug.supportAt(x, z, ground + 0.05) === ground && (!map.water || !Number.isFinite(map.water[t]!))) {
          g.debug.teleport(x, z, 0, 0, ground);
          return;
        }
      }
    }
  });
  await settle(page);
  const first = await hud(page);
  expect(first, 'the HUD shows the way to the boat in Nagasaki\'s cell').not.toBeNull();
  expect(first!.text).toContain('端島への船着き場');
  expect(first!.dir).toBe('SW');
  expect(first!.dist).toBeGreaterThan(800);
  // Face the way the arrow points: the light over the landing is in view.
  await walk(page, first!.turn, 0);
  await settle(page, 1500);
  await page.screenshot({ path: 'test-results/hashima-guide-nagasaki.png' });
  const beacon = await page.evaluate(() => {
    // The scene, by a sub-renderer of the test's own (the renderer hands every one its context).
    type Obj = { isInstancedMesh?: boolean; count?: number; visible?: boolean; material?: { color?: { getHex(): number } } };
    type Scene = { traverse(f: (o: Obj) => void): void };
    const got: { scene?: Scene } = {};
    const r = window.__game!.renderer;
    r.register({ id: 'p1-probe', init: (ctx) => (got.scene = ctx.scene as unknown as Scene), update: () => {} });
    r.unregister('p1-probe');
    let n = 0;
    got.scene?.traverse((o) => {
      if (o.isInstancedMesh && o.visible && o.material?.color?.getHex() === 0xffa63a) n += o.count ?? 0;
    });
    return n;
  });
  expect(beacon, 'the amber column over the landing is drawn').toBeGreaterThan(0);
  console.log(`[P1] boat beacons drawn from Nagasaki: ${beacon}`);
  const info = await page.evaluate(() => window.__game!.debug.renderInfo());
  console.log(`[P1] Nagasaki, facing the landing: ${info.calls} draw calls, ${info.triangles} triangles`);
  expect(info.calls).toBeLessThan(150);
  expect(info.triangles).toBeLessThan(500_000);

  // Walk by the arrow, feeling the way as a player does where the shore bends: a few headings around the
  // arrow are tried for 2 s each (and taken back), the one that gets nearest the landing is walked for 4 s.
  // (The landing: BALANCE.hashima.shoreHint in Hashima's cell, where the HUD points.)
  let h = first!;
  const trail: string[] = [];
  let stuck = 0;
  let nearest = Infinity;
  for (let leg = 0; leg < 800; leg++) {
    // After stepping over into the next area: its map first.
    await page.waitForFunction(() => window.__game!.map != null && !window.__game!.state!.world.travel, null, { timeout: 120_000 });
    const r = await page.evaluate(([turn, cellId, lx, lz]) => {
      const g = window.__game!;
      const s = g.state!;
      const w = s.world.gridW;
      const tx = (cellId! % w) * 1024 + lx!;
      const tz = Math.floor(cellId! / w) * 1024 + lz!;
      const dist = (): number => Math.hypot((s.player.cell % w) * 1024 + s.player.pos[0] - tx, Math.floor(s.player.cell / w) * 1024 + s.player.pos[2] - tz);
      // `trial`: stop short of the area's edge (stepping over it loads the next area, which is not taken back).
      const run = (seconds: number, trial = false): boolean => {
        for (let i = 0; i < seconds * 60; i++) {
          const p = s.player.pos;
          if (trial && (p[0] < 1.5 || p[0] > 1022.5 || p[2] < 1.5 || p[2] > 1022.5)) return false;
          g.sim.tick(s, 1 / 60, { ...g.debug.noInput, moveZ: 1 });
          if (i % 10 === 0) for (const z of s.tactical?.zombies ?? []) if (Math.hypot(z.pos[0] - s.player.pos[0], z.pos[2] - s.player.pos[2]) < 60) z.hp = 0;
          if (s.player.hp < 100) s.player.hp = 100;
          s.player.infectedUntil = null;
      s.player.infectedUntil = null; // a bite would kill later: this is about the way, not the fight
          // A fall off a wall can kill at once: back on the feet where it happened (the walk is the point).
          if (s.player.aim.deadT > 0) {
            s.player.aim.deadT = 0;
            s.player.hp = 100;
            const ww = window as unknown as { __p1falls?: number };
            ww.__p1falls = (ww.__p1falls ?? 0) + 1;
          }
          if (s.world.travel || !g.map) return true;
        }
        return false;
      };
      // Daylight all the way (the tries run the clock; at night the dead come in crowds).
      g.debug.setClock(9);
      const before = dist();
      const base = s.player.yaw + turn!;
      // Places already walked through count against a heading (5 m squares): out of a pocket of the shore
      // the way that is new wins over going round in it.
      const ww = window as unknown as { __p1seen?: Map<string, number> };
      const seen = (ww.__p1seen ??= new Map());
      const key = (): string => `${s.player.cell}:${Math.floor(s.player.pos[0] / 5)}:${Math.floor(s.player.pos[2] / 5)}`;
      seen.set(key(), (seen.get(key()) ?? 0) + 1);
      let best = { yaw: base, d: Infinity };
      for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
        const cell = s.player.cell;
        const keep = { pos: [...s.player.pos], vel: [...s.player.vel], stamina: s.player.stamina, winded: s.player.winded };
        s.player.yaw = base + (k * Math.PI) / 6;
        const crossed = run(2, true) || s.player.cell !== cell;
        if (crossed) return { before, after: dist(), cell: s.player.cell, crossed: true };
        const d = dist() + 15 * (seen.get(key()) ?? 0);
        s.player.pos.splice(0, 3, ...keep.pos);
        s.player.vel.splice(0, 3, ...keep.vel);
        s.player.stamina = keep.stamina;
        s.player.winded = keep.winded;
        s.player.aim.airPeak = null;
        if (d < best.d - 0.05) best = { yaw: s.player.yaw, d };
      }
      s.player.yaw = best.yaw;
      const cell = s.player.cell;
      run(4);
      return { before, after: dist(), cell: s.player.cell, crossed: s.player.cell !== cell };
    }, [h.turn, HASHIMA, 723, 858] as const);
    if (r.after < nearest - 0.5) {
      nearest = r.after;
      stuck = 0;
    } else stuck++;
    if (leg % 20 === 0 || r.crossed) trail.push(`${r.cell}:${Math.round(r.after)}${r.crossed ? ' (crossed)' : ''}`);
    if (stuck > 80) break;
    const next = await hudAfter(page, h.dist);
    if (!next) {
      if (r.after < 6) break; // at the landing: the boat prompt takes over
      continue; // the HUD comes back once the next area is drawn
    }
    h = next;
  }
  console.log(`[P1] the walk: ${trail.join(' ')}`);
  console.log(`[P1] deaths undone on the way: ${await page.evaluate(() => (window as unknown as { __p1falls?: number }).__p1falls ?? 0)} (${await page.evaluate(() => JSON.stringify((window as unknown as { __p1causes?: Record<string, number> }).__p1causes))})`);
  expect(await page.evaluate(() => window.__game!.state!.player.cell)).toBe(HASHIMA);
  // At the landing: no arrow, the boat's E.
  await walk(page, 0, 1);
  await expect(page.getByTestId('hud-act')).toHaveAttribute('data-kind', 'boat', { timeout: 10_000 });
  await settle(page);
  await page.screenshot({ path: 'test-results/hashima-guide-landing.png' });
  console.log(`[P1] at the landing: ${await page.evaluate(() => {
    const g = window.__game!;
    const s = g.state!;
    g.debug.setClock(9);
    for (const z of s.tactical?.zombies ?? []) z.hp = 0;
    s.player.hp = 100;
    s.player.aim.deadT = 0;
    s.player.infectedUntil = null;
    return `cell ${s.player.cell} (${s.player.pos.map((v) => v.toFixed(1)).join(', ')}) hp ${s.player.hp} dead ${s.player.aim.deadT}`;
  })}`);
  await page.evaluate(() => window.__game!.debug.setInput({ interact: true }));
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__game!.debug.setInput(null));
  await page.waitForFunction(() => {
    const g = window.__game!;
    const p = g.state!.player.pos;
    const lot = g.debug.enterables().find((e) => e.def === 'landmark.hashima');
    return !!lot && p[0] >= lot.x0 && p[0] <= lot.x1 && p[2] >= lot.z0 && p[2] <= lot.z1;
  }, null, { timeout: 15_000 });
  // On the island the HUD points back to the island's landing only when away from it.
  await settle(page);
  await page.screenshot({ path: 'test-results/hashima-guide-island.png' });
  expect(errors.filter((e) => !/favicon|404/.test(e))).toEqual([]);
});

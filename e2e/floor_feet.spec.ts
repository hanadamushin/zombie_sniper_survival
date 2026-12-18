import { expect, test, type Page } from '@playwright/test';

// P2: survivors stood buried in raised floors (a house "with a few steps up": a plinth, or a lot on a
// slope whose floor is metres over the ground on the low side). A new game (the first start is a
// farming village on a slope): the search point inside a building whose floor is highest over the
// ground under it gets a person in hiding, and a survivor of the colony is put in the same room; the
// player stands in the room and looks at them. Both stand on the floor (debug.feetAt), not on the
// ground under it. Screenshots for the eye: tmp/p2/floor-feet-*.png.

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

async function startNewGame(page: Page, seed = 12): Promise<void> {
  await page.goto(`/?seed=${seed}&scenario=0&res=fixed`);
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null, null, { timeout: 120_000 });
  await expect(page.getByTestId('area-loading')).toBeHidden();
}

async function settle(page: Page, ms = 1500): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForFunction(() => window.__game!.debug.renderInfo().pending === 0, null, { timeout: 120_000 });
  await page.waitForTimeout(ms);
}

interface Staged {
  cell: number;
  def: string;
  enter: number;
  /** The person in hiding: place, the floor there, the ground under it, where feetAt puts them. */
  spot: { id: number; x: number; z: number; floor: number; ground: number; feet: number };
  /** The colony's survivor put in the same room (null: no second clear place in the room). */
  survivor: { x: number; z: number; feet: number } | null;
  player: [number, number];
}

/** Stage the scene; `skip` leaves out the buildings already shown. Null when no building of the area will do. */
async function stage(page: Page, skip: number[] = []): Promise<Staged | null> {
  return page.evaluate((skipped) => {
    const g = window.__game!;
    const s = g.state!;
    const map = g.map!;
    const t = s.tactical!;
    const d = g.debug;
    g.dispatch({ type: 'setSpeed', speed: 0 });
    s.player.hp = 1e9;
    const ground = (x: number, z: number): number => d.supportAt(x, z, -1e9);
    const list = t.lootSpots
      .filter((p) => p.y !== undefined && !p.taken)
      .map((p) => {
        const enter = map.buildings[map.lootSpots[p.id]!.building]!.enter!;
        return { id: p.id, x: p.pos[0], z: p.pos[1], y: p.y!, enter, over: p.y! - ground(p.pos[0], p.pos[1]) };
      })
      .filter((p) => !skipped.includes(p.enter) && p.y - map.placements[p.enter]!.base < 1)
      .sort((a, b) => b.over - a.over);
    for (const p of list) {
      const det = d.enterable(p.enter)!;
      const room = det.rooms.find((r) => Math.abs(r.wy - p.y) < 0.05 && p.x >= r.wx0 && p.x <= r.wx1 && p.z >= r.wz0 && p.z <= r.wz1);
      if (!room) continue;
      // Clear places on the room's floor from which the person is seen from head to foot.
      const clear: { x: number; z: number; dist: number }[] = [];
      for (let x = room.wx0 + 0.5; x <= room.wx1 - 0.5; x += 0.25) {
        for (let z = room.wz0 + 0.5; z <= room.wz1 - 0.5; z += 0.25) {
          const dist = Math.hypot(x - p.x, z - p.z);
          if (dist < 1.2 || Math.abs(d.supportAt(x, z, p.y + 0.1) - p.y) > 0.02) continue;
          if (!d.lineClear([x, p.y + 1.6, z], [p.x, p.y + 0.15, p.z]) || !d.lineClear([x, p.y + 1.6, z], [p.x, p.y + 1.5, p.z])) continue;
          clear.push({ x, z, dist });
        }
      }
      clear.sort((a, b) => b.dist - a.dist);
      const stand = clear[0];
      if (!stand || stand.dist < 2) continue;
      // The survivor: beside the person, not between them and the player.
      const mate = clear.find((c) => c.dist >= 1.2 && c.dist <= 2.2 && Math.hypot(c.x - stand.x, c.z - stand.z) > 1.5
        && d.lineClear([stand.x, p.y + 1.6, stand.z], [c.x, p.y + 0.15, c.z])
        && Math.abs((c.x - stand.x) * (p.z - stand.z) - (c.z - stand.z) * (p.x - stand.x)) / stand.dist > 0.6);
      t.hideouts = [{ spot: p.id, pos: [p.x, p.z], met: false, sure: true }];
      let survivor: { x: number; z: number; feet: number } | null = null;
      if (mate && t.cell === s.world.homeCell) {
        const id = d.addSurvivors(1)[0]!;
        const sv = s.colony.survivors.find((q) => q.id === id)!;
        sv.pos = [mate.x, mate.z];
        sv.task = null;
        survivor = { x: mate.x, z: mate.z, feet: d.feetAt(mate.x, mate.z) };
      }
      d.clearZombies(stand.x, stand.z, 300);
      d.setClock(12);
      const yaw = Math.atan2(-(p.x - stand.x), -(p.z - stand.z));
      d.teleport(stand.x, stand.z, yaw, -Math.atan2(0.8, stand.dist), p.y);
      return {
        cell: t.cell, def: map.placements[p.enter]!.def, enter: p.enter,
        spot: { id: p.id, x: p.x, z: p.z, floor: p.y, ground: ground(p.x, p.z), feet: d.feetAt(p.x, p.z) },
        survivor, player: [stand.x, stand.z] as [number, number],
      };
    }
    return null;
  }, skip);
}

test('P2: people inside a house with a raised floor stand on the floor', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  const seen: number[] = [];
  for (let k = 0; k < 3; k++) {
    const st = await stage(page, seen);
    if (!st) break;
    seen.push(st.enter);
    console.log(`floor-feet-${k}: cell ${st.cell} ${st.def} (placement ${st.enter}) search point ${st.spot.id} at (${st.spot.x.toFixed(1)}, ${st.spot.z.toFixed(1)}): floor ${st.spot.floor.toFixed(2)}, ground ${st.spot.ground.toFixed(2)} (${(st.spot.floor - st.spot.ground).toFixed(2)} m under the floor), feet ${st.spot.feet.toFixed(2)}; survivor ${st.survivor ? `at (${st.survivor.x.toFixed(1)}, ${st.survivor.z.toFixed(1)}) feet ${st.survivor.feet.toFixed(2)}` : 'none'}; player at (${st.player[0].toFixed(1)}, ${st.player[1].toFixed(1)})`);
    // The floor is over the ground (they were drawn at the ground: buried by that much) ...
    expect(st.spot.floor - st.spot.ground).toBeGreaterThan(0.1);
    // ... and the feet are on the floor.
    expect(Math.abs(st.spot.feet - st.spot.floor)).toBeLessThan(0.02);
    if (st.survivor) expect(Math.abs(st.survivor.feet - st.spot.floor)).toBeLessThan(0.02);
    await settle(page);
    await page.screenshot({ path: `tmp/p2/floor-feet-${k}.png` });
  }
  // The first start has houses on its slope: at least one was shown.
  expect(seen.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

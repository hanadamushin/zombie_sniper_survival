// B4: the bosses of Chubu (越後の大錦鯉・富山湾の大蛍烏賊・加賀の金箔巨人・甲斐の騎馬武者・信濃の御柱巨人・
// 長良川の大鵜・浜名湖の大鰻・名古屋の金鯱). The same checks as B3's (tests/bosses-kanto.test.ts): each in
// its capital on the real map lies outside the reach of shrines and temples, wakes, fights with its
// own attacks, changes phase at half health and falls; its weak point can be hit from the front with
// its multiplier; the hit points at pose 1 are where the shape's bones carry them. And what is new in
// B4: the squid is stronger at night, the gold-leaf giant dazzles whoever looks at it (the view only),
// Nagano's territory keeps clear of Zenkoji.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BossBody } from '../src/core/types.ts';
import { BOSS, BOSS_BY_PREF, BOSSES } from '../src/data/bosses/index.ts';
import { POI } from '../src/gen/real/format.ts';
import { SHAPES } from '../src/render/tactical/bosses/index.ts';
import { RigBuilder } from '../src/render/tactical/bosses/rig.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { bodyDefOf, bossAwake, damageBoss, factorsOf, hitBosses, partWorld } from '../src/sim/tactical/boss.ts';
import { glareAt } from '../src/render/tactical/bosses/glare.ts';
import { heightAt, sightBlocked, supportAt, type Vec3 } from '../src/sim/tactical/collision.ts';
import { emptyInputFrame } from '../src/core/types.ts';
import type { GameEvent } from '../src/core/events.ts';
import { DT, fight, grid, type Fight } from './bossFight.ts';

const B4 = ['koi', 'hotaru', 'kinpaku', 'kiba', 'onbashira', 'ukai', 'unagi', 'shachi'] as const;

const ctxOf = (f: Fight) => ({ dt: 0, input: emptyInputFrame(), emit: (e: GameEvent) => f.sim.events.emit(e), prevEvents: [], grid, warn: () => {} });

/**
 * A point on open ground (not on a roof, not indoors) `d` m from the den with a clear view of it —
 * where a player would stand to fight (towards the player's arrival if that way is open).
 */
function ground(f: Fight, d: number): [number, number] {
  const map = mapOf(f.state)!;
  const [ax, az] = f.at(d);
  const a0 = Math.atan2(az - f.den[1], ax - f.den[0]);
  const den: Vec3 = [f.den[0], heightAt(map, f.den[0], f.den[1]) + 3, f.den[1]];
  for (let k = 0; k < 72; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 36);
    for (const dd of [d, d - 4, d + 4]) {
      const x = f.den[0] + Math.cos(a) * dd;
      const z = f.den[1] + Math.sin(a) * dd;
      if (x < 8 || z < 8 || x > map.size - 8 || z > map.size - 8) continue;
      const ti = Math.floor(z / map.tile) * map.tiles + Math.floor(x / map.tile);
      if (!map.walk[ti] || supportAt(map, x, z, Infinity) - heightAt(map, x, z) > 0.5) continue;
      // B4: clear from a little round the point too (the player is pushed off a car beside them, and a
      // boss sees them 1.2 m above their feet).
      const h = heightAt(map, x, z);
      const clear = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([ox, oz]) => !sightBlocked(map, [x + ox!, h + 1.2, z + oz!], den) && !sightBlocked(map, [x + ox!, h + 1.6, z + oz!], den));
      if (clear) return [x, z];
    }
  }
  return [ax, az];
}

/** Turn a body to face (x, z) and set its pose. */
function face(b: BossBody, x: number, z: number, pose: number): void {
  b.yaw = Math.atan2(-(x - b.pos[0]), -(z - b.pos[2]));
  b.pose = pose;
}

describe('B4: the bosses of Chubu', () => {
  it('are the bosses of prefectures 15..23 (Fukui\'s dinosaur came with B1), near the stand-in boss of the balance bot', () => {
    expect([15, 16, 17, 19, 20, 21, 22, 23].map((p) => BOSS_BY_PREF[p])).toEqual([...B4]);
    expect(BOSS_BY_PREF[18]).toBe('dino');
    // Weak points and health near the stand-in boss the balance bot fights where there is none (docs/balance_log.md §18).
    for (const id of B4) {
      const def = BOSSES[id]!;
      const hp = def.bodies.reduce((s, b) => s + b.hp, 0);
      expect(hp, id).toBeGreaterThanOrEqual(3000);
      expect(hp, id).toBeLessThanOrEqual(3700);
      for (const bd of def.bodies) {
        const weak = bd.parts.filter((p) => p.weak);
        for (const w of weak) {
          expect(w.mul, `${id} ${w.id}`).toBeGreaterThanOrEqual(4);
          expect(w.mul, `${id} ${w.id}`).toBeLessThanOrEqual(6);
        }
        // Room to shoot from afar: a long windup, nothing that reaches 200 m.
        for (const a of bd.attacks) {
          expect(a.windup, `${id} ${a.id}`).toBeGreaterThanOrEqual(a.kind === 'melee' ? 0.6 : 0.8);
          if (a.kind === 'shot' || a.kind === 'grab' || a.kind === 'charge') expect(a.range[1], `${id} ${a.id}`).toBeLessThan(200);
        }
      }
    }
  });

  for (const id of B4) {
    it(`${id}: its den is open ground with no shrine or temple near; it wakes, changes phase and falls`, () => {
      const def = BOSSES[id]!;
      const f = fight(id);
      const map = mapOf(f.state)!;
      const p = f.state.player.pos;
      expect(Math.hypot(p[0] - f.den[0], p[2] - f.den[1])).toBeGreaterThan(f.R);
      // Not on water, not indoors (the inside of a big building is walkable), not by a shrine or a
      // temple (nobody fights at the main hall).
      const n = map.tiles;
      expect(map.walk[Math.floor(f.den[1] / map.tile) * n + Math.floor(f.den[0] / map.tile)]).toBe(1);
      expect(map.buildings.some((b) => f.den[0] > b.x0 - 8 && f.den[0] < b.x1 + 8 && f.den[1] > b.z0 - 8 && f.den[1] < b.z1 + 8), `${id}: den by a building`).toBe(false);
      let roofed = 0;
      for (let dz = -14; dz <= 14; dz += 2) for (let dx = -14; dx <= 14; dx += 2) if (supportAt(map, f.den[0] + dx, f.den[1] + dz, Infinity) - heightAt(map, f.den[0] + dx, f.den[1] + dz) > 1.5) roofed++;
      expect(roofed, `${id}: solids over the den`).toBeLessThanOrEqual(15);
      // Not in a wood on a hillside (Yamagata's first den was: the pieces hid among the trees, 11 m
      // above the town).
      const h0 = heightAt(map, f.den[0], f.den[1]);
      let relief = 0;
      for (let a = 0; a < 16; a++) for (const r of [10, 25]) relief = Math.max(relief, Math.abs(heightAt(map, f.den[0] + Math.cos(a) * r, f.den[1] + Math.sin(a) * r) - h0));
      expect(relief, `${id}: the ground round the den`).toBeLessThan(6);
      let trees = 0;
      for (let i = 0; i < map.trees.n; i++) if (Math.hypot(map.trees.x[i]! - f.den[0], map.trees.z[i]! - f.den[1]) < 30) trees++;
      expect(trees, `${id}: trees by the den`).toBeLessThanOrEqual(5);
      for (const poi of map.pois ?? []) {
        if (poi.kind === POI.shrine || poi.kind === POI.temple) expect(Math.hypot(poi.x - f.den[0], poi.z - f.den[1]), `${id}: ${poi.name}`).toBeGreaterThan(80);
      }
      // The territory is mostly inside the area (the den keeps half its radius from the edges; Aomori's
      // lies in a corner of the area, on the shore).
      let inside = 0;
      for (let k = 0; k < 36; k++) {
        const x = f.den[0] + Math.cos((k / 36) * Math.PI * 2) * def.radius * 0.7;
        const z = f.den[1] + Math.sin((k / 36) * Math.PI * 2) * def.radius * 0.7;
        if (x >= 0 && z >= 0 && x <= map.size && z <= map.size) inside++;
      }
      expect(inside, id).toBeGreaterThanOrEqual(20);

      const [ix, iz] = f.at(40);
      f.stand(ix, iz, 0.5);
      expect(bossAwake(f.state.tactical)).toBe(true);
      expect(f.events.filter((e) => e.type === 'bossWoke')).toEqual([{ type: 'bossWoke', boss: id }]);
      expect(f.bodies().every((b) => b.minions.length > 0 || def.minions.onWake === 0 || b.body > 0)).toBe(true);
      f.hurt(0.55);
      expect(f.bodies().every((b) => b.phase === 1)).toBe(true);
      // Phase 2: it keeps fighting (no NaN, still in its territory).
      f.stand(ix, iz, 30);
      for (const b of f.bodies()) {
        expect(Number.isFinite(b.pos[0]) && Number.isFinite(b.pos[2])).toBe(true);
        expect(Math.hypot(b.pos[0] - f.den[0], b.pos[2] - f.den[1])).toBeLessThanOrEqual(def.radius);
      }
      f.hurt(1.01);
      expect(f.state.bosses!.beaten[String(def.pref)]).toBe(f.state.time.day);
    });
  }

  it('each fights with its own attacks: close in, at middle range and from afar', () => {
    // What each body does with the player standing 6 m, 40 m and 120 m off (inside the territory).
    const want: Record<string, Record<number, string[]>> = {
      koi: { 6: ['slap'], 40: ['leap'], 120: ['leap'] },
      hotaru: { 6: ['lash'], 40: ['ink', 'jet'], 120: ['ink'] },
      kinpaku: { 6: ['club'], 40: ['glare', 'leaf'], 120: ['glare', 'leaf'] },
      kiba: { 6: ['yari', 'rear'], 40: ['gallop'], 120: ['gallop'] },
      onbashira: { 6: ['swing', 'drop'], 40: ['ram'], 120: ['ram'] },
      ukai: { 6: ['peck'], 40: ['embers', 'skim'], 120: ['embers', 'skim'] },
      unagi: { 6: ['bite'], 40: ['slither'], 120: ['slither'] },
      shachi: { 6: ['handstand', 'spout'], 40: ['spout', 'slide'], 120: ['spout', 'slide'] },
    };
    for (const id of B4) {
      for (const d of [6, 40, 120]) {
        const f = fight(id);
        const [x, z] = ground(f, d);
        f.stand(x, z, 0.5);
        const seen = new Set<string>();
        f.stand(x, z, 25, () => {
          for (const b of f.bodies()) if (b.attack >= 0) seen.add(bodyDefOf(b).attacks[b.attack]!.id);
        });
        for (const a of want[id]![d]!) expect(seen.has(a), `${id} at ${d} m: ${a} (seen ${[...seen].join(' ')})`).toBe(true);
      }
    }
  });

  it('its weak point can be hit from the front (an exposed one only with the pose up), with its multiplier, and staggers it', () => {
    for (const id of B4) {
      const f = fight(id);
      const [ix, iz] = f.at(40);
      f.stand(ix, iz, 0.5);
      const area = areaOf(f.state)!;
      for (const b of f.bodies()) {
        const bd = bodyDefOf(b);
        for (const w of bd.parts.filter((p) => p.weak)) {
          // B3: a part of one phase only (the peanut giant's kernel) is tried in that phase.
          b.phase = w.inPhase ?? 0;
          for (const pose of w.exposed ? [0, 1] : [0]) {
            // From 60 m in front, 1.6 m above the ground, at the weak point.
            const ex = b.pos[0] + 60 * Math.cos(0.3);
            const ez = b.pos[2] + 60 * Math.sin(0.3);
            face(b, ex, ez, pose);
            b.state = 'move';
            b.flinch = 0;
            const at = partWorld(b, w.id)!;
            const eye: Vec3 = [ex, heightAt(area.map, ex, ez) + 1.6, ez];
            const dx = at[0] - eye[0];
            const dy = at[1] - eye[1];
            const dz = at[2] - eye[2];
            const len = Math.hypot(dx, dy, dz);
            const dir: Vec3 = [dx / len, dy / len, dz / len];
            const hit = hitBosses(f.state.tactical!, eye, dir, len + 5);
            if (w.exposed && pose === 0) {
              expect(hit?.part.id, `${id}: ${w.id} is closed at pose 0`).not.toBe(w.id);
              continue;
            }
            expect(hit?.part.id, `${id}: ${w.id} from the front`).toBe(w.id);
            const hp = b.hp;
            b.weakT = BOSS.weakEvery;
            damageBoss(f.state, area, ctxOf(f), hit!, 1, at, dir);
            expect(hp - b.hp, `${id}: ${w.id}`).toBe(Math.round(BOSS.hitBase * w.mul));
            expect(b.flinch).toBeGreaterThan(0);
            b.hp = b.maxHp;
          }
        }
        b.phase = 0;
      }
    }
  });

  it('the hit points at pose 1 are where the shape carries them (data and bones turn together)', () => {
    const lit = new THREE.MeshBasicMaterial();
    const glow = new THREE.MeshBasicMaterial();
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (const id of B4) {
      for (const bd of BOSSES[id]!.bodies) {
        const shape = SHAPES[bd.shape]!;
        const r = new RigBuilder();
        shape.build(r);
        const rig = r.build(lit, glow);
        const body = { pose: 1, gait: 0, speed: 0, state: 'move', t: 0, attack: -1, flinch: 0, body: 0 } as unknown as BossBody;
        shape.pose(rig, { body, time: 0, anim: '', phase: 'idle', k: 0 });
        rig.mesh.updateMatrixWorld(true);
        const sk = rig.mesh.skeleton;
        for (const part of bd.parts) {
          for (const [p0, p1] of [[part.a, part.a1], [part.b, part.b1]] as const) {
            if (!p0 || !p1) continue;
            // Some bone carries the rest point to the pose-1 point.
            let best = Infinity;
            for (let i = 0; i < sk.bones.length; i++) {
              m.multiplyMatrices(sk.bones[i]!.matrixWorld, sk.boneInverses[i]!);
              v.set(p0[0], p0[1], p0[2]).applyMatrix4(m);
              best = Math.min(best, v.distanceTo(new THREE.Vector3(p1[0], p1[1], p1[2])));
            }
            expect(best, `${id} ${bd.shape} ${part.id}`).toBeLessThan(0.3);
          }
        }
      }
    }
  });

  it('hotaru: at night it is faster and fiercer (its cooldowns shorter); the others are the same by day and night', () => {
    const cooldownAt = (minute: number): { ratio: number; id: string } | null => {
      const f = fight('hotaru');
      const [x, z] = ground(f, 40);
      f.state.time.minute = minute;
      f.stand(x, z, 0.5);
      const b = f.bodies()[0]!;
      const bd = bodyDefOf(b);
      let found: { ratio: number; id: string } | null = null;
      let last = -1;
      f.stand(x, z, 25, () => {
        if (found) return;
        if (b.attack >= 0) last = b.attack;
        else if (last >= 0 && b.state === 'move') {
          const a = bd.attacks[last]!;
          // The cooldown set when the blow ended (less what this step took off).
          found = { ratio: (b.cds[last]! + DT) / a.cooldown, id: a.id };
        }
      });
      return found;
    };
    const day = cooldownAt(12 * 60)!;
    const night = cooldownAt(1 * 60)!;
    expect(day.ratio).toBeCloseTo(1, 2);
    expect(night.ratio).toBeCloseTo(BOSSES.hotaru!.night!.cooldown, 2);
    expect(factorsOf(fight('hotaru').bodies()[0]!, true).speed).toBeGreaterThan(1);
    for (const id of Object.keys(BOSSES)) if (id !== 'hotaru') expect(BOSSES[id]!.night, id).toBeUndefined();
  });

  it('kinpaku: its glare hurts nobody but whites out the view of whoever looks at it from in front, with a clear line', () => {
    const f = fight('kinpaku');
    const [x, z] = ground(f, 60);
    f.stand(x, z, 0.5);
    const b = f.bodies()[0]!;
    const bd = bodyDefOf(b);
    const i = bd.attacks.findIndex((a) => a.id === 'glare');
    expect(bd.attacks[i]!.damage).toBe(0);
    expect(SHAPES.kinpaku!.glare).toBe(bd.attacks[i]!.anim);
    const map = mapOf(f.state)!;
    const eye: Vec3 = [x, heightAt(map, x, z) + 1.6, z];
    const glares = { kinpaku: SHAPES.kinpaku!.glare };
    face(b, x, z, 1);
    b.attack = i;
    b.state = 'windup';
    b.t = 0.5;
    expect(glareAt(f.state, eye, glares), 'not yet: the doors are opening').toBe(0);
    b.state = 'active';
    b.t = 0.3;
    expect(glareAt(f.state, eye, glares), 'in front').toBeGreaterThan(0.6);
    // Turned away, or too far: nothing.
    face(b, 2 * b.pos[0] - x, 2 * b.pos[2] - z, 1);
    expect(glareAt(f.state, eye, glares), 'behind it').toBe(0);
    face(b, x, z, 1);
    const far: Vec3 = [b.pos[0] + (x - b.pos[0]) * 4, eye[1], b.pos[2] + (z - b.pos[2]) * 4];
    expect(glareAt(f.state, far, glares), 'beyond its reach').toBe(0);
    // The heart is bare only while the doors are open.
    const heart = bd.parts.find((p) => p.id === 'heart')!;
    expect(heart.weak && heart.exposed).toBe(true);
    // A whole glare in the sim: the player standing in front is not hurt by it.
    const p = f.state.player;
    b.state = 'move';
    b.attack = -1;
    b.cds.fill(99);
    b.cds[i] = 0;
    f.events.length = 0;
    f.stand(x, z, 6);
    const hurtBy = f.events.filter((e) => e.type === 'playerHurt').length;
    expect(f.events.some((e) => e.type === 'bossAttack' && e.attack === 'glare')).toBe(true);
    expect(hurtBy).toBe(0);
    expect(p.hp).toBeGreaterThan(0);
  });

  it('onbashira: the territory keeps clear of Zenkoji', () => {
    const f = fight('onbashira');
    const map = mapOf(f.state)!;
    const zenkoji = (map.pois ?? []).find((p) => p.name === '善光寺');
    expect(zenkoji).toBeDefined();
    expect(Math.hypot(zenkoji!.x - f.den[0], zenkoji!.z - f.den[1])).toBeGreaterThan(BOSSES.onbashira!.radius + 50);
  });

  it('shachi: kept light for Nagoya (the busiest area of all)', () => {
    const r = new RigBuilder();
    SHAPES.shachi!.build(r);
    const rig = r.build(new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
    const geo = rig.mesh.geometry;
    expect(geo.getAttribute('position').count / 3).toBeLessThanOrEqual(2000);
  });
});

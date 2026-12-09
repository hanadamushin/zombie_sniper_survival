// `npm run balance` — play the scenario matrix headlessly and write the results.
//
//   node tests/balance/run.ts [suite ...] [--days 150] [--seeds 1,2,3,5,7,12] [--out tmp/balance]
//
// Suites (default: all of them):
//   bots       5 bots x seeds x 3 difficulties                         (the targets of prompt 09 B)
//   ammo       careful / average / sloppy shots with the solid policy  (do the rounds last?)
//   branches   the solid bot with each exclusive branch the other way   (days to the declaration)
//   land       the solid bot from a quiet, a busy and a suburban start  (income and damage)
//   party      the solid bot taking 1-4 companions along (C1; 0 is the solid bot of `bots`)
//   sweep      the solid and expand bots without sweep parties (E1; with them: their games in `bots`)
//   outposts   the grow bot that stops looking after its outposts on day 60 (G1: do they shrink?)
//   players    the solid and expand bots in a multiplayer room of 2-4 (MP4; 1 is their games in `bots`),
//              and the solid bot hiring whoever it can pay for in rooms of 1-4 (how fast people are hired)
//   jeep       the solid, expand and grow bots on foot (V1; by jeep: their games in `bots`), and the
//              solid bot with 4 companions on foot (the seats: by jeep it is its game in `party`)
// BALANCE_MP='active=1,1,1.2,1.4,1.6;raid=...;ears=...;hire=1,1,1.3,1.6,1.8' plays `players` with other
// knobs (BALANCE.multiplayer.byPlayers; `hire` is the hiring cost by player count) for trying
// a proposal; the tables say which were used.
// BALANCE_BOTS=grow,expand narrows the bots of `bots` (for trying a change; the tables want all five).
// Per game a CSV with one row per day goes to <out>/<suite>/<name>.csv; the summary of every game
// to <out>/summary.json and, as tables, to <out>/summary.md. Games run in parallel worker processes.
// Exit code 1 when an invariant was broken or a saved-and-loaded game came out differently.

import { fork } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deserialize, serialize } from '../../src/core/save.ts';
import { BALANCE } from '../../src/data/balance.ts';
import { RESEARCH } from '../../src/data/techs.ts';
import { cellDistance, cellsWithin } from '../../src/sim/world/grid.ts';
import { attach, BRANCH_A, play, SKILLS, type BranchId, type Game, type Milestones, type Policy, type Skill } from './bot.ts';
import { checkInvariants, newGame, POLICIES, startCandidates } from './harness.ts';

export interface Job {
  suite: string;
  name: string;
  bot: string;
  seed: number;
  difficulty: 0 | 1 | 2;
  days: number;
  start?: number;
  /** 'suburb': the nearest suburban cell to start candidate 0. */
  land?: 'suburb';
  skill?: keyof typeof SKILLS;
  flip?: BranchId;
  /** C1: companions taken along (Policy.companions). */
  companions?: number;
  /** E1: play without sweep parties (Policy.sweep removed). */
  noSweep?: boolean;
  /** G1: the grow bot leaves its outposts alone from this day on (no more people, no visits). */
  neglectFrom?: number;
  /** MP4: players in the room (2-4), and the knobs by player count when not the data's. */
  players?: number;
  knobs?: Partial<Record<Knob, number[]>>;
  /** MP4: hires whoever it meets as soon as the ears allow (no plan for the number of people). */
  hireAll?: boolean;
  /** V1: plays on foot (Policy.jeep removed). */
  onFoot?: boolean;
  /** Save, load and continue on this day, and compare with the game played in one go. */
  reloadDay?: number;
}

export interface Result {
  job: Job;
  m: Milestones;
  end: Record<string, number | string>;
  /** Totals over the game. */
  rifleEars: number;
  income: number;
  kills: number;
  shots: number;
  peakPop: number;
  /** Ear income of days 1-10, 11-20, 21-30 (the rifle's share in brackets is rifleEars). */
  income10: number[];
  startZ: number;
  startLand: string;
  invariants: string[];
  reloadSame: boolean | null;
  ms: number;
  saveBytes: number;
  saveMs: number;
  /** G1: the outposts on some days (`residents60`, `facilities150`, ...; missing when the game ended before). */
  at?: Record<string, number>;
  /** MP4: people on days 10 / 20 / 30 / 60 (`pop10`...) and the first day with 10 / 20 / 30 of them (`to10`...). */
  hires?: Record<string, number | null>;
}

// B1: BALANCE_N=5 plays with that many conquered prefectures for the founding (RESEARCH.victory.prefectures).
const N_ENV = Number(process.env.BALANCE_N ?? '');
if (N_ENV > 0) (RESEARCH.victory as { prefectures: number }).prefectures = N_ENV;

type Knob = keyof typeof BALANCE.multiplayer.byPlayers;
const KNOBS = BALANCE.multiplayer.byPlayers as unknown as Record<Knob, number[]>;

/** MP4: play with other knobs by player count (BALANCE_MP), the data's back afterwards. */
function withKnobs<T>(job: Job, fn: () => T): T {
  const knobs = job.knobs;
  if (!knobs) return fn();
  const saved = Object.fromEntries(Object.entries(KNOBS).map(([k, v]) => [k, [...v]])) as Record<Knob, number[]>;
  try {
    for (const [k, v] of Object.entries(knobs) as [Knob | 'hire', number[]][]) {
      KNOBS[k as Knob].splice(0, v.length, ...v);
    }
    return fn();
  } finally {
    for (const k of Object.keys(saved) as Knob[]) KNOBS[k].splice(0, saved[k].length, ...saved[k]);
  }
}

function knobsFromEnv(): Job['knobs'] {
  const raw = process.env.BALANCE_MP;
  if (!raw) return undefined;
  const out: Partial<Record<Knob, number[]>> = {};
  for (const part of raw.split(';')) {
    const [k, v] = part.split('=');
    if (k && v && k in KNOBS) out[k as Knob] = v.split(',').map(Number);
  }
  return out;
}

function policyOf(job: Job): Policy {
  let p: Policy = POLICIES[job.bot]!;
  if (job.skill) p = { ...p, skill: SKILLS[job.skill] as Skill };
  if (job.flip) p = { ...p, branch: { ...BRANCH_A, [job.flip]: 'b' } };
  if (job.companions !== undefined) p = { ...p, companions: job.companions };
  if (job.noSweep) p = { ...p, sweep: undefined };
  if (job.neglectFrom !== undefined && p.grow) p = { ...p, grow: { ...p.grow, until: job.neglectFrom } };
  if (job.players) p = { ...p, players: job.players };
  if (job.hireAll) p = { ...p, pop: () => 999 };
  if (job.onFoot) p = { ...p, jeep: undefined };
  return p;
}

function begin(job: Job): Game {
  const policy = policyOf(job);
  if (job.land === 'suburb') {
    const { state, grid, candidates } = startCandidates(job.seed, job.difficulty);
    const from = candidates[0]!.cell;
    // The suburban cell nearest to the quiet candidate (ties: the lower id), whatever its danger.
    const cell = cellsWithin(grid, from, 8).filter((c) => grid.cells[c]!.land === 'suburb' && (state.world.cells.Z[c] ?? 0) > 0).sort((a, b) => cellDistance(grid, from, a) - cellDistance(grid, from, b) || a - b)[0];
    return newGame(policy, { seed: job.seed, difficulty: job.difficulty, cell: cell ?? from });
  }
  return newGame(policy, { seed: job.seed, difficulty: job.difficulty, start: job.start ?? 0 });
}

export function runJob(job: Job, outDir: string | null): Result {
  return withKnobs(job, () => playJob(job, outDir));
}

function playJob(job: Job, outDir: string | null): Result {
  const t0 = performance.now();
  const invariants: string[] = [];
  let g = begin(job);
  const startZ = Math.round(g.state.world.cells.Z[g.state.world.homeCell!] ?? 0);
  const startLand = g.grid.cells[g.state.world.homeCell!]!.land;
  const onDay = (game: Game): void => {
    const bad = checkInvariants(game.state, game.rows.length % 10 === 0);
    if (bad.length > 0 && invariants.length < 5) invariants.push(`day ${game.rows.length}: ${bad[0]}`);
  };
  let reloadSame: boolean | null = null;
  if (job.reloadDay !== undefined) {
    // The same game twice: once in one go, once through a save on `reloadDay`.
    const straight = begin(job);
    play(straight, job.days * 1440);
    play(g, job.reloadDay * 1440, onDay);
    const loaded = attach(deserialize(serialize(g.state)), g.grid, g.policy);
    loaded.rows = g.rows;
    loaded.m = g.m;
    loaded.today = g.today;
    g = loaded;
    play(g, (job.days - job.reloadDay) * 1440, onDay);
    reloadSame = serialize(g.state) === serialize(straight.state);
  } else play(g, job.days * 1440, onDay);
  const s0 = performance.now();
  const json = serialize(g.state);
  const saveMs = performance.now() - s0;
  const sum = (key: string, from = 0, to = Infinity): number => g.rows.reduce((s, r) => s + (Number(r.day) > from && Number(r.day) <= to ? Number(r[key]) : 0), 0);
  if (outDir) {
    const file = join(outDir, job.suite, `${job.name}.csv`);
    mkdirSync(dirname(file), { recursive: true });
    const cols = Object.keys(g.rows[0] ?? { day: 0 });
    writeFileSync(file, [cols.join(','), ...g.rows.map((r) => cols.map((c) => r[c]).join(','))].join('\n') + '\n');
  }
  return {
    job, m: g.m, end: g.rows[g.rows.length - 1] ?? {},
    rifleEars: sum('rifleEars'), income: sum('income'), kills: sum('kills'), shots: sum('shots'),
    peakPop: Math.max(0, ...g.rows.map((r) => Number(r.pop))),
    income10: [sum('income', 0, 10), sum('income', 10, 20), sum('income', 20, 30), sum('income', 30, 40)],
    startZ, startLand, invariants, reloadSame, ms: Math.round(performance.now() - t0), saveBytes: json.length, saveMs: Math.round(saveMs * 10) / 10,
    at: outpostsAt(g.rows),
    hires: hiresOf(g.rows),
  };
}

/** MP4: how fast the colony grows (people on some days, first day with 10 / 20 / 30). */
function hiresOf(rows: Record<string, number | string>[]): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const day of [10, 20, 30, 60]) {
    const r = rows.find((x) => Number(x.day) === day);
    out[`pop${day}`] = r ? Number(r.pop) : null;
  }
  for (const n of [10, 20, 30]) out[`to${n}`] = Number(rows.find((x) => Number(x.pop) >= n)?.day ?? NaN) || null;
  out.wages30 = rows.reduce((s, r) => s + (Number(r.day) <= 30 ? Number(r.wages) : 0), 0);
  return out;
}

/** G1: residents, room, facilities and tiers of all the outposts on days 30 / 60 / 100 / 150 / 240. */
function outpostsAt(rows: Record<string, number | string>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const day of [30, 60, 100, 150, 240]) {
    const r = rows.find((x) => Number(x.day) === day);
    if (!r) continue;
    for (const key of ['residents', 'outpostCap', 'facilities', 'outpostTiers', 'outposts', 'homePop', 'ears']) out[`${key}${day}`] = Number(r[key]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

const DIFF = ['低', '標準', '高'];

/** MP4: the hire cost multiplier a game was played with (1 alone; BALANCE_MP's `hire` when tried). */
const hireMulOf = (r: Result): number => (r.job.players ? (r.job.knobs?.hire ?? BALANCE.multiplayer.byPlayers.hire)[r.job.players]! : 1);

function jobsFor(suites: string[], seeds: number[], days: number): Job[] {
  const jobs: Job[] = [];
  const want = (s: string): boolean => suites.length === 0 || suites.includes(s);
  if (want('bots')) {
    const only = process.env.BALANCE_BOTS?.split(',');
    for (const bot of ['solid', 'expand', 'grow', 'idle', 'sniper'].filter((b) => !only || only.includes(b))) {
      for (const seed of seeds) {
        for (const difficulty of [0, 1, 2] as const) {
          jobs.push({ suite: 'bots', name: `${bot}_s${seed}_d${difficulty}`, bot, seed, difficulty, days, reloadDay: bot === 'solid' && difficulty === 1 && seed === seeds[0] ? 40 : undefined });
        }
      }
    }
  }
  if (want('ammo')) {
    for (const skill of ['careful', 'average', 'sloppy'] as const) for (const seed of seeds) jobs.push({ suite: 'ammo', name: `${skill}_s${seed}`, bot: 'solid', skill, seed, difficulty: 1, days: Math.min(days, 30) });
  }
  if (want('branches')) {
    for (const flip of [undefined, 'F4', 'F7', 'W5', 'W6', 'A4', 'A6', 'C4', 'C6'] as const) {
      for (const seed of seeds.slice(0, 3)) jobs.push({ suite: 'branches', name: `${flip ?? 'base'}_s${seed}`, bot: 'solid', flip, seed, difficulty: 1, days: Math.max(days, 180) });
    }
  }
  if (want('land')) {
    for (const seed of seeds) {
      jobs.push({ suite: 'land', name: `quiet_s${seed}`, bot: 'solid', seed, difficulty: 1, days: Math.min(days, 40), start: 0 });
      jobs.push({ suite: 'land', name: `busy_s${seed}`, bot: 'solid', seed, difficulty: 1, days: Math.min(days, 40), start: 2 });
      jobs.push({ suite: 'land', name: `suburb_s${seed}`, bot: 'solid', seed, difficulty: 1, days: Math.min(days, 40), land: 'suburb' });
    }
  }
  if (want('party')) {
    for (const companions of [1, 2, 3, 4]) {
      for (const seed of seeds) {
        jobs.push({ suite: 'party', name: `c${companions}_s${seed}`, bot: 'solid', companions, seed, difficulty: 1, days, reloadDay: companions === 4 && seed === seeds[0] ? 40 : undefined });
      }
    }
  }
  if (want('jeep')) {
    for (const bot of ['solid', 'expand', 'grow']) for (const seed of seeds) jobs.push({ suite: 'jeep', name: `${bot}_foot_s${seed}`, bot, seed, difficulty: 1, days, onFoot: true });
    for (const seed of seeds) jobs.push({ suite: 'jeep', name: `c4_foot_s${seed}`, bot: 'solid', companions: 4, seed, difficulty: 1, days, onFoot: true });
  }
  if (want('sweep')) {
    for (const bot of ['solid', 'expand']) for (const seed of seeds) jobs.push({ suite: 'sweep', name: `${bot}_nosweep_s${seed}`, bot, seed, difficulty: 1, days, noSweep: true });
  }
  if (want('players')) {
    const knobs = knobsFromEnv();
    for (const bot of ['solid', 'expand']) {
      for (const players of [2, 3, 4]) {
        for (const seed of seeds) {
          jobs.push({ suite: 'players', name: `${bot}_p${players}_s${seed}`, bot, seed, difficulty: 1, days, players, knobs, reloadDay: bot === 'solid' && players === 4 && seed === seeds[0] ? 40 : undefined });
        }
      }
    }
    for (const players of [1, 2, 3, 4]) {
      for (const seed of seeds) jobs.push({ suite: 'players', name: `hireall_p${players}_s${seed}`, bot: 'solid', seed, difficulty: 1, days: Math.min(days, 60), players: players > 1 ? players : undefined, knobs: players > 1 ? knobs : undefined, hireAll: true });
    }
  }
  if (want('outposts')) {
    // Through the winter (game days 184-274): the fields and the hunting give least.
    for (const seed of seeds) jobs.push({ suite: 'outposts', name: `grow_neglect60_s${seed}`, bot: 'grow', seed, difficulty: 1, days: Math.max(days, 240), neglectFrom: 60 });
  }
  return jobs;
}

const median = (xs: number[]): number | null => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)]! : null;
};
const fmt = (x: number | null): string => (x === null ? '—' : String(Math.round(x * 10) / 10));
const nn = (xs: (number | null)[]): number[] => xs.filter((x): x is number => x !== null);

function summarise(results: Result[], days: number): string {
  const out: string[] = [];
  const by = <K extends string>(rs: Result[], key: (r: Result) => K): Map<K, Result[]> => {
    const m = new Map<K, Result[]>();
    for (const r of rs) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
    return m;
  };
  const bots = results.filter((r) => r.job.suite === 'bots');
  if (bots.length) {
    out.push(`### ボット × 難易度（${days} 日、シードごとの中央値。「到達」は到達した回数 / 回数）`, '',
      '| ボット | 難易度 | 最初の雇用 | 司令部が初めて叩かれた日 | 最初の被害（壁・人） | 定住期 | 再建期 | 復興期 | 建国 | 建国到達 | 崩壊 | 崩壊日 | 最大人口 | 死者 | 離反 | 壁の損失 | 弾切れの日数 | プレイヤー死亡 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const [key, rs] of by(bots, (r) => `${r.job.bot}|${r.job.difficulty}`)) {
      const [bot, d] = key.split('|');
      const med = (f: (r: Result) => number | null): string => fmt(median(nn(rs.map(f))));
      out.push(`| ${bot} | ${DIFF[Number(d)]} | ${med((r) => r.m.firstHire)} | ${med((r) => r.m.firstHqHit)} | ${med((r) => r.m.firstLoss)} | ${med((r) => r.m.era[1]!)} | ${med((r) => r.m.era[2]!)} | ${med((r) => r.m.era[3]!)} | ${med((r) => r.m.victory)} | ${rs.filter((r) => r.m.victory !== null).length}/${rs.length} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} | ${med((r) => r.m.defeat)} | ${med((r) => r.peakPop)} | ${med((r) => r.m.dead)} | ${med((r) => r.m.deserted)} | ${med((r) => r.m.wallsLost)} | ${med((r) => r.m.dryDays)} | ${med((r) => r.m.playerDeaths)} |`);
    }
    // B1: the prefecture bosses (the k-th conquest's day; the founding asks for RESEARCH.victory.prefectures).
    out.push('', `#### 県のボスと制覇（建国に要る県 ${RESEARCH.victory.prefectures}。k 県目の制覇の日の中央値、括弧はその県数に届いた回数）`, '', '| ボット | 難易度 | ボスへ向かった回 | 倒した | 弾が尽きて退いた | ボスに倒された | 1 県目 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 150 日目の制覇 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const [key, rs] of by(bots, (r) => `${r.job.bot}|${r.job.difficulty}`)) {
      const [bot, d] = key.split('|');
      const med = (f: (r: Result) => number | null): string => fmt(median(nn(rs.map(f))));
      const kth = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const got = rs.filter((r) => (r.m.conquests ?? []).length > k);
        return got.length > 0 ? `${fmt(median(got.map((r) => r.m.conquests![k]!)))}（${got.length}/${rs.length}）` : '—';
      });
      out.push(`| ${bot} | ${DIFF[Number(d)]} | ${med((r) => r.m.bossTrips ?? 0)} | ${med((r) => r.m.bossWins ?? 0)} | ${med((r) => r.m.bossFled ?? 0)} | ${med((r) => r.m.bossDeaths ?? 0)} | ${kth.join(' | ')} | ${med((r) => (r.m.conquests ?? []).length)} |`);
    }
    out.push('', '#### 耳の収支（標準難易度、10 日ごとの収入の中央値。括弧は期間末の備蓄）', '', '| ボット | 1〜10 日 | 11〜20 日 | 21〜30 日 | 31〜40 日 | 150 日目の備蓄（耳 / 弾 / 食料） |', '|---|---|---|---|---|---|');
    for (const [bot, rs] of by(bots.filter((r) => r.job.difficulty === 1), (r) => r.job.bot)) {
      out.push(`| ${bot} | ${[0, 1, 2, 3].map((i) => fmt(median(rs.map((r) => r.income10[i]!)))).join(' | ')} | ${fmt(median(rs.map((r) => Number(r.end.ears))))} / ${fmt(median(rs.map((r) => Number(r.end.ammo))))} / ${fmt(median(rs.map((r) => Number(r.end.food))))} |`);
    }
    out.push('');
  }
  const ammo = results.filter((r) => r.job.suite === 'ammo');
  if (ammo.length) {
    out.push('### 弾薬（堅実型の方針、標準、30 日。腕前だけを変える）', '', '| 腕前 | 命中 / 頭 | 最初に弾が尽きた日（中央値） | 5 日目までに尽きた割合 | 30 日のうち弾切れの日数 | 1 体あたりの弾 | 崩壊 |', '|---|---|---|---|---|---|---|');
    for (const [skill, rs] of by(ammo, (r) => r.job.skill!)) {
      const k = SKILLS[skill as keyof typeof SKILLS];
      out.push(`| ${skill} | ${k.hit} / ${k.head} | ${fmt(median(nn(rs.map((r) => r.m.firstDry))))} | ${rs.filter((r) => r.m.firstDry !== null && r.m.firstDry <= 5).length}/${rs.length} | ${fmt(median(rs.map((r) => r.m.dryDays)))} | ${fmt(median(rs.map((r) => r.shots / Math.max(1, r.kills))))} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} |`);
    }
    out.push('');
  }
  const branches = results.filter((r) => r.job.suite === 'branches');
  if (branches.length) {
    const base = median(nn(branches.filter((r) => !r.job.flip).map((r) => r.m.victory)));
    out.push('### 排他分岐（堅実型・標準。基準は全部 a 側、1 つだけ b 側に替える）', '', '| 分岐 | 建国の日（中央値） | 基準との差 | 到達 | 復興期 | 死者 | 壁の損失 |', '|---|---|---|---|---|---|---|');
    for (const [flip, rs] of by(branches, (r) => r.job.flip ?? '基準（すべて a）')) {
      const v = median(nn(rs.map((r) => r.m.victory)));
      out.push(`| ${flip}${rs[0]!.job.flip ? 'b' : ''} | ${fmt(v)} | ${v !== null && base ? `${v >= base ? '+' : ''}${Math.round(((v - base) / base) * 100)}%` : '—'} | ${rs.filter((r) => r.m.victory !== null).length}/${rs.length} | ${fmt(median(nn(rs.map((r) => r.m.era[3]!))))} | ${fmt(median(rs.map((r) => r.m.dead)))} | ${fmt(median(rs.map((r) => r.m.wallsLost)))} |`);
    }
    out.push('');
  }
  const land = results.filter((r) => r.job.suite === 'land');
  if (land.length) {
    out.push('### 本拠の場所（堅実型・標準、40 日）', '', '| 場所 | 開始時の Z（中央値） | 30 日の耳の収入 | 襲来の流入（40 日の合計） | 大群の回数 | 壁の損失 | 死者 | 崩壊 | 10 日もった |', '|---|---|---|---|---|---|---|---|---|');
    for (const [kind, rs] of by(land, (r) => r.job.name.split('_')[0]!)) {
      out.push(`| ${kind} | ${fmt(median(rs.map((r) => r.startZ)))} | ${fmt(median(rs.map((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!)))} | ${fmt(median(rs.map((r) => r.m.inflow)))} | ${fmt(median(rs.map((r) => r.m.hordes)))} | ${fmt(median(rs.map((r) => r.m.wallsLost)))} | ${fmt(median(rs.map((r) => r.m.dead)))} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} | ${rs.filter((r) => r.m.defeat === null || r.m.defeat >= 10).length}/${rs.length} |`);
    }
    out.push('');
  }
  // C1: the solid bot with 0-4 companions (0: its games in `bots` at the standard difficulty).
  const party = [...results.filter((r) => r.job.suite === 'bots' && r.job.bot === 'solid' && r.job.difficulty === 1), ...results.filter((r) => r.job.suite === 'party')];
  if (results.some((r) => r.job.suite === 'party')) {
    out.push(`### 仲間の同行（堅実型・標準、${days} 日。0 人は「ボット × 難易度」の堅実型・標準）`, '',
      '| 仲間 | 建国 | 建国到達 | 崩壊 | 再建期 | 最大人口 | 死者 | うち同行中 | 離反 | 30 日の耳の収入 | 撃破（プレイヤー / 仲間） | 弾切れの日数 | プレイヤー死亡 | 150 日目の士気 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const [n, rs] of by(party, (r) => String(r.job.companions ?? 0))) {
      const med = (f: (r: Result) => number | null): string => fmt(median(nn(rs.map(f))));
      out.push(`| ${n} | ${med((r) => r.m.victory)} | ${rs.filter((r) => r.m.victory !== null).length}/${rs.length} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} | ${med((r) => r.m.era[2]!)} | ${med((r) => r.peakPop)} | ${med((r) => r.m.dead)} | ${med((r) => r.m.mateDead ?? 0)} | ${med((r) => r.m.deserted)} | ${med((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!)} | ${med((r) => r.kills)} / ${med((r) => r.m.mateKills ?? 0)} | ${med((r) => r.m.dryDays)} | ${med((r) => r.m.playerDeaths)} | ${med((r) => Number(r.end.morale))} |`);
    }
    out.push('');
  }
  // E1: the solid and expand bots with sweep parties (their games in `bots`, standard) and without.
  if (results.some((r) => r.job.suite === 'sweep')) {
    out.push(`### 掃討の遠征（標準、${days} 日。「あり」は「ボット × 難易度」の標準）`, '',
      '| ボット | 掃討 | 建国 | 建国到達 | 崩壊 | 最初の駐屯地 | 再建期 | 復興期 | 最大人口 | 死者 | 掃討の回数 | 掃討で倒した数 | 掃討での死者 | 30 日の耳の収入 | 150 日目の耳 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const bot of ['solid', 'expand']) {
      for (const on of [true, false]) {
        const rs = on ? results.filter((r) => r.job.suite === 'bots' && r.job.bot === bot && r.job.difficulty === 1) : results.filter((r) => r.job.suite === 'sweep' && r.job.bot === bot);
        if (rs.length === 0) continue;
        const med = (f: (r: Result) => number | null | undefined): string => fmt(median(nn(rs.map((r) => f(r) ?? null))));
        out.push(`| ${bot} | ${on ? 'あり' : 'なし'} | ${med((r) => r.m.victory)} | ${rs.filter((r) => r.m.victory !== null).length}/${rs.length} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} | ${med((r) => r.m.firstOutpost)} | ${med((r) => r.m.era[2]!)} | ${med((r) => r.m.era[3]!)} | ${med((r) => r.peakPop)} | ${med((r) => r.m.dead)} | ${med((r) => r.m.sweeps ?? 0)} | ${med((r) => r.m.sweepKills ?? 0)} | ${med((r) => r.m.sweepDead ?? 0)} | ${med((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!)} | ${med((r) => Number(r.end.ears))} |`);
      }
    }
    out.push('');
  }
  // G1: the outposts of the expand bot (the founding guard only), the grow bot, and the grow bot that leaves them alone from day 60.
  const grow = results.filter((r) => r.job.suite === 'bots' && r.job.bot === 'grow' && r.job.difficulty === 1);
  if (grow.length) {
    const rows: [string, Result[]][] = [
      ['expand', results.filter((r) => r.job.suite === 'bots' && r.job.bot === 'expand' && r.job.difficulty === 1)],
      ['grow', grow],
      ['grow（60 日目から放置）', results.filter((r) => r.job.suite === 'outposts')],
    ];
    const cell = (rs: Result[], key: string): string => fmt(median(nn(rs.map((r) => r.at?.[key] ?? null))));
    out.push('### 駐屯地（標準。常駐者・上限・施設の数・等級の合計は全駐屯地の合計の中央値。その日まで続いたゲームだけ（崩壊したゲームを除く））', '',
      '| ボット | 建国 | 建国到達 | 崩壊 | 最大人口 | 死者 | 常駐者 60 日 | 100 日 | 150 日 | 240 日 | 上限 150 日 | 施設 150 日 | 等級の合計 150 日 | 本拠の人口 150 日 | 引き揚げ | 陥落（廃墟） | 消えた駐屯地 | 150 日目の耳 |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const [name, rs] of rows) {
      if (rs.length === 0) continue;
      const med = (f: (r: Result) => number | null | undefined): string => fmt(median(nn(rs.map((r) => f(r) ?? null))));
      out.push(`| ${name} | ${med((r) => r.m.victory)} | ${rs.filter((r) => r.m.victory !== null).length}/${rs.length} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} | ${med((r) => r.peakPop)} | ${med((r) => r.m.dead)} | ${cell(rs, 'residents60')} | ${cell(rs, 'residents100')} | ${cell(rs, 'residents150')} | ${cell(rs, 'residents240')} | ${cell(rs, 'outpostCap150')} | ${cell(rs, 'facilities150')} | ${cell(rs, 'outpostTiers150')} | ${cell(rs, 'homePop150')} | ${med((r) => r.m.withdrew ?? 0)} | ${med((r) => r.m.outpostFalls ?? 0)} | ${med((r) => r.m.outpostsLost)} | ${cell(rs, 'ears150')} |`);
    }
    out.push('');
  }
  // V1: by jeep (the games of `bots` and, with 4 companions, of `party`) and on foot.
  if (results.some((r) => r.job.suite === 'jeep')) {
    out.push(`### ジープ（標準、${days} 日。「ジープ」は「ボット × 難易度」の標準と「仲間の同行」の 4 人、「徒歩」はジープに乗らない同じボット）`, '',
      '| ボット | 移動 | 建国 | 建国到達 | 崩壊 | 最初の雇用 | 10 人の日 | 20 人 | 30 人 | 人口 30 日 | 60 日 | 最大人口 | 最初の駐屯地 | ジープの移動 | 徒歩の移動 | 使った燃料 | 150 日目の燃料 | 保護した人 | うち候補になった | 置いて行った | 去った・死んだ | 30 日の耳の収入 | 150 日目の耳 | プレイヤー死亡 |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    const rows: [string, boolean, Result[]][] = [];
    for (const bot of ['solid', 'expand', 'grow']) {
      rows.push([bot, true, results.filter((r) => r.job.suite === 'bots' && r.job.bot === bot && r.job.difficulty === 1)]);
      rows.push([bot, false, results.filter((r) => r.job.suite === 'jeep' && r.job.bot === bot && r.job.companions === undefined)]);
    }
    rows.push(['solid＋仲間 4 人', true, results.filter((r) => r.job.suite === 'party' && r.job.companions === 4)]);
    rows.push(['solid＋仲間 4 人', false, results.filter((r) => r.job.suite === 'jeep' && r.job.companions === 4)]);
    for (const [name, jeep, rs] of rows) {
      if (rs.length === 0) continue;
      const med = (f: (r: Result) => number | null | undefined): string => fmt(median(nn(rs.map((r) => f(r) ?? null))));
      const h = (key: string) => med((r) => r.hires?.[key] ?? null);
      out.push(`| ${name} | ${jeep ? 'ジープ' : '徒歩'} | ${med((r) => r.m.victory)} | ${rs.filter((r) => r.m.victory !== null).length}/${rs.length} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} | ${med((r) => r.m.firstHire)} | ${h('to10')} | ${h('to20')} | ${h('to30')} | ${h('pop30')} | ${h('pop60')} | ${med((r) => r.peakPop)} | ${med((r) => r.m.firstOutpost)} | ${med((r) => r.m.drives ?? 0)} | ${med((r) => r.m.walks ?? 0)} | ${med((r) => r.m.jeepFuel ?? 0)} | ${med((r) => Number(r.end.fuel))} | ${med((r) => r.m.rescued ?? 0)} | ${med((r) => r.m.delivered ?? 0)} | ${med((r) => r.m.leftBehind ?? 0)} | ${med((r) => r.m.rescuedLost ?? 0)} | ${med((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!)} | ${med((r) => Number(r.end.ears))} | ${med((r) => r.m.playerDeaths)} |`);
    }
    out.push('');
  }
  // MP4: the solid and expand bots in rooms of 1-4 (1: their games in `bots` at the standard difficulty).
  if (results.some((r) => r.job.suite === 'players')) {
    const knobs = results.find((r) => r.job.suite === 'players')?.job.knobs;
    out.push(`### 人数ごと（標準、${days} 日。1 人は「ボット × 難易度」の標準。雇用の費用は 2 人以上で × ${(knobs?.hire ?? BALANCE.multiplayer.byPlayers.hire).slice(2).join(' / ')}。つまみ: ${knobs ? JSON.stringify(knobs) : 'データのまま'}）`, '',
      '| ボット | 人数 | 建国 | 建国到達 | 崩壊 | 最初の雇用 | 10 人の日 | 20 人 | 30 人 | 人口 10 日 | 20 日 | 30 日 | 60 日 | 最大人口 | 30 日の耳の収入 | 耳 ÷ 雇用費の倍率（1 人比） | 30 日の賃金 | 撃破（全員） | 死者 | 大群 | 壁の損失 | 弾切れの日数 | プレイヤー死亡（全員） | 150 日目の耳 |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const bot of ['solid', 'expand']) {
      const solo = results.filter((r) => r.job.suite === 'bots' && r.job.bot === bot && r.job.difficulty === 1);
      const soloIncome = median(solo.map((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!));
      for (const n of [1, 2, 3, 4]) {
        const rs = n === 1 ? solo : results.filter((r) => r.job.suite === 'players' && !r.job.hireAll && r.job.bot === bot && r.job.players === n);
        if (rs.length === 0) continue;
        const med = (f: (r: Result) => number | null | undefined): string => fmt(median(nn(rs.map((r) => f(r) ?? null))));
        const income = median(rs.map((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!));
        const ratio = income !== null && soloIncome ? income / hireMulOf(rs[0]!) / soloIncome : null;
        const h = (key: string) => med((r) => r.hires?.[key] ?? null);
        out.push(`| ${bot} | ${n} | ${med((r) => r.m.victory)} | ${rs.filter((r) => r.m.victory !== null).length}/${rs.length} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} | ${med((r) => r.m.firstHire)} | ${h('to10')} | ${h('to20')} | ${h('to30')} | ${h('pop10')} | ${h('pop20')} | ${h('pop30')} | ${h('pop60')} | ${med((r) => r.peakPop)} | ${fmt(income)} | ${ratio === null ? '—' : `× ${ratio.toFixed(2)}`} | ${h('wages30')} | ${med((r) => r.kills)} | ${med((r) => r.m.dead)} | ${med((r) => r.m.hordes)} | ${med((r) => r.m.wallsLost)} | ${med((r) => r.m.dryDays)} | ${med((r) => r.m.playerDeaths)} | ${med((r) => Number(r.end.ears))} |`);
      }
    }
    out.push('');
    // How fast people are hired when the plan does not hold them back: the ears and whoever turns up.
    const all = results.filter((r) => r.job.hireAll);
    const base = all.filter((r) => !r.job.players);
    const baseIncome = median(base.map((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!));
    out.push('#### 雇用の早さ（堅実型が、出会った人を耳が足りる限りすぐ雇う。標準、60 日。日数・人数はシードごとの中央値）', '',
      '| 人数 | 最初の雇用 | 10 人の日 | 20 人の日 | 30 人の日 | 人口 10 日 | 20 日 | 30 日 | 60 日 | 30 日の耳の収入 | 1 人比 | 耳 ÷ 雇用費（1 人比） | 30 日の賃金 | 死者 | 崩壊 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const n of [1, 2, 3, 4]) {
      const rs = all.filter((r) => (r.job.players ?? 1) === n);
      if (rs.length === 0) continue;
      const med = (f: (r: Result) => number | null | undefined): string => fmt(median(nn(rs.map((r) => f(r) ?? null))));
      const h = (key: string) => med((r) => r.hires?.[key] ?? null);
      const income = median(rs.map((r) => r.income10[0]! + r.income10[1]! + r.income10[2]!));
      const rel = income !== null && baseIncome ? income / baseIncome : null;
      const afford = rel === null ? null : rel / hireMulOf(rs[0]!);
      out.push(`| ${n} | ${med((r) => r.m.firstHire)} | ${h('to10')} | ${h('to20')} | ${h('to30')} | ${h('pop10')} | ${h('pop20')} | ${h('pop30')} | ${h('pop60')} | ${fmt(income)} | ${rel === null ? '—' : `× ${rel.toFixed(2)}`} | ${afford === null ? '—' : `× ${afford.toFixed(2)}`} | ${h('wages30')} | ${med((r) => r.m.dead)} | ${rs.filter((r) => r.m.defeat !== null).length}/${rs.length} |`);
    }
    out.push('');
  }
  const bad = results.filter((r) => r.invariants.length > 0);
  const reload = results.filter((r) => r.reloadSame !== null);
  out.push('### 不変条件', '', `- ${results.length} ゲーム、毎日検査（資源が負・容量超過にならない、人の所在の整合、10 日ごとに状態全体の NaN / undefined 走査）: 違反 ${bad.length} ゲーム`,
    ...bad.slice(0, 10).map((r) => `  - ${r.job.suite}/${r.job.name}: ${r.invariants[0]}`),
    `- 保存 → 読込で続けても同じ結果: ${reload.filter((r) => r.reloadSame).length}/${reload.length}`,
    `- セーブ（${days} 日目、世界セル込み）: ${fmt(median(results.map((r) => r.saveBytes / 1024)))} KB（最大 ${fmt(Math.max(...results.map((r) => r.saveBytes / 1024)))} KB）、直列化 ${fmt(median(results.map((r) => r.saveMs)))} ms`, '');
  return out.join('\n');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const opt = (name: string, def: string): string => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args.splice(i, 2)[1]! : def;
  };
  const days = Number(opt('days', '150'));
  // --summarise: print the tables of the last run again without playing.
  if (args.includes('--summarise')) {
    console.log(summarise(JSON.parse(readFileSync(join(opt('out', 'tmp/balance'), 'summary.json'), 'utf8')) as Result[], days));
    return;
  }
  const seeds = opt('seeds', '1,2,3,5,7,12').split(',').map(Number);
  const outDir = opt('out', 'tmp/balance');
  const jobs = jobsFor(args, seeds, days);
  const results: Result[] = [];
  const t0 = performance.now();
  const workers = Math.max(1, Math.min(cpus().length, jobs.length));
  let next = 0;
  await Promise.all(Array.from({ length: workers }, () => new Promise<void>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker', outDir]);
    const feed = (): void => {
      if (next >= jobs.length) {
        child.kill();
        resolve();
      } else child.send(jobs[next++]!);
    };
    child.on('message', (r: Result) => {
      results.push(r);
      process.stderr.write(`\r${results.length}/${jobs.length} `);
      feed();
    });
    child.on('error', reject);
    feed();
  })));
  results.sort((a, b) => jobs.findIndex((j) => j.name === a.job.name && j.suite === a.job.suite) - jobs.findIndex((j) => j.name === b.job.name && j.suite === b.job.suite));
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'summary.json'), JSON.stringify(results, null, 1));
  const md = summarise(results, days);
  writeFileSync(join(outDir, 'summary.md'), md);
  console.log(`\n${md}\n${jobs.length} games in ${Math.round((performance.now() - t0) / 1000)} s -> ${outDir}`);
  if (results.some((r) => r.invariants.length > 0 || r.reloadSame === false)) process.exitCode = 1;
}

if (process.argv[2] === '--worker') {
  const outDir = process.argv[3]!;
  process.on('message', (job: Job) => process.send!(runJob(job, outDir)));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}

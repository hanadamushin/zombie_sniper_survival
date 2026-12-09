# 都道府県のボスを 1 体足す手順（B2〜B7 向け）

B1 で、ボス・復興拠点・県の制覇の仕組みと最初の 4 体（熊本 `kuma`・沖縄 `shisa`・香川 `udon`・福井 `dino`）を作った。残りの 43 体は **データ 1 つ＋形の関数 1 つ＋文言 2 行** で足せる。仕組み（行動・縄張り・負けたときの回復・倒したときの復興拠点・県の掃討・戦略地図・建国の条件・マルチ）はすべて共通なので、触らなくてよい。

仕様は `docs/02_systems_spec.md` §12。数値の根拠は `docs/balance_log.md` §18。

## 1. ファイルの地図

| 何 | どこ | B2〜B7 で触るか |
|---|---|---|
| ボスのデータ（体力・当たり・弱点・攻撃・段階・取り巻き・報酬・縄張り） | `src/data/bosses/<id>.ts` | **新しく 1 つ** |
| 県 → ボスの表、全体の数値（`BOSS`・`CONQUEST`・`REVIVAL`） | `src/data/bosses/index.ts` | **`BOSSES` と `BOSS_BY_PREF` に 1 行ずつ** |
| 型（`BossDef`・`BossBodyDef`・`BossPartDef`・`BossAttackDef`） | `src/data/bosses/types.ts` | 読むだけ |
| 47 県の寝床（県庁の位置。`tools/boss-lairs.ts` が書いた） | `src/data/bosses/lairs.ts` | 触らない（全県ぶん入っている） |
| 形（コードで作るモデル・動き） | `src/render/tactical/bosses/<shape>.ts` | **新しく 1 つ** |
| 形の表 `SHAPES`・描画の本体・復興拠点の野営地 | `src/render/tactical/bosses/index.ts` | **`SHAPES` に 1 行** |
| 骨と部品の道具（`RigBuilder`・`restPose`・`turn`・`aim`・`shift`・`gaitPhase`・`bump`） | `src/render/tactical/bosses/rig.ts` | 読むだけ |
| 行動（目覚め・追う・縄張りの端・攻撃・ひるむ・段階・怒り・回復・倒れる） | `src/sim/tactical/boss.ts` | 触らない |
| 倒した後（復興拠点・報酬・県の掃討・感染の遮断・制覇） | `src/sim/world/conquest.ts` | 触らない |
| 名前 | `src/ui/i18n/ja.ts`（`boss.title.<id>` と体ごとの `boss.<name>`） | **2 行（2 体なら 3 行）** |
| 画面（縄張りまでの距離・下の体力の帯・弱点の印） | `src/ui/components/Boss.tsx` | 触らない |

## 2. 手順

### 2.1 データ `src/data/bosses/<id>.ts`

`kuma.ts`（1 体・立ち上がると弱点が出る）、`shisa.ts`（2 体）、`udon.ts`（遠くをつかむ）、`dino.ts`（口の中）を写して直すのが早い。

- `id`: 英小文字の短い名前（セーブ・イベント・e2e に出る）。`pref`: 都道府県の JIS コード（1〜47。`grid.json` の `prefNames` の添字）
- `radius`: 縄張りの半径。**250m**（区域が 1024m 四方なので、寝床が端に近いと縄張りが区域から出る。寝床は `denOf` が端から `radius × BOSS.denFromEdge` 以上内側へ寄せる）
- `phaseAt` 0.5・`phase2`（速さ・間隔・威力の倍率。1.2 / 0.7 / 1.2 前後）。2 体なら `enrage`（片方が倒れたときの倍率）
- `minions`: 取り巻きのゾンビの種類（`walker`・`runner`・`brute` など）、目覚めたときの数（4 前後）、同時の上限（14 以下。§4 の予算）
- `reward`: 耳 200 前後・物資（金属・部品・薬・食料）・復興拠点が最初に持つ弾 120
- 体（`bodies`、1〜2）:
  - `shape`: 形の表の名前、`name`: 体力の帯の名前の鍵（`boss.<name>`）
  - `hp`: 1 人のときの体力（**1 体 3,000〜3,400、2 体なら 1 体 1,700〜1,900**。マルチは `byPlayers.bossHp` が掛かる）
  - `scale`・`radius`（建物に当たる半径）・`height`
  - `walk`・`run`・`turn`・`keep`（間合い。噛む・殴るなら 3〜5m、吐く・投げるなら 30〜40m、腕が長いなら 15m 前後）
  - `offset`: 寝床の中心からの位置（2 体なら左右に 5m ずつ）
  - `parts`（当たり）: 体の座標（**x 右・y 上・z 後ろ。前は −z**。メートル、`scale` 前）で球（`a`・`r`）かカプセル（`a`〜`b`・`r`）。`mul` が倍率（胴 1、頭 2〜2.5、手足 0.5〜0.6、硬い所 0.25、**弱点 4〜6 で `weak: true`**）。`a1`／`b1` は **姿勢 1（立ち上がる・口を開ける）での位置**（sim が姿勢 0〜1 で補間し、形も同じ骨の回転で動かす）。`exposed: true` は姿勢 0.5 以上のときだけ当たる（立ったときの胸・開いた口の中）
  - `attacks`（2〜3 種＋段階 2 の 1 種）: `kind` は 6 つ（`charge` 突進・`melee` 前への一撃・`slam` 周りへの範囲・`shot` 投げる／吐く・`grab` つかんで引き寄せる・`summon` 呼ぶ）。`range`（この距離のときだけ選ぶ）、`windup`・`active`・`recover`（秒）・`cooldown`・`weight`・`damage`、種類ごとの数（`reach`・`arc`・`radius`・`ahead`・`speed`・`count`・`pull`）、`pose`（予備動作で 1 にすると立つ・口を開く）、`phase: 1`（段階 2 から）、`anim`（形が動かす名前）
- **遠くから撃てる余地**: 予備動作（`windup`）を 0.8 秒以上にし、`shot`・`grab`・`charge` の `range` の上限を 200m 未満にする（縄張りの外 200m からは一方的に撃てる。ボスは縄張りの端まで来て向き合う）

### 2.2 表 `src/data/bosses/index.ts`

```ts
import { NAMAHAGE } from './namahage.ts';
export const BOSSES = { ..., namahage: NAMAHAGE };
export const BOSS_BY_PREF = { ..., 5: 'namahage' };
```

寝床（`BOSS_LAIRS[pref]`）は 47 県ぶん入っている（R0〜R9 の区域データの県庁。東京は新宿の都庁、北海道は札幌の道庁、沖縄は那覇の県庁）。区域データを作り直したときだけ `node tools/boss-lairs.ts` で書き直す。

### 2.3 形 `src/render/tactical/bosses/<shape>.ts`

```ts
import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 2.3, 1.9]);          // 骨: 名前・親・回転の中心（体の座標）
  r.bone('head', 'hips', [0, 2.8, -2.4]);
  r.ball('hips', [0, 2.5, 0], [1.6, 1.5, 2.6], 0x15151a);              // 楕円体
  r.box('head', [0, 2.3, -3.7], [0.6, 0.2, 0.7], 0x0c0c10, { rx: 0.2 }); // 箱
  r.limb('legL', [-1, 2.2, 1.9], [-1, 0.35, 1.9], 0.62, 0.45, 0x15151a); // 先細りの円柱
  r.cone('legL', [-1, 0.15, 1.2], [-1, 0.05, 0.9], 0.07, 0xbdb6a6);      // 爪・角
  r.ball('hips', [0, 1.3, -1.6], [0.4, 0.1, 0.3], 0xf2ead2, { glow: true }); // 光る部位（弱点の目印）
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;                                  // sim の BossBody（pose・gait・speed・state…）
  const swing = Math.sin(gaitPhase(b, 5.5)) * 0.5 * Math.min(1, gaitAmount(b, 3));
  turn(rig, 'hips', 1.15 * b.pose);                  // 姿勢 1 で立つ（データの a1 / b1 と同じ角度・中心にする）
  turn(rig, 'legL', swing);
  if (p.anim === 'swipe') turn(rig, 'armR', 1.2 * (p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : 0));
}

export const NAMAHAGE_SHAPE: BossShape = { build, pose, glow: 0xffc080 };
```

- 1 体は **SkinnedMesh 1 つ（光らない部品と光る部品の 2 グループ）＝ 2 ドローコール**。部品はいくつ足してもドローコールは増えない（三角形だけ増える）
- **データの当たりと形を合わせる**: 姿勢 1 の `a1`／`b1` は、形で骨を回す角度・中心と同じ回転で計算する（`kuma.ts` は腰 `(0, 2.3, 1.9)` を中心に 1.15 rad）。ずれると「弱点を撃ったのに当たらない」になる
- 倒れたときの横倒し・寝息・目覚めの揺れ・ひるみは `index.ts` が共通でやる（形は `p.phase` が `'down'`・`'sleep'` のとき何もしなくてよい）
- 色は落ち着いた色に（ゲーム全体が写実寄り）。**実在の人物・キャラクター・マスコットに似せない**（目を大きくしない、頬を赤くしない、笑わせない）。地域にちなむこと
- `SHAPES` に `namahage: NAMAHAGE_SHAPE` を足す（鍵は `BossBodyDef.shape`）

### 2.4 文言 `src/ui/i18n/ja.ts`

```ts
'boss.title.namahage': '男鹿の大なまはげ',   // 縄張りまでの案内・戦略地図・日誌・倒したときの帯
'boss.namahage': '男鹿の大なまはげ',         // 体力の帯（体ごと。2 体なら 2 行）
```

### 2.5 縄張りが戦えない場所になったら（寝床をずらす）

寝床は県庁（`BOSS_LAIRS`、`tools/boss-lairs.ts` が区域データから書いた。手で直さない）から最も近い「歩ける 5×5 タイル」（`denOf`）。県庁のまわりが川・海・急な斜面・建物の密集で、近づけない・撃てる線が通らないときは:

1. `npm run tactical:preview` か e2e のスクリーンショットで、寝床（`window.__game.debug.bossInfo().den`）と縄張り（半径 `radius`）の中を見る。200m 以上先から寝床が見える開けた筋が 1 本はあるか
2. 戦える場所が県庁の近く（数百 m 以内）にあれば、データに `denShift: [東へ m, 南へ m]` を足す（県庁の位置からずらしてから歩ける所を探す。区域の端から `radius × 0.5` より内側に収まる）。案内・戦略地図・e2e はそのまま追従する
3. 宗教的な場所（神社・寺の本殿）・慰霊の場所（L6 の `memorial`）が縄張りに入るなら、それも `denShift` で外す
4. ずらした理由をデータのコメントに 1 行書く

## 3. 確かめ方

### 3.1 単体テスト（`tests/bosses.test.ts` に足すか、地方ごとに `tests/bosses-<地方>.test.ts`）

`tests/bosses.test.ts` の `fight(id)` がそのまま使える（実際の区域データで区域を作り、寝床・到着の位置を決める）。足したボスごとに最低これだけ:

```ts
it('namahage: arrives outside, wakes inside, phase 2, falls', () => {
  const f = fight('namahage');
  const p = f.state.player.pos;
  expect(Math.hypot(p[0] - f.den[0], p[2] - f.den[1])).toBeGreaterThan(f.R); // 着いた所は縄張りの外
  const [ix, iz] = f.at(40);
  f.stand(ix, iz, 0.5);
  expect(bossAwake(f.state.tactical)).toBe(true);
  f.hurt(0.55);
  expect(f.bodies()[0]!.phase).toBe(1);
  f.stand(ix, iz, 30); // 段階 2 の攻撃が出る（落ちない・NaN にならない）
  f.hurt(1.01);
  expect(f.state.bosses!.beaten['5']).toBe(f.state.time.day);
});
```

- 寝床が建物の中・水の上・区域の端にならないか: `denOf` は県庁の位置（`denShift` があればずらした位置）から歩ける 5×5 タイルを探す。上のテストで `f.den` を出力して、`npm run tactical:preview` の画像と見比べる（§2.5）
- データの抜け（県・弱点・攻撃 2 つ以上・取り巻きの上限・形の登録と三角形 8,000）は `tests/bosses.test.ts` の「the data of every boss」が全ボスについて見る。足したボスもそこで落ちないこと
- 当たりの位置: `window.__game.debug.bossPart(body, 'mouth')` が部位の世界座標を返す。e2e でそこへ照準を向けて撃ち、`bossHit` の `part` を確かめる

### 3.2 e2e（`e2e/bosses.spec.ts` を写す）

デバッグの手段（`window.__game.debug`）:

| 関数 | すること |
|---|---|
| `gotoBoss(id か県番号)` | そのボスのセルへ（縄張りの外に着く） |
| `bossInfo()` | 寝床・縄張りの半径・体ごとの状態と体力・位置 |
| `hurtBoss(割合)` | 立っている体それぞれに最大体力のその割合の傷（1 以上で倒れる） |
| `bossPart(体, 部位)` | 部位の世界座標（狙う所） |
| `passDays(n)` | 次の tick で n 日進める（県の掃討を見る） |

```ts
test('namahage: wakes and falls', async ({ page }) => {
  // e2e/bosses.spec.ts の `startAt` と `walkInto` を使う
  await startAt(page, 'namahage');                          // 新しいゲーム → そのボスのセル。速さ 0 で止める（steps() で進める）
  await expect(page.getByTestId('hud-boss-guide')).toContainText('縄張りまで');
  await walkInto(page);                                     // 縄張りの中へ
  await expect(page.getByTestId('hud-boss')).toBeVisible(); // 下の帯
  await page.screenshot({ path: 'test-results/boss-namahage.png' });
  await page.evaluate(() => window.__game!.debug.hurtBoss(1.01));
  await expect(page.getByTestId('hud-boss-beaten')).toBeVisible();
});
```

いちばん手早いのは `e2e/bosses.spec.ts` の `OTHERS` に id を足すこと（出現・案内・目覚め・帯・性能 3 指標・討伐・復興拠点を 1 つのテストで見る。スクリーンショットは `test-results/b1-<id>-fight.png`）。性能はそのテストの `[b1] <id> awake…` の行（目覚めて取り巻きが出ている状態で、ドローコール・三角形・sim＋描画発行）。

戦いのスクリーンショットの立ち位置は `window.__game.debug.bossView(距離)` が決める（縄張りの中の歩ける所で、体の 5 点 — 真ん中・左右・低い所・高い所 — への視線がどれも建物・地形で遮られない所。1 本だけだと建物の窓を 2 つ抜けて「見える」ことになる）。見つからないとテストが「a spot with a view of the boss」で落ちる。寝床の周りが建物で囲まれているので、§2.5 の `denShift` を考える。

## 4. 予算（1 体あたり。区域のほかの物と合わせて CLAUDE.md の予算に収める）

| 項目 | 上限 | B1 の 4 体 |
|---|---|---|
| ドローコール | 体 1 つで 2（光る部品がなければ 1）、2 体で 4 | 熊 2・シーサー 4・手長 2・暴竜 2。火の玉は全ボスで 1 |
| 三角形 | 1 体 8,000 まで（単体テスト「the data of every boss」が見る） | 熊 2,408・シーサー 2,720 と 2,704・手長 1,200・暴竜 1,980。区域全体は `e2e/bosses.spec.ts` の性能テスト（PROGRESS.md B1: 32 万〜40 万） |
| sim | ボス 1 体の 1 ステップ 0.05ms 前後（流れ場の計算は詰まったときだけ） | 同上 |
| 取り巻き | 同時 14 体まで（区域のゾンビの上限 600 に含む） | 熊 12・シーサー 10・手長 12・暴竜 14 |

## 5. 変えてはいけないこと・気をつけること

- `src/sim/**` で `Math.random()`・`Date.now()` を使わない（攻撃の選び方は `stream(state, 'tactical.boss')`）
- ボスの体（`TacticalState.bosses`）はセーブしない（読み込むと寝床で全快して眠っている）。セーブに残るのは `GameState.bosses`（倒した日・制覇した日・復興拠点）だけ。データの形を変えても `STATE_VERSION` は上がらない
- 攻撃の種類を新しく足すとき（6 つで足りないとき）は `src/sim/tactical/boss.ts` の `blow`・`chooseAttack` と `types.ts` の `kind`、`docs/02_systems_spec.md` §12 を直す。できるだけ 6 つの組み合わせで済ませる
- 2 体より多い体は試していない（帯は横に並ぶ。3 体なら `.boss-bars` の幅を確かめる）
- 救出した人（V1）はボスに狙われない（プレイヤーと同行の仲間だけ）

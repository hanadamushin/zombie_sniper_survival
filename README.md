# 耳の国 — Zombie Sniper Survival

崩壊後の日本で、スナイパーが生存者を雇い、駐屯地を広げ、国を建て直す。
**スコープ越しの精密狙撃** と **サバイバル建国シミュレーション** を組み合わせたブラウザゲーム（PC優先）。

現在の状態: **M0（土台）完了** — 進捗は [docs/PROGRESS.md](docs/PROGRESS.md)

```
npm install
npm run dev      # 開発サーバ
npm run check    # 型検査 + lint + テスト
npm run build    # 本番ビルド（dist/）
npm run e2e      # Playwright スモーク
npm run balance  # 通しプレイのボット 279 ゲーム・約 14 分（釣り合いの検証。結果は tmp/balance/、読み方は docs/balance_log.md）
npm run balance:play -- 12 0 30 average   # 実シミュレーションで序盤 30 分を自動操縦
npm run doors    # 全国の区域の「外から入れる扉」を歩いて数える（段差で入れない扉が無いことの確認、約 4 分。`-- --player` で実際のプレイヤーの移動とゾンビでも歩く、約 25 分）
```

## ドキュメント

| ファイル | 内容 |
|---|---|
| [docs/01_game_design.md](docs/01_game_design.md) | ゲームデザイン（コンセプト、コアループ、世界観、各システムの狙い） |
| [docs/02_systems_spec.md](docs/02_systems_spec.md) | システム仕様（数式・初期バランス値・操作） |
| [docs/03_tech_tree.md](docs/03_tech_tree.md) | 技術ツリー（5カテゴリ×4時代、排他分岐） |
| [docs/04_architecture.md](docs/04_architecture.md) | 技術構成、ディレクトリ、状態スキーマ、モジュール間契約 |
| [docs/05_roadmap.md](docs/05_roadmap.md) | マイルストーンとセッション実行順 |
| [docs/PROGRESS.md](docs/PROGRESS.md) | セッション間の引き継ぎログ（各セッションが追記） |
| [docs/realmap_guide.md](docs/realmap_guide.md) | 実在の日本地図（R0〜R8）: 取得・変換・点検・手直しの手引き |
| [CLAUDE.md](CLAUDE.md) | 全セッション共通の開発ルール（自動で読み込まれる） |
| [prompts/](prompts/README.md) | 役割ごとのセッション用プロンプト（10本） |

## 進め方

`prompts/README.md` の順番どおりに、1プロンプト＝1セッションで実行する。

## 地図データの出典

戦略地図と戦術区域は、次の公的なオープンデータをビルド時に変換・縮小して作っています（`npm run data`・`npm run data:region -- <地方>`。手順は [docs/realmap_guide.md](docs/realmap_guide.md)）。ゲーム内でもタイトルとメニューの「出典」で表示します。

- 国土地理院ベクトルタイル提供実験・標高タイル（国土地理院コンテンツ利用規約に基づき加工）
- 国土数値情報（国土交通省）: 土地利用細分メッシュ（L03-b 2021）、行政区域（N03 2024）、駅別乗降客数（S12 2024）、空港（C28 2021）、鉄道（N02 2024）、学校（P29 2023）、医療機関（P04 2020）、市町村役場等及び公的集会施設（P05 2022）
- 政府統計の総合窓口（e-Stat）: 令和2年国勢調査 地域メッシュ統計（1km、総務省統計局）
- Natural Earth（world-atlas）: 取得範囲の決定のみ

建物の形・種類・細かな配置の多くはゲームが生成したもので、実在のものを写したものではありません。

## 公開（Cloudflare）

`wrangler.jsonc` が `dist/` を静的サイトとして配信する設定。Cloudflare の「Workers & Pages」でこのリポジトリをつなぎ、

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- 環境変数: `NODE_VERSION` = `22`

にする。`main` に入るたびに自動で公開し直される。

### マルチプレイの部屋（MP1）

同じ `wrangler.jsonc` が、マルチプレイの「部屋」を同じ Worker に載せる（`server/index.ts`。`/api/*` だけを Worker が受け、
ほかは今までどおりの静的配信）。部屋 1 つが Durable Object 1 つ（SQLite 型。Workers の無料プランで使える種類）。
初めて公開するときに `migrations` の `v1` が適用され、Durable Object の `Room` が作られる（画面での操作は不要）。

#### 公開の手順（MP4）

Cloudflare のダッシュボードでの操作（画面の名前は Cloudflare 側で変わることがある。2026 年 12 月時点の名前）:

1. Cloudflare のアカウントを作り（無料プランでよい）、ダッシュボードの左のメニューから **Workers & Pages** を開く
2. **作成（Create）** → **Workers** の **リポジトリをインポート（Import a repository）** → GitHub をつなぎ、このリポジトリを選ぶ
3. 設定の画面で
   - **プロジェクト名（Project name）**: `mimi-no-kuni`（`wrangler.jsonc` の `name` と同じにする。違うとビルドが名前の不一致で止まる）
   - **本番ブランチ**: `main`
   - **ビルドコマンド（Build command）**: `npm run build`
   - **デプロイコマンド（Deploy command）**: `npx wrangler deploy`
   - **ルートディレクトリ**: 空（リポジトリの一番上）
   - **ビルド変数（Build variables）**: `NODE_VERSION` = `22`
4. **保存してデプロイ（Save and Deploy）**。数分で `https://mimi-no-kuni.<アカウントのサブドメイン>.workers.dev` に公開される。
   ゲームと部屋が同じ Worker・同じアドレスなので、部屋のサーバのアドレスを別に設定する必要はない
5. 確かめる: `https://…workers.dev/api/rooms/health` を開いて `{"ok":true}` が返る。ゲームを開いて「マルチプレイ」→「部屋を作る」で
   6 桁の合言葉が出て、別の端末（またはブラウザのシークレットウィンドウ）から合言葉で入れれば完了
6. 部屋の様子は **Workers & Pages** → `mimi-no-kuni` → **Durable Objects**（または **ストレージとデータベース** → **Durable Objects**）に `Room` として出る。
   使った量は同じ Worker の **メトリクス（Metrics）** と、アカウントの **請求（Billing）→ 使用量（Usage）** で見る

以後は `main` に入るたびに自動で公開し直される。手元から直接公開するときは `npx wrangler login` のあと `npm run build && npx wrangler deploy`。

部屋の Durable Object は SQLite 型なので、**Workers の無料プランのまま**動く（有料プランへの切り替え・カードの登録は不要）。
無料の上限を超えると、その日（UTC の 0 時＝日本時間 9 時まで）は部屋を作る・入る・遊ぶ通信が失敗する（一人用の遊びには影響しない）。

#### 無料の範囲の目安（MP4）

無料プランの Durable Objects は **1 日 10 万リクエスト**・**1 日 13,000 GB 秒**（ほかに SQLite の保存 5GB）。部屋へ**入ってくる** WebSocket の
メッセージは **20 通で 1 リクエスト**と数え、出ていくメッセージ（部屋から各端末へ配る分）は数えない。

部屋へ入ってくるメッセージ（`src/data/net.ts` の設定どおり 60fps で動いているとき）:

| 人数 | ホスト → 部屋 | 参加者 → 部屋 | 合計 | 1 時間のリクエスト | **無料で遊べる時間（部屋×時間／日）** |
| --- | --- | --- | --- | --- | --- |
| 2 人 | 約 26 通/秒（スナップショット 15・本人あて 10・meta など） | 約 21 通/秒（姿勢 20・往復の計測 0.5） | 約 47 通/秒 | 約 8,400 | **約 12 時間** |
| 3 人 | 約 37 通/秒 | 約 41 通/秒 | 約 78 通/秒 | 約 14,000 | **約 7 時間** |
| 4 人 | 約 47 通/秒 | 約 62 通/秒 | 約 109 通/秒 | 約 19,600 | **約 5 時間** |

- 「部屋×時間」なので、4 人の部屋なら **同時に 5 部屋を 1 時間**、または **1 部屋を 5 時間**（1 日あたり）。部屋を同時にいくつ開けるかの上限は別にはなく、1 日のリクエストの合計で決まる
- 遊んでいる間の部屋は眠らないので、時間の枠は 1 部屋 1 時間あたり 0.125GB × 3,600 秒 ＝ 450 GB 秒。13,000 GB 秒で約 29 部屋×時間なので、**先に尽きるのはリクエストの方**
- ロビーで待っている間・ホストを待っている間はほとんど通信がない（部屋は眠り、時間にも数えられない）
- 通信量（帯域）は Workers では課金されない。目安はホストの送信 3〜11 KB/s（スナップショットは部屋が配るので人数によらない）、参加者の受信 2〜12 KB/s・送信 0.3〜0.4 KB/s
  （大群がホストを追う最悪の場面が上側。MP1〜MP4 の e2e の計測）
- e2e（GPU のない開発環境で 1 秒に数フレームしか回らない）での 4 人の部屋の実測は、入ってくるメッセージ 23 通/秒（ホスト 12・参加者 3.8×3）。
  フレームが遅い分だけ少ないので、上の表は設定値から出した値
- もっと遊べるようにしたいときは、参加者の送る頻度 `NET.inputHz`（20）と本人あての頻度 `NET.selfHz`（10）を下げるのが一番効く（例えば 4 人で両方を半分にすると約 1.7 倍）。
  ただし動きの滑らかさ・撃った手応えが落ちるので、遊んで確かめてから。有料プラン（Workers Paid、月 5 ドル〜）にすると 1 日の上限はなくなり、
  超えた分が従量課金になる（料金表では 100 万リクエストあたり 0.15 ドル・100 万 GB 秒あたり 12.5 ドル。4 人の部屋 1 時間で約 0.009 ドル）

手元で試すとき:

```bash
npm run rooms
```

で部屋のサーバ（wrangler dev、8787 番）を立ててから `npm run dev`。開発サーバは `/api` を部屋のサーバへ通す。


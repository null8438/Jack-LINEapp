# ふたり会計

2人の立替・割り勘・サブスクを管理して精算する LINE ミニアプリ（LIFF）です。
データは Cloudflare D1 に保存され、招待リンクで参加したパートナーと2台で同じデータを見られます。
LINE でログインすると、LINE のアイコンと名前がそのまま使われます（名前はあとで設定タブで変更できます）。

- アプリ（LINE で開く）: https://liff.line.me/2013135027-MPXjRYvo
- 公開先（Cloudflare Workers）: https://futari-kaikei.takumi8438.workers.dev
- これまでの開発の流れ: [docs/開発の記録.md](docs/開発の記録.md)

## 使い方

1. LINE でアプリを開く（LINE の中なら自動でログイン）
2. 最初の人が「はじめる」→「LINEで送る」で相手に招待リンクを送る
3. 相手がリンクを開いて「参加する」→ 2人で同じデータを見られる
4. 「追加」で立替を登録し、「会計」で精算する。サブスクは「設定」から

## 機能

| タブ | できること |
| --- | --- |
| 会計 | 残高（プラス＝受け取る／マイナス＝払う。タップで履歴。精算済みは「済」はんこ。タップで編集・削除し、最後に確認ポップアップ）、精算（自分が相手に払う分だけ記録） |
| 追加（真ん中の丸ボタン・起動時に表示。登録後もこのタブのまま） | 金額・登録名・「誰が → 誰に」をアイコンで選択（誰が＝1人、デフォルト自分／誰に＝1人か2人、デフォルト2人。2人なら半分ずつか金額指定）・日付 |
| 設定 | 自分の名前（LINE の名前から変更可）、パートナー招待（LINEで送る／リンクをコピー）、サブスク追加（名前・金額・支払う人・割る人・周期・引き落とし日・開始日）、ログアウト |

### 会計のルール
- **金額**：最初は全額が入っている（そのまま払うと全額返金）。タップすると空になって入力できる。古い順に支払ったことになる。多く払った分は **プラス** になり、次の立替に自動で充当される
- **項目を選んで払う**：選んだ項目だけ精算
- お互いに未精算があるときは自動で相殺され、残高は常に「差」だけを表示する
- サブスクは引き落とし日が来ると自動で立替として登録される

計算ロジックは `src/lib/ledger.ts`（テスト: `src/lib/ledger.test.ts`）。

## データ共有のしくみ

- **はじめる**：最初の人（A）がペアを作る。サーバーは合言葉（secret）のハッシュだけを保存し、合言葉は端末に保存される
- **招待**：招待リンク `?join=<ID>.<合言葉>` を LINE で送る。開いた人は「参加する」で空いている枠（B）に入る
- **同期**：操作はすぐ画面に反映し、裏でサーバーに送る（`POST /api/pair/actions`）。8秒ごと・画面に戻ったときに最新を取得。オフライン中の操作は端末に溜めておき、つながったら送る
- **同時に操作したとき**：サーバーはデータにバージョン番号を持ち、ぶつかったら最新に操作を当て直して保存する（操作は足し算なので両方残る）
- 計算（`src/lib/core.ts` の `applyAction`）は端末とサーバーで同じものを使う。サブスクの自動計上もサーバー側で（日本時間の今日で）実行される
- サーバーにペアがない（削除された）ときは「データが見つかりません」→「最初からはじめる」で始め直せる

| パス | 内容 |
| --- | --- |
| `worker/index.ts` | API（`/api/pairs`・`/api/pair`・`/api/pair/actions`）とアプリ本体の配信 |
| `migrations/` | D1 のテーブル定義 |
| `src/lib/store.tsx` | 端末側の同期（未送信キュー・定期取得） |
| `src/lib/api.ts` | API 呼び出しと合言葉の保存 |
| `src/lib/auth.ts` | LINE ログイン（LIFF） |
| `src/lib/ledger.ts` | 精算の計算（古い順の充当・自動相殺・差分） |

## 開発

Vite + React + TypeScript、Cloudflare Workers + D1。

```bash
npm install
npm test         # 会計ロジックのテスト
npm run build    # dist/ に出力し worker/static.gen.ts に埋め込む
npx wrangler d1 migrations apply futari-kaikei --local
npx wrangler dev # http://localhost:8787（API + ローカル D1）
```

`npm run dev`（Vite）だけでは API がないので、データ共有を試すときは `wrangler dev` を使います。

## Cloudflare で公開

公開中: https://futari-kaikei.takumi8438.workers.dev

```bash
npx wrangler login
npx wrangler d1 migrations apply futari-kaikei --remote   # テーブルを変えたときだけ
npm run deploy
```

アプリ本体（`dist/`）はビルド時に Worker に埋め込み、Worker から返します（静的アセットのアップロードを使わないので、API トークンだけでデプロイできます）。D1 データベースは `futari-kaikei`（APAC）。

## LINE ログイン

1. [LINE Developers](https://developers.line.biz/console/) でプロバイダーと **LINEログイン** チャネルを作る
2. チャネルの「LIFF」タブで LIFF アプリを追加
   - サイズ: Full / エンドポイントURL: `https://futari-kaikei.takumi8438.workers.dev`
   - Scope: `profile`（と `openid`）
3. 表示された LIFF ID を `.env.production` の `VITE_LIFF_ID` に入れて `npm run deploy`

- LIFF ID がないとき（`VITE_LIFF_ID= npm run build` など）はテスト用ログイン（アイコンなし）
- 招待リンクは `https://liff.line.me/<LIFF ID>?join=...` になり、LINE の中でそのまま開く
- 最初に参加したとき LINE の名前を使い、アイコンは開くたびに最新にする。参加済みの LINE アカウントなら別の端末でも自動で自分を選ぶ。2人とも埋まったペアに別の人は入れない

## 本番化に向けて（今後）

1. **招待**：LIFF の shareTargetPicker で友だちを選んで送る
2. **認証**：LIFF の ID トークンを Workers 側で検証する（今は合言葉を知っている端末ならアクセスできる）

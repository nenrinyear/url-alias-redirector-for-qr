# URL alias redirector for QR

印刷物のQRコードに使う固定URLから、後で変更できる公開先へ転送するCloudflare Workersアプリです。Hono・TypeScript・Wranglerを使用します。

初期状態では `https://kusb-qr.nenrin.me/56-reg-2_ig` を予約し、「ただいま準備中です」を表示します。公開先が決まったら設定を変更し、同じURLから307で転送できます。

## 開発環境

Node.js 24.21.0（更新時点の最新LTS）とpnpm 10.26.2を使用します。Voltaを使用する場合は、`package.json` で固定したNode.jsが自動的に選択されます。pnpmのバージョンは `packageManager` に固定しています。

pnpmのスクリプト実行でも24.21.0を使用するよう、`devEngines.runtime` に同じバージョンを指定しています。`pnpm install` が必要なランタイムを取得し、チェック・テスト・WranglerはそのNode.jsで実行されます。

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

開発サーバーは `127.0.0.1:8787` で起動します。ホスト名を照合するため、そのまま `http://localhost:8787/` にアクセスすると404になります。設定済みホストを指定して確認してください。

```sh
curl -i -H "Host: kusb-qr.nenrin.me" http://127.0.0.1:8787/56-reg-2_ig
curl -i -H "Host: kusb-qr.nenrin.me" http://127.0.0.1:8787/robots.txt
```

Windows PowerShellでは、`curl` の代わりに `curl.exe` を使用してください。

## URLの予約・転送先の変更

編集するファイルは **`src/redirects.ts`** です。管理画面やデータベースは不要で、変更後に再デプロイします。

予約時は `destination: null` にします。

```ts
{
  hostname: 'kusb-qr.nenrin.me',
  pathname: '/56-reg-2_ig',
  destination: null,
  note: '初期公開用のURL',
}
```

準備中ページの文章を変える場合は、予約設定に `message` を追加します。

```ts
message: {
  heading: 'ただいま準備中です',
  body: '公開日以降に、このQRコードからアクセスできます。',
},
```

見出しと本文はプレーンテキストで、本文の改行は表示に反映されます。`message` を省略すると既定の準備中ページが表示されます。転送先を設定している間も `message` は保存でき、`destination` を `null` に戻すと再び表示されます。

公開先が用意できたら、`hostname` と `pathname` を保ったまま `destination` を変更します。

```ts
{
  hostname: 'kusb-qr.nenrin.me',
  pathname: '/56-reg-2_ig',
  destination: 'https://example.com/published-page',
  note: '初期公開用のURL',
}
```

上記の `example.com` は説明用です。実際の公開先URLに置き換えてください。公開後の転送先変更も同じ手順です。公開を一時停止する場合は `null` に戻せます。

URLを増やす場合は、配列に設定を追加します。例えば次の設定で、`https://qr-url.nenrin.me/event-2027` を予約できます。

```ts
{
  hostname: 'qr-url.nenrin.me',
  pathname: '/event-2027',
  destination: null,
  note: 'イベント案内の印刷物',
}
```

`note` は管理用メモで、応答には出しません。新しいホストを使う場合はCloudflareのCustom Domainも追加してください。同じホスト内でパスだけ増やす場合は、Cloudflare側の設定追加は不要です。

## 応答仕様

| 条件 | 応答 |
| --- | --- |
| 設定済みのホスト名＋パスで、転送先が文字列 | `307 Temporary Redirect` と `Location` |
| 設定済みのホスト名＋パスで、転送先が `null` | `200` と日本語の準備中ページ |
| 未登録のホスト名・パス | `404` |
| 設定済みホストの `/robots.txt` | `200` とrobots.txt |
| `GET`・`HEAD`以外のメソッド | `405` と `Allow: GET, HEAD` |

- `HEAD` は `GET` と同じステータスとヘッダーを返し、本文を返しません。
- ホスト名は大文字小文字を区別しません。ポート番号は照合対象外です。
- パスはURLの `pathname` と完全一致で照合します。大文字小文字、末尾スラッシュ、パーセントエンコードの表記を区別します。
- `/` の登録はルートパス専用です。他のパスへは適用しません。ワイルドカードや前方一致は使用しません。
- 入ってきたクエリ文字列は照合にも転送にも使用しません。`?url=...` などで転送先を指定することはできません。
- 設定した転送先URLのクエリ文字列・フラグメントは保持します。転送先には絶対HTTP(S) URLを使用します。HTTPSを推奨します。
- 設定するパスにはクエリやフラグメントを含めず、日本語などはパーセントエンコードしてください。ブラウザー側の標準URL正規化後のパスで照合します。
- `/robots.txt` は予約パスです。転送設定に登録できません。
- 重複設定、不正なホスト・パス・転送先、認証情報付きURL、設定内の直接・間接転送ループは検証でエラーになります。外部サイトで発生する転送ループは検出対象外です。

## キャッシュと検索対策

すべてのアプリ応答に次のヘッダーを付けます。準備中・404・405・500の応答にも適用します。

```http
Cache-Control: no-store
X-Robots-Tag: noindex, nofollow
X-Content-Type-Options: nosniff
```

`cachePreparation: true` を指定したURLは、準備中の `200` だけを Workers Cache で5分間キャッシュします。ブラウザーには引き続き `Cache-Control: no-store` を返します。キャッシュはホストごとに分かれ、再デプロイすると新しいWorkerバージョンのキャッシュに切り替わります。転送の `307` には `no-store` が適用されます。転送先ページのキャッシュは転送先側で管理します。

`/robots.txt` の内容は次のとおりです。

```text
User-agent: *
Disallow:
```

検索エンジンが `noindex` ヘッダーを読めるように、巡回自体は許可します。`Disallow: /` は検索結果への掲載禁止を保証せず、`noindex` の読み取りも妨げるため使用していません。準備中HTMLにも `<meta name="robots" content="noindex, nofollow">` を入れています。

307転送元URLの完全な検索非掲載を保証するものではありません。転送先サイトの検索掲載設定は別管理です。

参考: [HTTP no-store仕様](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.5)、[Googleのnoindex仕様](https://developers.google.com/search/docs/crawling-indexing/block-indexing)、[リダイレクトと検索](https://developers.google.com/search/docs/crawling-indexing/301-redirects)

## 検証とビルド

```sh
pnpm run check
pnpm test
pnpm run verify
pnpm run build
```

- `check`: Workerとテスト・スクリプトの型チェック、現在の転送設定の検証。
- `test`: 独立した設定を使い、ホスト・パスの照合、307、転送先変更、HEAD、robots.txt、キャッシュ禁止、設定エラーを確認。
- `verify`: `check` と `test` を順に実行。
- `build`: `verify` 成功後、Wranglerのdry-runで設定を検証し、Workerを `dist/` にバンドル。Cloudflareへのデプロイは行いません。
- `build:ci`: ロックファイルを固定して依存をインストールし、`build` を実行。Workers Buildsのビルドコマンドです。
- `deploy`: ローカルからの公開用。`verify` 成功後、`deploy:ci` を実行。
- `deploy:ci`: Workers Buildsのビルド成功後に使うデプロイ専用コマンド。`wrangler deploy` がソースからバンドルして公開します。

テストには架空の転送先を使用します。本番の `src/redirects.ts` を変更しても、初期の準備中状態を前提にしたテストでデプロイが止まることはありません。

## Cloudflareへの公開

`nenrin.me` が利用するCloudflareアカウントの有効なゾーンであることが前提です。既存の同名DNSレコードとの競合は公開前に確認してください。

1. `pnpm exec wrangler login` で対象アカウントへログインします。
2. `pnpm run deploy` を実行します。型・設定チェックとテストに成功した後にデプロイします。
3. Cloudflare管理画面で **Workers & Pages → url-alias-redirector-for-qr → Settings → Domains & Routes → Add → Custom Domain** を開きます。
4. `kusb-qr.nenrin.me` を追加します。CloudflareがDNSレコードとTLS証明書を管理します。
5. 証明書の準備完了後、実際のHTTPS URLで準備中ページと `/robots.txt` を確認します。

サブドメインを増やすときは、転送設定を追加してデプロイし、同じWorkerへ新しいCustom Domainを追加します。任意のサブドメインを一括で受けるワイルドカード設定は不要です。

ドメインはCloudflare管理画面で管理します。Wranglerが管理画面の設定を上書きしないよう、`wrangler.jsonc` には `route`・`routes` を記載せず、`workers_dev: false` にしています。プレビューURLも無効です。

参考: [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)、[Wrangler設定](https://developers.cloudflare.com/workers/wrangler/configuration/)

## GitHub連携による自動デプロイ（Workers Builds）

Cloudflare管理画面の対象Workerで **Settings → Build** からGitHubリポジトリ `nenrinyear/url-alias-redirector-for-qr` を接続し、次の設定を指定します。

| 設定 | 値 |
| --- | --- |
| Worker名 | `url-alias-redirector-for-qr` |
| Production branch | `main` |
| Root directory | `/`（リポジトリ直下） |
| Build command | `pnpm run build:ci` |
| Deploy command | `pnpm run deploy:ci` |
| 非本番ブランチのビルド | 無効 |

**Build Variables and Secrets** に次のビルド用変数を設定します。Worker実行時の変数として追加する必要はありません。

| ビルド用変数 | 値 | 目的 |
| --- | --- | --- |
| `PNPM_VERSION` | `10.26.2` | ローカルと同じpnpmを使用 |
| `SKIP_DEPENDENCY_INSTALL` | `1` | 自動インストールを止め、`build:ci` の `pnpm install --frozen-lockfile` を使用 |

Node.jsはリポジトリ直下の `.node-version` により24.21.0を使用します。`NODE_VERSION` を管理画面で設定する場合も `24.21.0` に揃えてください。

`main` へのpushごとに、依存インストール → 型・設定チェック → テスト → Wranglerのdry-run → デプロイの順で実行します。ビルドが失敗した場合、デプロイコマンドは実行されません。CIのデプロイ段階ではチェック・テストを繰り返しません。

デプロイの認証はWorkers BuildsのAPI token設定を使用します。ビルド内で `wrangler login` を実行する必要はありません。Cloudflare管理画面のWorker名と `wrangler.jsonc` の `name` は一致させてください。

Git連携のビルド・デプロイコマンドはCloudflare管理画面で設定します。Wranglerの `build.command` に設定してもWorkers Buildsの設定にはなりません。

参考: [Workers Buildsの設定](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)、[ビルド環境とバージョン指定](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)

## Workers Logs

`wrangler.jsonc` でWorkers LogsとInvocation Logsを有効にしています。

```json
{
  "observability": {
    "logs": {
      "enabled": true,
      "invocation_logs": true
    }
  }
}
```

次回のデプロイで適用されます。デプロイ後、対象URLへアクセスしてから、Cloudflare管理画面の **Workers & Pages → url-alias-redirector-for-qr → Observability** でログを確認できます。呼び出しごとのリクエスト・レスポンス情報に加え、アプリ内の `console.error` も収集対象です。

サンプリング率は既定値の1（100%）を使用します。必要になったら `observability.logs.head_sampling_rate` で調整できます。

参考: [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)

## 入稿前の確認

- 印刷するURLは `https://` で作成する。
- 転送先が未完成でも、印刷するURLを設定に予約し、WorkerとCustom Domainを公開しておく。
- 実際に印刷するQRを読み取り、HTTPS接続と準備中表示、または307転送を確認する。
- 転送先を設定・変更した後は、`curl -I https://kusb-qr.nenrin.me/56-reg-2_ig` などで `307`、`Location`、`Cache-Control: no-store` を確認する。
- 印刷後はホスト名とパスを維持し、転送先だけを変更する。

QR画像の生成と、管理画面・データベースの実装は今回の範囲には含みません。

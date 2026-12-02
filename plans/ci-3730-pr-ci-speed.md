# PR の CI を速くする（#3730）

## 原因

PR の `Node.js CI` の所要時間は、大半が macOS ランナーの順番待ちだった（測定は #3730）。
macOS は同時実行数が少なく、PR 1 本が macOS を 2 セル使い、そのセルの半分ほどは
どの OS・Node でも答えが同じ lint / typecheck / build だった。

## 変更

`.github/workflows/pull_request.yaml`

- `lint_test`（OS × Node の 4 セルで全部を実行）を 3 ジョブに分ける。
  - `lint`: ubuntu × Node 24。`yarn lint`。
  - `checks`: ubuntu × Node 24。`typecheck`、各 check スクリプト、`yarn build`。
  - `test`: OS × Node のマトリクス。`build:hooks`、`build:mcp-broker`、`test:coverage`、`test:csrf-wiring`。
- `test` のマトリクスは PR では ubuntu × 24 / 26 と macOS × 24。push to main では macOS × 26 も足す
  （`include` を `fromJSON` でイベントごとに切り替える）。
- setup-node + yarn install + packages/dist キャッシュ + `build:packages` を
  `.github/actions/setup-workspace` に切り出し、`lint` / `checks` / `test` / `e2e` が同じものを使う。
  packages/dist のキャッシュキーが一か所になり、ジョブ間でずれる余地がなくなる（#2888）。
  キーの文字列は従来と同じなので、既存のキャッシュがそのまま当たる。

`.github/workflows/lint_test_windows.yaml`: 「lint_test と同期」のコメントを新ジョブ名に合わせる。

## 判断

- テストが `yarn build` から必要とするのは gitignore されたバンドル 2 つだけ
  （`test_provision` が dispatcher の存在を assert、broker バンドルは従来もテスト前に存在した）。
  `vite build` の出力（dist/client）を読むテストは無いので、`test` では実行しない。
- テストのシャード分割はしない。macOS のジョブ数が増え、待ちが悪化するため。
- 必須チェックは未設定なので、ジョブ名の変更で詰まる PR は無い。

## 確認

- actionlint が通る。
- 旧 `lint_test` の全ステップが新ジョブのどれかに含まれる（yaml を読んでコマンド集合を比較）。
- PR 上で `lint` / `checks` / `test` ×3 / `e2e` が緑になり、macOS セルが 1 つだけ起動すること。
- マージ後の main push で macOS × 26 が起動すること。

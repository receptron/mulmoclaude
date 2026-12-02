# Windows のテストをすべての PR で走らせる（#3733）

## 変更

- `.github/workflows/test_windows_pr.yaml` を追加。すべての PR（docs / plans / markdown だけのものを除く）で、
  Windows × Node 24 でテストだけを回す: `build:packages`（キャッシュあり）→ `build:hooks` → `build:mcp-broker`
  → `test:coverage` → `test:csrf-wiring`。
- キャッシュ（node_modules、puppeteer、packages/dist）のキーは `lint_test_windows.yaml` と同じにして、温まったキャッシュを共有する。
- `lint_test_windows.yaml` の冒頭コメントに、PR ではテストのみのジョブが別にあることを追記。

## 判断

- lint / typecheck / build はどの OS でも答えが同じなので、PR では ubuntu の結果に任せる（#3730）。
- Defender のリアルタイム監視は止めない。PR のジョブで止めると、PR が持ち込むコードを保護なしで実行することになる。
  止めないことで `yarn install` が EPERM で落ちるなら、別の手当てを考える（この PR の CI で確かめる）。
- `lint_test_windows.yaml` のパスで絞った `pull_request` トリガーは残す。外すかどうかは別に判断する。

## 確認

- actionlint が通る。
- この PR 自身の CI で `test (Windows, PR)` が緑になること（特に、Defender を止めない状態での `yarn install`）。

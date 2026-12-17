# ci: run e2e-live (no LLM) specs in a few grouped jobs (#3873)

## 背景

org は GitHub Free プランで、全ワークフロー合わせて同時実行は 20 ジョブ（macOS 5）。PR の push 1 回で約 39 ジョブが起動するため、
PR 全体の時間は実行より「枠の空き待ち」で決まっている（#3871 で、ジョブの実行時間は半分になったが待ちが 10〜27 分出た）。

`E2E Live (no LLM)` は spec ごとに 1 ジョブで 13 ジョブ。各ジョブのテスト本体は数十秒で、残り約 3 分は同じ準備の繰り返し。

## 変更

- マトリクスを spec ごと → 3 グループに。全 PR で回す方針は変えない。
- `scripts/ci/e2e-live-run-specs.sh`: グループ内の spec を順に実行。spec ごとに
  - 空の `HOME`（ワークスペース、ブラウザキー、`~/.mulmoclaude`、キャッシュはすべてその下）。ランナーの `.gitconfig` だけ写す。
  - 開発サーバーを `setsid` で起動し、終了時はプロセスグループごと止め、5173 / 3001 が空くのを待つ。
  - `PORT=3001` を明示し、前のサーバーが残っていたら別ポートへ逃げずに失敗させる。
  - 失敗しても残りの spec は続け、最後にまとめて失敗にする（従来の `fail-fast: false` と同じ）。
- 準備は `setup-workspace` に揃え、`build:packages` を共有キャッシュから取る。
- レポートとサーバーログはグループ単位でアップロード（中は spec ごとのサブディレクトリ / ファイル）。
- `test/scripts/test_e2eLiveGroups.ts`: すべての spec が、ちょうど 1 つのグループか除外リストのどちらかにあることを確認。

## 決定事項

- 各 spec の分離は「専用ジョブ（新しい VM）」から「専用 HOME + 専用サーバープロセス」へ変わる。ワークスペースとユーザー状態
  （ブラウザキー、`~/.mulmoclaude`、`~/.cache`）は spec ごと。チェックアウト配下（ビルド出力、`server/system/logs`）と
  `os.tmpdir()` は共有で、spec 側は nonce 付きのパスを使い、前の spec のログを読むテストは無い。
- グループはテスト時間で均した。各ジョブの所要は 準備 約 3 分 + spec ごと約 15 秒の再起動 + テスト本体。

## 確認

- `setsid` / `/dev/tcp` は Linux 前提でローカル (macOS) では動かせないため、この PR の CI が検証。全 spec が実行され
  （`::group::` ごとの Playwright の集計）、従来と同じ件数が pass / skip していることを見る。

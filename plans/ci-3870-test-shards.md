# ci: split the unit-test run and the e2e run across more parallel runners (#3870)

## 背景

PR CI の所要時間を決めているのはテストの実行そのもの。キャッシュとドキュメントのみの変更の省略は既に入っている。

- `test` ジョブ（ubuntu / macOS）と `test (Windows, PR)`: ルートの `tsx --test` がジョブの大半で、各ワークスペースのテストは一部。
- `e2e`: 2 分割済みだが、各分割の大半が `playwright test` の時間。

## 変更

1. `package.json`
   - `test:coverage:root` — ルートの `tsx --test --experimental-test-coverage <globs>`。
   - `test:workspaces` — `yarn workspaces run test`。
   - `test:coverage` は両者を順に呼ぶだけにする（Windows の push / 日次ジョブとローカル用に挙動は同じ）。
   - `test/scripts/test_testScriptGlobs.ts` は glob を `test:coverage:root` から読む。
2. `pull_request.yaml` の `test`: マトリクスに `shard` / `shards` を足す。ubuntu は 3 分割、macOS は 2 分割。
   `NODE_OPTIONS=--test-shard=<n>/<total>` で `test:coverage:root` を回し、`test:workspaces` と `test:csrf-wiring` は分割 1 だけで回す。
3. `test_windows_pr.yaml`: 同じ方法で 2 分割。
4. `pull_request.yaml` の `e2e`: 2 分割 → 4 分割。

## 決定事項

- **`--test-shard` はファイル一覧より前に置かないと無視される**。`yarn run <script> <args>` は末尾に足すので、
  そのまま渡すと全分割が全件を実行する（エラーにならない）。`NODE_OPTIONS` で渡せば位置に依存しない。
  Node 24 / 26 で分割の合計件数が全件と一致することを確認済み。テスト内から起動される `node` にも引き継がれるが、
  テストモード以外では無視される。
- `NODE_OPTIONS` を各ワークスペースのテストに渡すと、そちらも分割されてしまうため、ワークスペース側は別ステップで分割 1 のみ。
- macOS は混みやすいランナーなので 3 ではなく 2 分割に留める。
- カバレッジは各分割の部分集計になる。集計値を閾値や外部サービスで使っている箇所は無い。

## 見送り

- 変更箇所だけ回す（Turborepo / Nx）: Yarn v1 でタスクグラフの道具が無く、ビルドの組み立て直しになる。
- Merge Queue: 必須チェックの設定とリポ設定の変更が前提。

# feat: plugin add が GitHub の URL を受け付ける

Issue: #3769

## 方針

- `packages/core/src/runtime-plugins/installSource.ts` の `parseInstallSource` に URL の枝を足す。`github:` と `file:` の判定の後、npm 名の判定の前（npm 名は `://` を含み得ないので、これまで URL は必ず「npm 名ではない」で落ちていた。受理が増えるだけで、既存の入力の結果は変わらない）
- 受け付けるのは `https:` かつ host が `github.com` / `www.github.com`、port・資格情報なし。パスは
  - `/<owner>/<repo>`（`.git`・末尾 `/` 可）と `/releases/latest` → tag なし（最新 release）
  - `/releases/tag/<tag>` → その tag（`/` を含む tag、percent-encoding も）
- 組み立てた `owner/repo#tag` を既存の `parseGithub` に通し、owner / repo / tag の検査は `github:` と同一にする
- それ以外の URL は受け付ける形を示して断る
- query と fragment は無視。`..` などの dot segment は URL 自体がブラウザと同じく解決する（`x/../y` は tag `y`）。encode された `%2F..%2F` は復号後に `parseGithub` が断る
- 台帳の `source` は `sourceLabel` が `github:` 形に正規化するので変更なし
- ホスト側（MulmoClaude / MulmoTerminal の CLI・Settings）は URL を書き換えずに core へ渡すことを確認済み。Settings の入力欄の案内文の更新はこの PR に含めない

## テスト

`packages/core/test/runtime-plugins/test_install_source.ts`: 受け付ける形、断る形（別 host・http・port・資格情報・branch / file / issue / download のパス）、`github:` と同じ検査、エラー文、`file://` は file のまま

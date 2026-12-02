# docs: 用語を MulmoKit / Mulmo App に整理する

Issue: #3732

## 用語

| 用語 | 指すもの |
|---|---|
| MulmoKit | Mulmo App を作る道具一式。`gui-chat-protocol`（規格）、`create-mulmoclaude-plugin`（雛形）、`@mulmoclaude/core`（共有部品） |
| Mulmo App | gui-chat-protocol で作った一つひとつのアプリ。旧称「plugin」 |
| ホスト | Mulmo App を動かすもの（MulmoClaude / MulmoTerminal） |

## 方針

- 説明文だけを言い換える。識別子・パッケージ名・パス・API ルート・ファイル名は変えない
  （`@mulmoclaude/*-plugin`、`availablePlugins`、`PluginRegistration`、`/api/plugins/runtime/*`、`docs/plugin-*.md`）
- 「built-in plugin」→「built-in Mulmo App」、「runtime plugin」→「runtime Mulmo App」
- Claude Code の plugin（`/plugin install`、`<plugin>:<name>`、`enabledPlugins`）は別物なので触らない
- 各文書の冒頭か初出に、旧称が plugin でありコード上はその名前のままであることを一文で添える
  （読者がコードの `plugin` と文書の Mulmo App を結び付けられるように）

## 対象

1. `README.md` / `README.ja.md` — 概要の段落と文書一覧
2. `docs/plugin-development.md` — 用語の節を冒頭に追加し、本文を言い換え
3. `docs/developer.md` — 説明文を言い換え
4. `docs/plugin-runtime.md` — 説明文を言い換え
5. `packages/create-mulmoclaude-plugin/README.md` — 説明文を言い換え

## 確認

- 変更後の差分で、識別子・パス・コードブロックの中身が変わっていないこと
- 相対リンクとアンカー（`#plugin-development` など）が壊れていないこと
- `yarn format`（Prettier が md を整形する場合）

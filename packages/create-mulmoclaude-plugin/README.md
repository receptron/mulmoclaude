# create-mulmoclaude-plugin

Scaffold a new MulmoClaude runtime Mulmo App.

A Mulmo App is an app built on [`gui-chat-protocol`](https://www.npmjs.com/package/gui-chat-protocol) that the LLM calls as a tool and that answers with a GUI in the chat. Mulmo Apps used to be called plugins, which is why this package and the generated code still say `plugin`. This scaffold is part of MulmoKit, the toolkit for building them.

```bash
npx create-mulmoclaude-plugin my-plugin
# or
npx create-mulmoclaude-plugin @example/cool-plugin
```

Creates a directory in the current working directory with a runnable
counter sample Mulmo App: server-side `definePlugin` factory, `View.vue`
canvas component, app-local i18n, and the build / lint config the
in-tree reference Mulmo Apps (`bookmarks-plugin`, `accounting-plugin`)
use.

The output is a starting point — rename the tool, replace the counter
logic with whatever your Mulmo App actually does, ship.

## Output

```text
my-plugin/
  package.json           name set to your argument; peer-deps and scripts ready
  tsconfig.json
  vite.config.ts         two bundles: dist/index.js (server) + dist/vue.js (browser)
  eslint.config.mjs      extends gui-chat-protocol/eslint-preset
  .gitignore
  .github/workflows/
    release.yml          on a v* tag: build, npm pack, attach the .tgz to the release
  README.md              dev loop, publishing, and how users install it
  src/
    index.ts             definePlugin factory + sample handler
    definition.ts        TOOL_DEFINITION shared between server + browser
    vue.ts               browser entry: { toolDefinition, viewComponent }
    View.vue             canvas SFC using useRuntime() + dispatch + pubsub
    shims-vue.d.ts
    lang/
      en.ts ja.ts        translation tables
      index.ts           useT() composable reading runtime.locale
```

## Next steps after scaffolding

```bash
cd my-plugin
yarn install
yarn build
```

To develop against MulmoClaude, hand the Mulmo App's project dir to
the launcher with `--dev-plugin`:

```bash
# Terminal A — keep dist/ fresh on every save
cd my-plugin
yarn dev          # vite build --watch

# Terminal B — start mulmoclaude with the dev plugin loaded
mulmoclaude --dev-plugin /abs/path/to/my-plugin
# or, repeat for multiple
mulmoclaude --dev-plugin ./my-plugin --dev-plugin ../other-plugin
```

The Mulmo App appears in the runtime registry under its `package.json`
name with version `dev` and is served straight from your `dist/`. Edit
source → vite rebuilds → **the browser auto-reloads** to pick up the
new bundle.

Hard-fails fast on:
- Missing `dist/index.js` (run `yarn build` or `yarn dev` first).
- Name collision between the dev Mulmo App and an installed (published)
  one — both abs paths are logged so you can see what conflicted.

Server-side caveat: when you change `src/index.ts` (the `definePlugin`
factory), vite rebuilds `dist/index.js` and the browser reloads, but
Node's ESM cache holds the old server-side module. The mulmoclaude log
prints `dist/index.js changed — restart mulmoclaude to pick up
server-side changes` so you know to Ctrl+C and restart the launcher.
Pure browser-side edits (`View.vue`, CSS, lang/) hot-load without a
restart.

## Publishing

- **npm** — `npm publish --access public` (a scoped name needs
  `--access public` to be installable by others).
- **GitHub release** — from a GitHub repository holding the Mulmo App,
  push a tag matching `package.json`'s version
  (`git tag v0.1.0 && git push origin v0.1.0`). The generated
  `release.yml` builds, runs `npm pack`, and attaches that one `.tgz`
  to the tag's release. It builds from the committed lockfile and
  refuses a release that already holds a different `.tgz`. A host
  installs `github:<owner>/<repo>#<tag>`
  from exactly that asset (one `.tgz`, no more), so the workflow is
  what makes a GitHub-hosted Mulmo App installable.

Users install either into the workspace's Mulmo App ledger, which
MulmoClaude and MulmoTerminal share — see the generated README.

## Why a sample, not an empty Mulmo App

Every line of the counter sample exists because a Mulmo App author
needs to know *how* to do that thing. Boilerplate is fine if it
demonstrates the runtime API surface. The trade-off is a handful of
deletions when you're ready to write your real Mulmo App — small price
for not having to reverse-engineer the API on day one.

## Related projects

Published from the MulmoClaude monorepo by [Receptron](https://github.com/receptron).

- **[MulmoClaude](https://github.com/receptron/mulmoclaude)** — an open-source AI assistant platform that runs on your own computer. Claude Code as the engine, a personal wiki for long-term memory, schema-driven collections for your data, and chat that summons the right GUI (markdown, charts, forms, spreadsheets, wikis) for each task.
- **[MulmoTerminal](https://github.com/receptron/mulmoterminal)** — a terminal-first cockpit for running many AI coding agents in parallel. One roster showing every session's summary and PR status, tmux-backed session persistence, git-worktree isolation, one-click PRs, and mobile push with remote reply.
- **[MulmoTerminal manual](https://receptron.github.io/mulmoterminal/)** — setup, workflows, feature reference, configuration, mobile notifications, and alternative / local model providers. Available in English and Japanese.

## License

MIT

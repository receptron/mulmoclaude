# feat: the plugin scaffold attaches its package to GitHub releases, and its sample draws (#3698)

Part of receptron/mulmoterminal#3642 (PR4: tools for plugin authors).

## Problem

A plugin made with `create-mulmoclaude-plugin` could not get from scaffolded to installed and drawn
without the author working out three things alone:

1. `installRuntimePlugin` installs `github:<owner>/<repo>#<tag>` from the release's one `.tgz` asset,
   and nothing in the scaffold produced that asset.
2. Both hosts draw a result only when it has `data`; the counter returned `{ ok, counter }`, so no card
   appeared. Its View seeded from `selectedResult.counter`, but the host hands it the tool result,
   whose payload is `selectedResult.data`.
3. The CLI's success message and the generated README told the author to `yarn link` into the monorepo
   and edit `preset-list.ts`. `--dev-plugin` and the ledger install replaced both.

## Change

- `template.ts` gains `.github/workflows/release.yml`. On a `v*` tag push it installs from the
  committed lockfile (`npm ci` or `yarn install --frozen-lockfile`) and stops when there is none,
  builds, refuses a tag that is not `v` + `package.json`'s version, runs `npm pack`, and attaches
  that one `.tgz` to the tag's release, creating the release when the author has not. A release that
  already holds a different `.tgz` is refused, since a host installs from exactly one.
  Permissions: `contents: read` at the top, `contents: write` on the job only; checkout with
  `persist-credentials: false`. npm publishing stays manual: no token lives in the plugin's repo.
- The sample's handler answers `{ message, data: { counter } }` for every action: `message` is what
  the agent is told, `data` is what the card draws. The View reads `data` from both `selectedResult`
  and `dispatch` answers.
- The success message and the generated README describe the current paths: `--dev-plugin` for
  development; `npm publish --access public` (a scoped name needs it to be installable by others),
  or a tag push from a GitHub repository for a GitHub release; installing through the ledger
  (MulmoTerminal's `plugin add` / Settings; MulmoClaude's manual steps in `docs/plugin-runtime.md`).

## Decisions (the user's)

- All three in one PR: each is needed for "make it, publish it, install it" to work.
- The workflow only attaches the package; it does not publish to npm.
- `create-mulmoclaude-plugin` is not published to npm in this change.

## Test

- `test_template.ts`: the file list includes the workflow; the workflow triggers on `v*` tags, checks
  the tag against the version, packs and attaches, and declares least-privilege permissions; the
  handler returns `data`; the View reads `selectedResult.data`.
- `test_create.ts`: the generated tree includes the workflow; the success message no longer says
  `yarn link`.
- Manual: scaffold a plugin, `yarn install && yarn typecheck && yarn lint && yarn build && npm pack`,
  and confirm exactly one `.tgz` is produced.

# Changelog

Newest first. Each entry corresponds to a tagged release. Written in English.

## create-mulmoclaude-plugin@0.1.0 — 2026-12-01

First release on npm: `npx create-mulmoclaude-plugin <package-name>` writes a runtime plugin that MulmoClaude and MulmoTerminal both load.

- **The sample draws.** A counter tool that answers `{ message, data }` — `message` for the agent, `data` for the card — and a Vue View that reads `selectedResult.data`, calls the tool again through `useRuntime().dispatch`, and refreshes on `pubsub`. Persistent state in `files.data`, translations for en / ja, two bundles (`dist/index.js` for the server, `dist/vue.js` for the browser), strict TypeScript checked with `vue-tsc`, and the `gui-chat-protocol` ESLint preset. (#3698, PR #3699)
- **A release workflow.** `.github/workflows/release.yml`: on a `v*` tag it installs from the committed lockfile (stopping without one), builds, refuses a tag that does not match `package.json`'s version, runs `npm pack`, and attaches that one `.tgz` to the tag's release — the file `github:<owner>/<repo>#<tag>` installs from. A release that already holds a different `.tgz` is refused, and a failed asset listing stops the step. Least-privilege permissions; nothing is published to npm. (#3698, PR #3699)
- **Current next steps** in the success message and the generated README: `mulmoclaude --dev-plugin .` for development, `npm publish --access public` or a tag push to publish, and installing through the shared ledger (MulmoTerminal's `plugin add` / Settings). (#3698, PR #3699)

📦 **npm**: [`create-mulmoclaude-plugin@0.1.0`](https://www.npmjs.com/package/create-mulmoclaude-plugin/v/0.1.0)

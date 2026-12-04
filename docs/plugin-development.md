# Mulmo App Development

This is the consolidated reference for **creating** or **editing** a Mulmo App in MulmoClaude. Read this when you're about to touch `packages/plugins/<name>-plugin/` or `packages/mulmoclaude/src/plugins/<name>/`. For day-to-day work that doesn't touch a Mulmo App's surface, the load-bearing rules in [`CLAUDE.md`](../CLAUDE.md) are enough.

## Terminology

| Term | What it is |
|---|---|
| **MulmoKit** | The toolkit for building Mulmo Apps: [`gui-chat-protocol`](https://www.npmjs.com/package/gui-chat-protocol) (the protocol), [`create-mulmoclaude-plugin`](../packages/create-mulmoclaude-plugin/) (the scaffold) and `@mulmoclaude/core` (shared building blocks) |
| **Mulmo App** | One app built on gui-chat-protocol — a spreadsheet, a todo list, a chart, an accounting system. The LLM calls it as a tool and it answers with a GUI in the chat |
| **Host** | What runs Mulmo Apps: MulmoClaude, MulmoTerminal |

Mulmo Apps used to be called **plugins**, and the code still uses that name: package names (`@mulmoclaude/<name>-plugin`), directories (`packages/plugins/`, `src/plugins/`), identifiers (`PluginRegistration`, `availablePlugins`) and routes (`/api/plugins/runtime/*`) are unchanged. In these docs, "Mulmo App" and "plugin" mean the same thing. A **Claude Code plugin** (`/plugin install`) is unrelated.

Related docs:
- [`docs/developer.md`](developer.md) — full developer guide (envs / scripts / process map / workspace layout)
- [`docs/plugin-runtime.md`](plugin-runtime.md) — runtime / npm-package Mulmo App internals (the `/api/plugins/runtime/:pkg/*` dispatch surface, OAuth callback flow, role gating)
- [`CLAUDE.md`](../CLAUDE.md) — section "Package dependency direction" — the import-direction rule that applies to **every** code edit, Mulmo App or not (load-bearing across all sessions, not duplicated here)

There are two flavours of Mulmo App in this repo:

| Kind | Lives at | Distribution | Examples |
|---|---|---|---|
| **Built-in Mulmo App** | `packages/mulmoclaude/src/plugins/<name>/` | bundled into the host's Vite client + Express server | wiki, news, presentMulmoScript |
| **Runtime Mulmo App** | `packages/plugins/<name>-plugin/` | standalone `@mulmoclaude/<name>-plugin` npm package, dispatched via `/api/plugins/runtime/:pkg`, gated by roles | bookmarks, chart, collection, debug, edgar, email, form, html, markdown, recipe-book, spotify, todo, x |

**Default to a runtime Mulmo App** for per-feature integrations (Spotify / GitHub / Apple Music / weather / bookmarks / …). Built-in is appropriate only for surfaces deeply tied to the host shell (wiki, news, the `presentMulmoScript` canvas).

---

## Mulmo App vs host boundary (always apply)

Per-feature integrations live in `packages/plugins/<name>-plugin/`. Host code (`packages/mulmoclaude/server/`, `packages/mulmoclaude/src/plugins/`, `packages/mulmoclaude/src/config/`) only gets **generic infrastructure that benefits multiple Mulmo Apps** — never provider-specific code.

Examples of generic host infra:
- the `/api/plugins/runtime/:pkg/dispatch` route
- the asset-mount route
- the `/api/plugins/runtime/:pkg/oauth/callback` route (#1162)

A new "Spotify route" or "GitHub route" in `packages/mulmoclaude/server/api/routes/` is a smell — re-think whether the work belongs in the Mulmo App's package and whether the host's infra needs a *generic* extension instead.

---

## Built-in Mulmo App path

### A Mulmo App owns its identity

Each built-in Mulmo App declares its `toolName`, `apiRoutes`, `workspaceDirs`, and `staticChannels` in its own `packages/mulmoclaude/src/plugins/<name>/meta.ts`. Host aggregators (`API_ROUTES`, `TOOL_NAMES`, `WORKSPACE_DIRS`, `PUBSUB_CHANNELS`) auto-merge those contributions via `defineHostAggregate` — host code holds zero app-specific literals.

### The 6 app-local files + 3 host barrels

Adding a built-in Mulmo App touches:

**App-local (6 files under `packages/mulmoclaude/src/plugins/<name>/`):**

- `meta.ts` — `definePluginMeta({ toolName, apiRoutesKey?, apiRoutes?, workspaceDirs?, staticChannels? })`
- `definition.ts` — MCP `ToolDefinition`; derive `TOOL_NAME = META.toolName`, endpoint types from `typeof META.apiRoutes`
- `index.ts` — `PluginRegistration` (View / Preview wrapped via `wrapWithScope(scope, …)`, executor calls `pluginEndpoints<E>(scope)`)
- `View.vue` / `Preview.vue` — Vue surfaces; call `useRuntime()` from `gui-chat-protocol/vue` for the typed `endpoints` map

**Host barrels (3 files):**

- `packages/mulmoclaude/src/plugins/metas.ts` — append the META to `BUILT_IN_PLUGIN_METAS`
- `packages/mulmoclaude/src/plugins/index.ts` — append the registration to `BUILT_IN_PLUGINS`
- `packages/mulmoclaude/src/plugins/server.ts` — append `{ def, endpoint }` to `BUILT_IN_SERVER_BINDINGS` (skip for GUI-only Mulmo Apps like wiki)

**Optional endpoint surface:**

- `packages/mulmoclaude/server/api/routes/<name>.ts` — Express route handlers (only when the Mulmo App owns endpoints)
- `packages/mulmoclaude/src/main.ts` — entry in the host endpoint registry passed to `installHostContext({ endpoints })`

Adding to a Role's `availablePlugins` (`packages/mulmoclaude/src/config/roles.ts`) is separate — roles gate which Mulmo Apps each chat sees, independent of registration.

### Standalone routes + inline previews must scope

Standalone routes (`/todos`, `/calendar`, …) and inline file previews (`FileContentRenderer` rendering `data/todos/todos.json`) must wrap the Mulmo App's component with `<PluginScopedRoot pkg-name :endpoints>` so descendant `useRuntime()` calls resolve. The registry's `wrapWithScope` already covers chat-mounted variants.

---

## Runtime Mulmo App path

Use the scaffold:

```bash
npx create-mulmoclaude-plugin <name>
```

That stamps `packages/plugins/<name>-plugin/` with a working `package.json` + Vite + TypeScript config + ESLint config. From there, see [`docs/plugin-runtime.md`](plugin-runtime.md) for the dispatch / runtime protocol details.

### Make one with the agent (outside this repo)

A MulmoClaude user does not need this repository: the bundled skill `mc-mulmoclaude-plugin-create` (`packages/core/assets/skills-preset/`) builds a Mulmo App with them in their workspace. **Settings → Installed plugins → Make a plugin** activates the skill and starts a chat with it. The agent asks what the tool is for one question at a time, shows the spec for approval, scaffolds it with `npx create-mulmoclaude-plugin@latest` under `plugins/src/<name>`, builds it, packs it and installs it, then tries it from the next message — and again after every change. It publishes only when asked, and the user runs `npm publish`.

Installing: an agent running on this machine calls the MCP tool `installWorkspacePlugin` with the `.tgz`. An agent in the Docker sandbox does not have that tool, because the plugin's code runs in the server, outside the sandbox. It gives the user the `npx mulmoclaude plugin add <file>` command instead. MulmoTerminal has the same flow (`mulmoterminal-plugin-create`).

### Scaffold sync (`packages/create-mulmoclaude-plugin`)

The scaffold CLI embeds `package.json` + `vite.config.ts` + `tsconfig.json` + ESLint config as **string literals** in `packages/create-mulmoclaude-plugin/src/template.ts`. Newly-generated Mulmo Apps inherit those literals verbatim, so they DO NOT pick up version bumps you make to the in-tree ones.

**When you bump a build-toolchain dep** (`vite` / `typescript` / `vite-plugin-dts` / `@vitejs/plugin-vue` / `vue`) or change the build-config shape (e.g. dropping `rollupTypes: true` for a TS-major bump), apply the same change to `packages/create-mulmoclaude-plugin/src/template.ts` in the **same PR**:

1. Update the `PACKAGE_JSON` template's `devDependencies` caret ranges to match `packages/plugins/bookmarks-plugin/package.json` (the canonical reference).
2. If the build-config shape changed, mirror it into `VITE_CONFIG` (the multi-line string just below).
3. Run `yarn workspace create-mulmoclaude-plugin run build` to regenerate the CLI's own dist.
4. Optionally bump the CLI's own `version` and re-publish if external users will fetch via `npx`.

Step 1 is asserted by `packages/create-mulmoclaude-plugin/test/test_toolchain_sync.ts`: every `bookmarks-plugin` devDependency must appear in the template at the same range (`gui-chat-protocol` is exempt while the template stays on the 1.x protocol), so a bump or a new dep made on one side only turns `yarn test` red. Template-only devDependencies (the ESLint set) are allowed.

If you forget step 2, generated Mulmo Apps ship with stale toolchains and may hit the same issue you just fixed in the in-tree one (e.g. empty `.d.ts` from api-extractor + TS 6).

**The same applies to how strictly a Mulmo App is checked**, and that half is easier to miss because nothing about a generated one looks broken:

- `TSCONFIG` must carry `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`. `strict: true` does not include either, so a template with only `strict` hands every new Mulmo App a weaker checker than any in-tree one. It is byte-identical to `bookmarks-plugin/tsconfig.json` — diff against that.
- `PACKAGE_JSON`'s `typecheck` must be `vue-tsc`, not `tsc`, for as long as the template ships `src/View.vue`. `tsc` parses no `.vue` file whatsoever: it reports zero for a template and a `<script setup>` body that nobody checked, which reads exactly like a clean run (#2778).

Both are asserted by `packages/create-mulmoclaude-plugin/test/test_template.ts`, and the in-tree equivalents by `packages/mulmoclaude/test/config/test_packageStrictFlags.ts` — that one sweeps every `packages/**/tsconfig*.json` for the flags (after `extends` resolution) and every `.vue`-bearing package for `vue-tsc`.

---

## Build orchestration rules (Mulmo App subset)

The full overview is in [`CLAUDE.md`](../CLAUDE.md) under "Build orchestration". The Mulmo App-specific bits:

- **Runtime Mulmo App** workspace selection: lives at `packages/plugins/<name>-plugin/`, package name `@mulmoclaude/<name>-plugin`, has `scripts.build`. The build driver (`scripts/build-workspaces.mjs`) auto-discovers it from tier 4 — **no `package.json` edit needed**.
- **NEVER** name a package that is not a runtime Mulmo App `@mulmoclaude/foo-plugin` (e.g. a helper library). The build driver will try to run its `build` script in tier 4, after every consumer has already been built. Pick `@mulmoclaude/foo` / `@mulmoclaude/foo-helpers` / move it into `@mulmoclaude/core` instead.
- Workspaces that are neither a bridge nor a runtime Mulmo App (e.g. `@receptron/*`, `@mulmobridge/mock-server`) **MUST** be added to the explicit tier-1 / tier-2 enumeration in the root `package.json` — auto-discovery won't pick them up.

---

## Mulmo App-aware host aggregators

When adding a Mulmo App's `meta.ts`, its contributions auto-merge into these centralised constants — **never** edit the aggregator records directly for an app literal:

| Aggregator | Source of truth | Mulmo App contribution |
|---|---|---|
| `API_ROUTES` | `packages/mulmoclaude/src/config/apiRoutes.ts` | `META.apiRoutes` |
| `TOOL_NAMES` | `packages/mulmoclaude/src/config/toolNames.ts` | `META.toolName` |
| `WORKSPACE_DIRS` / `WORKSPACE_PATHS` | `packages/mulmoclaude/server/workspace/paths.ts` | `META.workspaceDirs` |
| `PUBSUB_CHANNELS` | `packages/mulmoclaude/src/config/pubsubChannels.ts` | `META.staticChannels` |

Edits to a Mulmo App's `meta.ts` propagate; collisions surface as boot-time diagnostics on the bell (first-write-wins semantics).

---

## Splitting a long `prompt` into an injected part and reference files

A tool definition's `prompt` is injected into the system prompt on every turn. When it is long, a definition may also declare:

```ts
export const TOOL_DEFINITION = {
  name: "presentThing",
  description: "…",
  prompt: FULL_TEXT, // unchanged: hosts that don't know the split inject this
  promptCompact: "When to use it, the must-follow rules. Read {{promptFilesDir}}/guide.md before the first call.",
  promptFiles: { "guide.md": GUIDE_MD }, // file name → CONTENT (import the .md as a string at build time)
};
```

- Keep `prompt` as the full text. A host that does not support the split, or that could not write the files, injects it unchanged — so adopting the split never breaks an older host.
- `promptFiles` carries file **contents**, not paths: the host writes them, so there is no package-root lookup to break under ESM/CJS or the runtime Mulmo App cache. Names are relative and `/`-separated; anything that could leave the directory is rejected.
- `{{promptFilesDir}}` is the only way to refer to the directory. Each host replaces it with the path **its agent** can read: MulmoClaude uses `config/helps/plugins/<package>/` (workspace-relative — the agent's cwd is the workspace natively and in Docker); MulmoTerminal, whose agent starts in a project directory, uses an absolute path. Never write a literal path.
- The directory is named after the npm package (`node_modules` layout), supplied by the host — a runtime Mulmo App's package name, or `packageName` on a built-in binding — so two packages can never share one.
- For a **Mulmo App**, MulmoClaude's MCP tool description still carries the full `prompt` (`description` + `prompt`), so a tool loaded via `ToolSearch` sees everything either way. A **host MCP tool** publishes only `definition.description`, so once its split applies the full guidance lives ONLY in the prompt file — keep every rule that must be followed without reading it (data loss, silently wrong writes) in `promptCompact`.
- Host MCP tools (`packages/mulmoclaude/server/agent/mcp-tools/`) take the same `promptCompact` / `promptFiles` fields plus `packageName` on the `McpTool` object (see `manageCollection`).
- Shared implementation: `@mulmoclaude/core/prompt-files` (`renderToolPrompt`, `syncPromptFiles`).

---

## When you need shared code across Mulmo Apps

You don't import from another Mulmo App (that's a peer-tier violation — see the dependency-direction rule in [`CLAUDE.md`](../CLAUDE.md)). Instead:

1. **Pull the shared code OUT of the Mulmo App into `@mulmoclaude/core`** under a new subpath (e.g. `@mulmoclaude/core/<feature>` + optionally `@mulmoclaude/core/<feature>/server`).
2. Both Mulmo Apps (and any consumer) import from core.

The canonical example is [`plans/done/refactor-shared-core.md`](../plans/done/refactor-shared-core.md): `isSafeActionTemplatePath` / `discoverCollections` / `whenMatches` used to live inside `@mulmoclaude/collection-plugin`. The skill-bridge and collection-watchers services needed them, so they reached uphill into the Mulmo App — a violation that forced a `tier 3 → 4 → 3` build-order shuffle and a `--first=notifier` flag (PR #1789). PR #1795 extracted the engine into `@mulmoclaude/core/collection/server`; everyone now consumes from core and the build order is irrelevant.

---

## Quick checklist when creating a runtime Mulmo App

1. `npx create-mulmoclaude-plugin <name>` from the repo root.
2. Implement the Mulmo App's MCP tool + Vue View / Preview inside `packages/plugins/<name>-plugin/`.
3. If you need shared infra: import from `@mulmoclaude/core/<subpath>` — DO NOT import from another `*-plugin`.
4. Add to a role's `availablePlugins` in `packages/mulmoclaude/src/config/roles.ts` if you want it gated to a specific role.
5. Mark it `"mulmoclaude": { "loader": true }` in its `package.json`. `yarn check:loader-imports` (CI, after the build) then fails if its built View imports anything the host's import map in `index.html` does not provide, or its server side (`dist/index.js`, its chunks, and any literal `require()`) loads anything but Node's built-ins (#3275). A plugin installed from the ledger is unpacked under the workspace's `plugins/.cache/` with no `node_modules` above it, and the browser loads its View by itself, so any other bare import works in `yarn dev` and breaks only for someone who installed the plugin. Bundle such a module into the plugin instead of leaving it external. A plugin that is only ever a preset, loaded from `node_modules` (`google`, `email`), is also marked `"presetOnly": true`: its server side may import packages, and installed from the ledger it fails to load.
6. Put `noBundledPeers()` (from `scripts/lib/noBundledPeers.ts`) first in its `vite.config.ts` `plugins` list; `test_bundledPeers.ts` fails for a plugin config without it. The build then fails when it bundles a **required** peer, which the consumer provides, so a bundled copy is a second instance (#3275). Leave such a peer external. If the plugin must inline it, as a ledger plugin inlines `zod`, mark the peer optional in `peerDependenciesMeta`, or name it in `noBundledPeers({ bundled: [...] })` with the reason beside it. Stylesheets are not checked.
7. `yarn build:packages` confirms tier 4 auto-discovers your new workspace.
8. Smoke-test: `yarn dev`, switch to the role, dispatch the tool from the chat.

## Quick checklist when creating a built-in Mulmo App

1. Use an existing built-in (`packages/mulmoclaude/src/plugins/wiki/` or `src/plugins/news/`) as a template — copy the 4 app-local files (`meta.ts` / `definition.ts` / `index.ts` / `View.vue` + `Preview.vue` if any).
2. Append to the 3 host barrels: `packages/mulmoclaude/src/plugins/metas.ts`, `packages/mulmoclaude/src/plugins/index.ts`, `packages/mulmoclaude/src/plugins/server.ts`.
3. If the Mulmo App owns endpoints, add `packages/mulmoclaude/server/api/routes/<name>.ts` and wire it from `packages/mulmoclaude/src/main.ts`'s endpoint registry.
4. `yarn typecheck:vue` confirms the META → aggregator merge typechecks.
5. Add to a role's `availablePlugins` if role-gated.

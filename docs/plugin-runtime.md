# Runtime Mulmo Apps

Workspace-installed and repo-shipped Mulmo Apps (gui-chat-protocol plugins; see [Terminology](plugin-development.md#terminology)) that load at server boot without being part of the build-time bundle. Tracks issue [#1043](https://github.com/receptron/mulmoclaude/issues/1043) C-2.

A runtime Mulmo App is a published npm package that exports a `gui-chat-protocol` `ToolPlugin`: an MCP `TOOL_DEFINITION`, a server-side `execute()` handler, and Vue components (`viewComponent` for the canvas, `previewComponent` for the message preview). The Mulmo App's tarball lives in the workspace (or under `node_modules/` for presets); the boot loader extracts and registers it with the runtime registry, then the frontend dynamic-imports the View when the LLM calls the tool.

There are **two sources** of runtime Mulmo Apps, both feeding the same registry:

| Source             | Where it lives                                                                                                                                                                                     | Who controls it  | Use case                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------ |
| **Preset**         | `node_modules/<pkg>/`, listed in [`packages/mulmoclaude/server/plugins/preset-list.ts`](../packages/mulmoclaude/server/plugins/preset-list.ts) (kept under `packages/mulmoclaude/server/` so it's available at runtime in Docker, where `config/` is not mounted) | repo / committer | First-launch UX. Mulmo Apps that ship with mulmoclaude.   |
| **User-installed** | `~/mulmoclaude/plugins/<pkg>.tgz`, listed in `~/mulmoclaude/plugins/plugins.json`                                                                                                                  | end user         | Per-workspace extensions the user installs themselves. |

`PRESET_PLUGINS` is currently empty — the framework is in place but no preset ships by default. Past attempts to preset `@gui-chat-plugin/weather` produced "name collides with already-loaded runtime plugin" warnings on every boot for users who had also installed it via the workspace ledger; until that double-source state is handled cleanly, presets stay empty and `@gui-chat-plugin/weather` is just one of the packages a user can install themselves.

On tool-name collision the preset wins (loaded first). Static built-in MCP tools win over both.

## User scenarios

### Scenario 1: user installs a Mulmo App (walkthrough with `@gui-chat-plugin/weather`)

[`@gui-chat-plugin/weather`](https://www.npmjs.com/package/@gui-chat-plugin/weather) is a good first Mulmo App to install — it exports `fetchWeather` (Japan Meteorological Agency, free public API, no key required) and ships both the server-side handler and a Vue View, so it exercises the whole runtime pipeline (MCP dispatch + canvas render).

Install it with the launcher's `plugin` command. The install itself is core's `installRuntimePlugin` (see [Installing from code](#installing-from-code)) — the same call MulmoTerminal's `plugin` command makes, so both apps write the shared ledger the same way:

```bash
npx mulmoclaude plugin add @gui-chat-plugin/weather
```

It prints the ledger it edits, fetches the package, checks it, shows what it is about to install, and asks. An npm package is checked against the registry's integrity hash, and a GitHub release asset against the sha256 digest GitHub recorded for it (an older asset with none is accepted); a package file on disk has no hash to check against. Nothing from the package runs at install time.

- **Sources**: an npm name (`@scope/name`, `name@1.2.0`, `name@next`), a GitHub release (`github:<owner>/<repo>[#<tag>]`, the release's one `.tgz` asset — or the URL a browser shows for it, `https://github.com/<owner>/<repo>` for the latest release or `…/releases/tag/<tag>`), or a package file on disk (`./name-1.2.0.tgz`, `npm pack`'s output, read relative to where you run the command). Anything that starts like a path (`./`, `../`, `/`, a drive letter) or with `file:` is read from disk, and a folder given that way is refused: run `npm pack` in it and add the `.tgz`. A bare name such as `my-plugin` is always an npm name, even when a folder of that name is here.
- **Workspace**: `MULMOCLAUDE_WORKSPACE_PATH` (from the shell, then `.env` in the folder you run it from), else `~/mulmoclaude` — the rule MulmoClaude itself starts with. A relative value is read against the folder you run it from, and the launcher hands the server that same absolute path. A variable set in the shell wins over `.env` even when it is empty, and an empty value means `~/mulmoclaude`; the first line the command prints is the ledger it edits.
- **`--yes`** skips the question; without a terminal and without `--yes` the command refuses before downloading anything.
- **Private GitHub repository**: set `GITHUB_TOKEN` to a token that can read it. Only GitHub's API receives it.
- `npx mulmoclaude plugin list` shows the ledger; `npx mulmoclaude plugin remove @gui-chat-plugin/weather` takes the entry out and leaves the files and the plugin's data in place.

The same install is in **Settings → Installed plugins**: type a source, **Check** shows what would be installed (nothing is written yet), and **Install** installs exactly that — if the package or the ledger changed since Check, it is refused and you check again. It lists the ledger with the tool each entry offers, and removes entries. A package file on disk is installed only from the terminal (`npx mulmoclaude plugin add ./x.tgz`), since a page must not be able to read arbitrary paths. The server reads `GITHUB_TOKEN` when it starts.

Editing `plugins/plugins.json` by hand still works and is a supported recovery path, but it skips every check above.

**No restart.** A running server watches `plugins/` and reads the ledger again a moment after any change: from the command, from Settings, from MulmoTerminal on the same workspace, or a hand edit (#3703). Its log shows:

```text
[plugins/runtime] reloaded the installed plugins before=[] after=["@gui-chat-plugin/weather"]
```

- **From the next message.** The MCP server is started per turn and reads the ledger itself, so the next message sees the new tool; a turn already running keeps the tool list it started with. Calls are routed by package name, so a plugin upgraded in place answers a running turn's calls with its new version.
- **Every role.** A plugin installed into the ledger is offered to every role, without listing it in the role's `availablePlugins`. Presets and dev plugins still need that, even one sharing a package name with a ledger entry: what counts is where the plugin was loaded from.
- **The card.** An open page loads a newly installed plugin's View by itself, swaps it when the plugin is reinstalled (even the same version with new contents: the asset URL carries the package's sha256 as `@<contentKey>`), and drops it when the plugin is removed. It syncs on `installed-plugins:changed` and on every reconnect.
- **Removing.** A removed plugin is no longer offered from the next message; a turn already running still lists it and can still call it. Its server-side setup is not undone until a restart — a task or subscription it registered keeps running — because a loaded module cannot be unloaded.
- An unchanged plugin is not set up again on a reload: it is remembered by its unpacked folder, which is named after the package file's hash.

At start the boot log shows the same set:

```text
[plugins/runtime] loaded requested=1 succeeded=1
[plugins/runtime] registered runtime plugins presets=0 userInstalled=1 registered=1 collisions=0
```

Then in the browser:

1. Open a chat session at [http://localhost:5173](http://localhost:5173).
2. Send "東京の天気おしえて".
3. The LLM calls `fetchWeather`; the canvas renders the weather View (⛅ + Tailwind styling) with the JMA forecast for Tokyo.

Substitute any other `gui-chat-protocol`-shaped package the same way — the steps above are not weather-specific.

### Scenario 1b: user makes their own Mulmo App with the agent

**Settings → Installed plugins → Make a plugin** activates the bundled skill `mc-mulmoclaude-plugin-create` and starts a chat with it. The source goes in the workspace under `plugins/src/<name>`. The ledger watcher reacts only to `plugins.json` and to `.tgz` files directly under `plugins/`, so building there does not trigger a reload. Each build is packed and installed like Scenario 1:

- an agent running on this machine calls the MCP tool `installWorkspacePlugin({ path })` with the `.tgz`. The path is relative to the workspace or absolute, and must be inside it; the install is the same core call as the command;
- an agent in the Docker sandbox is not offered that tool, and the server refuses it there. The plugin runs in the server, so installing it from the sandbox would be a way out. The skill gives the user `npx mulmoclaude plugin add <file>` to run instead.

See [plugin-development.md](plugin-development.md#make-one-with-the-agent-outside-this-repo).

### Scenario 2: mix preset + user-installed

Both sources merge into the same registry. The user-installed Mulmo App sees presets and vice versa; on collision the preset wins. (Currently no presets ship — see the table above — so the practical layout is "user-installed only".)

### Scenario 3: collisions

There are three flavours of collision and the behaviour differs by source:

1. **Runtime Mulmo App name collides with a manifest-listed GUI Mulmo App or a pure MCP tool** (everything fed into `MCP_PLUGIN_NAMES` plus `mcpToolDefs` keys: `notify`, `readXPost`, `searchX`, plus the manifest entries in [`packages/mulmoclaude/src/plugins/server.ts`](../packages/mulmoclaude/src/plugins/server.ts)). The runtime loader **rejects** the entry at registration time. The boot log records this:

   ```text
   [plugins/registry] skipping runtime plugin — name collides with static tool plugin=@x/notify-clone tool=notify
   ```

2. **Runtime Mulmo App name collides with a build-time-bundled GUI Mulmo App that is NOT in the manifest** (the legacy entries in [`packages/mulmoclaude/src/tools/index.ts`](../packages/mulmoclaude/src/tools/index.ts) under keys like `"text-response"`, `manageScheduler`, etc. that aren't agent-callable). The runtime loader does NOT see these names; it accepts the runtime entry. The frontend's `getPlugin(name)` lookup checks the static map first, so the build-time entry shadows the runtime one for rendering. The runtime entry is still listed by `getAllPluginNames()` and visible to MCP, so this state is best avoided — use a different `TOOL_DEFINITION.name` for runtime Mulmo Apps.

3. **Runtime-vs-runtime collision** (preset and user-installed both register the same `TOOL_DEFINITION.name`, or two user-installed Mulmo Apps do). First-loaded wins; presets are loaded before user-installed, so a preset always wins. The skipped entry is logged with `reason=runtime`.

Future work (out of scope for this PR): reject case 2 at registration time too, by feeding the static-map keys into `MCP_PLUGIN_NAMES`-equivalent collision sets server-side.

## Test scenarios

### Manual smoke (user-installed Mulmo App)

Install `@gui-chat-plugin/weather` (or any other `gui-chat-protocol`-shaped Mulmo App) into the workspace ledger first — see _Scenario 1_ above — then:

```bash
yarn install
yarn dev
```

Expected boot log (with weather installed in the ledger):

```text
[plugins/runtime] loaded requested=1 succeeded=1
[plugins/runtime] registered runtime plugins presets=0 userInstalled=1 registered=1 collisions=0
```

Then in the browser at [http://localhost:5173](http://localhost:5173):

1. Open a chat session.
2. Send "東京の天気おしえて".
3. Verify the canvas renders the weather View with current Tokyo weather.

If the View does not render, check devtools Network for the dynamic-import of `/api/plugins/runtime/%40gui-chat-plugin%2Fweather/<version>/dist/vue.js` (should be 200) and `/dist/style.css`.

### Manual: encoded traversal is blocked

```bash
TOKEN=$(cat ~/mulmoclaude/.session-token)
curl -s -o /dev/null -w '%{http_code}\n' -H "Origin: http://localhost:5173" \
  "http://localhost:3001/api/plugins/runtime/%2E%2E%2F%2E%2E%2Fetc/passwd/dist/index.js"
# expect: 404
```

The asset endpoint is unauthenticated (browsers can't attach `Authorization` to a `<script type="module">` fetch). The trust boundary is the runtime registry: only `(pkg, version)` pairs the server registered itself can resolve. An attacker-controlled URL never reaches `path.join` with a server-controlled root.

### Automated: Playwright end-to-end (browser side)

```bash
yarn dev          # server + vite must be up
npx tsx scripts/verify-phase-c.mts
```

Asserts:

- `/api/plugins/runtime/list` returns the preset (and any user-installed) entries.
- Each Mulmo App's `dist/vue.js` and `dist/style.css` fetch as 200.
- Dynamic-importing `dist/vue.js` resolves the bare `import "vue"` (via importmap) to the host's Vue instance — `HostVue === PluginVue`.
- The Mulmo App module exports a `viewComponent` and a `previewComponent` that the runtime registry can index.

### Automated: server-side unit tests

```bash
npx tsx --test packages/mulmoclaude/test/plugins/test_preset_loader.ts
npx tsx --test packages/mulmoclaude/test/plugins/test_runtime_loader.ts
npx tsx --test packages/mulmoclaude/test/plugins/test_runtime_registry.ts
npx tsx --test packages/mulmoclaude/test/api/routes/test_runtimePluginRoot.ts
```

Cover:

- `loadPresetPlugins` reads every entry from `packages/mulmoclaude/server/plugins/preset-list.ts`, resolves it against `node_modules/<pkg>/`, and produces `RuntimePlugin` records with non-empty version + valid `TOOL_DEFINITION`.
- `loadPluginFromCacheDir` (used by both loader paths) handles missing `package.json`, malformed JSON, missing `TOOL_DEFINITION`, wrong shape, missing entry file, and the legacy `main` fallback.
- `registerRuntimePlugins` enforces the collision policy: static names win, runtime first-loaded wins on intra-runtime collision, repeated registration replaces the set.
- `pluginAssetScope` gives the verified scope a registered Mulmo App's assets are served from: a Mulmo App installed into the workspace is anchored at the workspace, so a cache folder replaced by a link out is refused; a preset at its own realpath. Encoded `../` in either segment never matches a registered name.

### Automated: Docker MCP smoke

```bash
npx tsx --test packages/mulmoclaude/test/agent/test_mcp_docker_smoke.ts
```

Verifies the MCP child process boots inside the Docker sandbox (the runtime loader runs in a `runtimeReady` Promise instead of top-level await because the container's tsx output target is cjs).

## Installing from code

`@mulmoclaude/core/runtime-plugins` writes the ledger the same way for every host:

```ts
import { installRuntimePlugin, uninstallRuntimePlugin } from "@mulmoclaude/core/runtime-plugins";

const result = await installRuntimePlugin("@gui-chat-plugin/weather@2.1.0", {
  paths: { pluginsDir: "<workspace>/plugins", ledgerPath: "<workspace>/plugins/plugins.json" },
  fetch,
  githubToken: process.env.GITHUB_TOKEN, // optional: rate limits and private repositories
  confirm: async (plan) => askTheUser(plan), // name, version, source, tgz, and the entry it replaces
});
// result.status: "installed" | "cancelled" | "failed"
```

- The source is `<npm name>[@<exact version or dist-tag>]`, `github:<owner>/<repo>[#<tag>]`, or `file:<absolute path>.tgz`. A `https://github.com/` (or `www.github.com`) URL is read as the `github:` source it names: the repository itself or `…/releases/latest` as the latest release, `…/releases/tag/<tag>` as that tag; any other URL — another host, `http:`, a port other than the https default, credentials, a branch or file path, an empty segment or an encoded `#` or `/` inside the owner or repo — is refused with the shapes that are accepted, and the ledger records the `github:` form as for any GitHub install (a package file already on disk, such as `npm pack`'s output). A version range is refused. A `file:` path must be absolute — core has no working directory, so the host resolves a relative one — and a folder is not accepted, since packing it would run its lifecycle scripts.
- npm: the tarball is checked against the registry's `dist.integrity` (its strongest of sha512 / sha384 / sha256; sha1 is not accepted). GitHub: the release must carry exactly one `.tgz` asset, and when GitHub recorded a `sha256:` digest for it the bytes must match (an older asset with no digest is accepted). The registry and API bases must be https. A file: it is opened once and read from that handle, never fetched, under the same size cap and deadline as a download; something that is not a regular file (a directory, a FIFO) is refused without waiting on it.
- The package is unpacked into a temporary folder beside `plugins/` and its `package.json` read — an npm name, an exact semver version, a server entry that exists. A package holding a symlink that leads outside it is refused. For npm the name and version must be the ones asked for; for GitHub and a file, the package's own `package.json` decides. **None of the Mulmo App's code runs at install**; the host loads it at its next start, where a tool-name collision is refused as before, and where an entry whose realpath leaves its unpacked folder is skipped.
- After `confirm` returns true, the tgz is written into `plugins/` under `npm pack`'s file name plus a short hash of its bytes (`scope-name-1.2.3-0123456789ab.tgz`), so a file an existing entry points at is never overwritten, and the entry goes into the ledger with `source` (`npm:<name>@<version>` / `github:<owner>/<repo>#<tag>` / `file:<path>`). A file's bytes are copied, so the entry does not depend on the original staying where it was. An entry of the same name takes the first such entry's place and any duplicates are dropped; every other value in the ledger — including entries the parser skips — is kept. A ledger that is not a JSON array is refused, not overwritten. If the ledger write fails, the new file is removed again.
- Every ledger edit — the install's write and an uninstall — holds a lock file beside the ledger (`plugins.json.lock`, created exclusively), so MulmoClaude's server, its `plugin` command and MulmoTerminal on one workspace edit it one at a time. The install's write reads the ledger again under the lock rather than writing back the copy it read before downloading, so an entry another writer added or removed meanwhile is kept as they left it; if the entry this install replaces is no longer the one the plan showed, the install fails without writing. A writer waits up to `LEDGER_LOCK_WAIT_MS` for the lock and then fails. Nothing removes another writer's lock automatically — a takeover cannot be made safe with files alone, and an edit holds the lock for milliseconds — so a lock left behind means a writer crashed mid-edit; when the pid recorded in it is not running, the error names the file to remove. Hosts that edit the ledger themselves can use `withLedgerLock`.
- Each entry unpacks to `plugins/.cache/<name>/<version>/<content key>/`, the full sha256 of the package file's bytes, in hex. The file is read once at load, from one handle and to at most the same 50 MiB as a download, and those same bytes are hashed and unpacked. They are unpacked into a unique sibling folder and renamed into place, so two hosts on one workspace never see each other's partial tree; when both unpack the same key, the first complete folder is kept, and a folder at the destination is never removed. Different bytes of one version — a same-version reinstall, two ledger paths sharing a basename, or a file replaced in place by hand — unpack to different folders, so their server entries import from different `file://` URLs. A host that reloads the ledger while running is not handed the server module it imported before. The browser View's URL is built by the host from the name and version (`assetBase`); MulmoClaude and MulmoTerminal add the content key to its path (`@<contentKey>`), so different bytes of one version are a different URL to an open page. Install never deletes a folder a running host may still be serving from. A replaced version's old folder stays on disk, as an uninstalled Mulmo App's does. A cache in the older `<name>/<version>/` layout is no longer read; the next start unpacks the entry once into the new folder.
- Downloads have a deadline covering the whole transfer (a fetch that never answers included) and a size cap enforced while reading; a package must also expand to at most 256 MiB, measured while it is inflated and before anything is unpacked.
- `uninstallRuntimePlugin(name, paths)` removes the entry and leaves the tgz, the cache and the Mulmo App's data.

## How to add a preset

1. Add the package as a dep:

   ```bash
   yarn add @some-org/some-plugin
   ```

2. Append an entry to [`packages/mulmoclaude/server/plugins/preset-list.ts`](../packages/mulmoclaude/server/plugins/preset-list.ts):

   ```ts
   export const PRESET_PLUGINS: readonly PresetPlugin[] = [{ packageName: "@gui-chat-plugin/weather" }, { packageName: "@some-org/some-plugin" }];
   ```

3. Restart the server.

The Mulmo App's tool name must NOT collide with any static MCP tool or any other runtime Mulmo App (the registration log will reject collisions).

A preset is loaded from `node_modules`, so its server side can import packages. A ledger install is unpacked under `plugins/.cache/` with no `node_modules` above it. The server, which runs the plugin, imports it there with no resolver hook, so only Node's built-ins resolve. The sandbox's MCP child has a fallback for scoped packages, but a plugin the server cannot load is not offered anyway. A preset whose server side imports packages therefore cannot be installed from the ledger. It is marked `"mulmoclaude": { "loader": true, "presetOnly": true }`, which `yarn check:loader-imports` reads (#3275); `google` and `email` are. `plugin add` still accepts one; it then fails to load, with `Cannot find package …` in the server log.

## How to write a Mulmo App

There are two supported Mulmo App shapes. **For new Mulmo Apps prefer the factory shape** — it gives the Mulmo App a scoped `runtime` with `pubsub` / `files` / `log` / `fetch` / `notify` and lets the host enforce per-app namespaces. The legacy shape stays supported so existing `@gui-chat-plugin/*` packages keep working without changes.

### Factory shape (recommended, requires `gui-chat-protocol@^0.3`)

```ts
// src/index.ts — server side
import { definePlugin } from "gui-chat-protocol";
import { z } from "zod";

const Args = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("save"), payload: z.unknown() }),
  z.object({ kind: z.literal("load") }),
]);

export default definePlugin(({ pubsub, files, log }) => ({
  TOOL_DEFINITION: {
    type: "function",
    name: "myTool",
    description: "…",
    parameters: { type: "object", properties: { /* … */ }, required: ["kind"] },
  },
  async myTool(rawArgs: unknown) {
    const args = Args.parse(rawArgs);
    switch (args.kind) {
      case "save": {
        await files.data.write("state.json", JSON.stringify(args.payload));
        pubsub.publish("changed", {});
        log.info("state saved");
        return { ok: true };
      }
      case "load":
        return { ok: true, state: (await files.data.exists("state.json"))
          ? JSON.parse(await files.data.read("state.json"))
          : null };
      default: {
        const exhaustive: never = args;
        throw new Error(`unknown kind: ${JSON.stringify(exhaustive)}`);
      }
    }
  },
}));
```

```vue
<!-- src/View.vue — browser side -->
<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useRuntime } from "gui-chat-protocol/vue";

const { pubsub, openUrl, locale } = useRuntime();

const items = ref<{ id: string; url: string }[]>([]);

let unsub: (() => void) | undefined;
onMounted(() => {
  unsub = pubsub.subscribe("changed", () => { /* refetch */ });
});
onUnmounted(() => unsub?.());
</script>
```

> **`<script setup>` ref-unwrap gotcha**: top-level refs (including any `ComputedRef` you return from a composable like `useT()`) are **auto-unwrapped** in the template. Write `{{ t.title }}`, never `{{ t.value.title }}` — the latter compiles to `unref(t).value.title` (double unwrap = `undefined.value.title` at runtime).

The `setup` function passed to `definePlugin` runs **once** at Mulmo App load. Destructure the runtime in the closure and reference `pubsub` / `files` / etc. as bare names from inside handlers — no `context.` threading per call. The setup must NOT do real I/O (`await files.data.read(...)` etc.) at top level; only define handlers that do I/O when called.

The factory pattern's per-app scoping (closure over `pkgName`) is what makes the namespace enforcement structural rather than convention-based — the Mulmo App literally cannot spell another Mulmo App's pubsub channel or write into another Mulmo App's data dir through the API.

### Legacy shape (`@gui-chat-plugin/weather` and friends)

```ts
// src/index.ts
export const TOOL_DEFINITION = { type: "function", name: "fetchWeather", description: "…", parameters: { /* … */ } };
export async function fetchWeather(_context: unknown, args: { city: string }) { /* … */ }
```

The package's `dist/index.js` is what the server dynamic-imports for `TOOL_DEFINITION`; `dist/vue.js` is what the browser dynamic-imports for the components. Both must be pre-bundled (no bare imports beyond `vue` and `gui-chat-protocol*`, which the host resolves via importmap / its own `node_modules`). Under `npx mulmoclaude` the server runs on plain `node`, not `tsx`: `dist/index.js` must be loadable as-is, so every relative import names its file (`./x.js`, never `./x`) and a JSON import carries `with { type: "json" }`.

### Reference Mulmo App

[`packages/plugins/bookmarks-plugin/`](../packages/plugins/bookmarks-plugin/) is a small (~70-line server / ~50-line View) reference Mulmo App built on the factory shape. It exercises every API surface — pubsub publish + subscribe, `files.data` for the bookmarks JSON, `files.config` for sort prefs, locale-aware view text, Zod-discriminated args with exhaustive switch. Read this before writing your first Mulmo App.

### OAuth-using Mulmo Apps (`@mulmoclaude/spotify-plugin` pattern, #1162)

A Mulmo App that integrates with an OAuth provider (Spotify / GitHub / Apple Music / …) needs ONE host-side hook the dispatch surface alone can't provide: a stable HTTP path the provider's redirect URL can hit. The host exposes a generic endpoint:

```
GET /api/plugins/runtime/oauth-callback/:alias?code=…&state=…&error=…
```

Bearer-auth-EXEMPT (the browser comes back from the provider with no `Authorization` header). The host routes by `:alias`, looks up the Mulmo App in the runtime registry, and forwards the query params to the Mulmo App as a dispatch call:

```ts
plugin.execute({}, { kind: "oauthCallback", code, state, error });
```

The Mulmo App handles state validation, code-for-token exchange, and persistence. Host code stays generic — no provider-specific logic.

#### Why an alias instead of the npm package name?

Spotify's Developer Dashboard rejects redirect URIs containing percent-encoded `@` / `/` characters. Putting the npm scoped name (`@mulmoclaude/spotify-plugin`) directly in the URL path forced those encodings; even though browsers accept them, Spotify's URL validator does not. Each OAuth-using Mulmo App therefore declares its own short, lowercase, alphanumeric alias (`^[a-z0-9][a-z0-9-]{0,30}$`). Boot-time alias collisions are logged and the second Mulmo App's alias is dropped; its dispatch surface still works.

#### Mulmo App-side recipe

1. **Declare the alias** as a top-level named export in the Mulmo App's `dist/index.js` entry:
   ```ts
   export const OAUTH_CALLBACK_ALIAS = "spotify";
   ```
   The host loader picks it up regardless of factory vs legacy Mulmo App shape.

2. **`connect` kind**: View calls `runtime.dispatch({ kind: "connect", redirectUri })` where the View computes
   ```ts
   const redirectUri = `${window.location.origin}/api/plugins/runtime/oauth-callback/spotify`;
   ```
   Mulmo App generates PKCE `code_verifier` + a single-use `state`, stores them in-memory keyed by `state`, returns `{ data: { authorizeUrl } }`. View opens the URL.

3. **`oauthCallback` kind**: invoked automatically by the host's generic endpoint. Mulmo App validates `state` (CSRF defence), exchanges `code + code_verifier` at the provider's token endpoint (using `runtime.fetch` with an `allowedHosts: [<provider-token-host>]` allowlist), persists tokens via `runtime.files.config`, and returns `{ html?: string; message?: string }`. The host renders `html` to the browser; if absent, it falls back to a minimal "OAuth complete" / "OAuth failed" page.

4. **Token refresh**: Mulmo App's API client wraps `runtime.fetch` with a proactive-refresh-near-expiry + 401 → refresh → retry-once loop. A second 401 after refresh surfaces as `auth_expired` so the user reconnects rather than churning the token endpoint.

5. **Provider-specific Client ID**: store via `runtime.files.config` (e.g. `client.json`). The View has a "Configure" form that posts to a `kind: "configure"` dispatch action. PKCE means no Client Secret — that's a Spotify-specific simplification but applies to most modern OAuth providers.

#### What ends up in host code

For Spotify, the answer is: **one route entry** on the runtime Mulmo App router (the generic OAuth callback above) plus an alias index in the runtime registry. No provider-specific config. Adding GitHub / Apple Music / … reuses the same endpoint by declaring a different `OAUTH_CALLBACK_ALIAS`.

#### Reference

[`packages/plugins/spotify-plugin/`](../packages/plugins/spotify-plugin/) is the reference implementation. PR 1 ships the OAuth surface only (`connect` / `oauthCallback` / `status` / `diagnose`); PR 2 adds the listening-data kinds + the View. Plan: [`plans/done/feat-spotify-plugin.md`](../plans/done/feat-spotify-plugin.md), tracking issue: #1162.

## API reference (factory shape)

```ts
interface PluginRuntime {
  pubsub: { publish<T>(eventName: string, payload: T): void };
  locale: string;                                    // host snapshot at plugin load time
  files:  { data: FileOps; config: FileOps };        // see below
  log:    { debug; info; warn; error };              // (msg, data?) → void
  fetch:  (url, opts?: PluginFetchOptions) => Promise<Response>;
  fetchJson: <T>(url, opts?: PluginFetchJsonOptions<T>) => Promise<T>;
  notify: (msg: { title; body?; level? }) => void;   // → host notifications channel
}

interface FileOps {
  read(rel): Promise<string>;
  readBytes(rel): Promise<Uint8Array>;
  write(rel, content): Promise<void>;                // atomic
  readDir(rel): Promise<string[]>;
  stat(rel): Promise<{ mtimeMs; size }>;
  exists(rel): Promise<boolean>;
  unlink(rel): Promise<void>;
  writeIf?: (rel, content, expect: WriteExpectation) => Promise<{ sha256 }>;  // see below
}
```

`writeIf` writes only when the stored file is still the one `expect` names (`{ sha256 }`, or `"absent"` for no file), and returns the hash of what it stored. Otherwise it writes nothing and rejects with an error `isWriteConflictError` (from `gui-chat-protocol`) recognises. Compare and write are one step with respect to every other `write`, `writeIf` and `unlink` this server makes through a `FileOps`, `files.byPath` included; an edit made any other way, such as with the agent's own file tools, is not held back. A path that is a symlink is refused rather than replaced. It is optional in the protocol, so check for it before calling.

```ts
// Browser side (gui-chat-protocol/vue)
interface BrowserPluginRuntime {
  pubsub:  { subscribe<T>(eventName, handler): () => void };
  locale:  Ref<string>;                              // reactive — host locale picker safe
  log:     { debug; info; warn; error };
  openUrl: (url: string) => void;                    // target=_blank + noopener,noreferrer
  notify:  (msg: { title; body?; level? }) => void;
}
```

`pubsub.publish("changed")` on the server fans to channel `plugin:<pkg>:changed`. `pubsub.subscribe("changed", h)` on the browser subscribes to the same channel. Mulmo App authors only ever see the short event name (`"changed"`); the platform handles the prefix.

## Path conventions (platform contract)

> All `runtime.files.{data,config}.*` `rel` arguments are **POSIX-relative paths** (`/` separated). The platform internally:
>
> 1. Replaces `\` with `/` (Windows `path.join` repair)
> 2. Runs `path.posix.normalize` to fold `..`, `.`, repeated `/`
> 3. Resolves against the Mulmo App's scope root (`~/mulmoclaude/data/plugins/<sanitised-pkg>/` or `~/mulmoclaude/config/plugins/<sanitised-pkg>/`)
> 4. Rejects (`throw`) anything that escapes the scope root
>
> Mulmo App authors should never need `node:path`. The recommended ESLint preset (below) enforces that. If a Mulmo App author misuses `node:path` on Windows anyway, the normalisation step still produces a valid POSIX path — the contract handles the mistake gracefully without compromising the traversal anchor.

Example:

```ts
await files.data.write("books/2026/journal.jsonl", json);   // ✓
await files.data.write(`books/${bookId}/journal.jsonl`, j); // ✓ template literal
await files.data.read("../../etc/passwd");                  // ✗ throws
```

## ESLint preset

`gui-chat-protocol` exports a flat-config preset that bans the platform-bypass imports:

```js
// plugin/eslint.config.mjs
import tseslint from "typescript-eslint";
import vueParser from "vue-eslint-parser";
import pluginPreset from "gui-chat-protocol/eslint-preset";

export default [
  { files: ["packages/mulmoclaude/src/**/*.ts"],  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaVersion: "latest", sourceType: "module" } } },
  { files: ["packages/mulmoclaude/src/**/*.vue"], languageOptions: { parser: vueParser, parserOptions: { parser: tseslint.parser, ecmaVersion: "latest", sourceType: "module" } } },
  ...pluginPreset.map((entry) => ({ ...entry, files: ["packages/mulmoclaude/src/**/*.{ts,vue}"] })),
];
```

The preset turns these into errors:

| Rule | Why |
|---|---|
| `no-restricted-imports` for `fs` / `node:fs` / `fs/promises` / `node:fs/promises` | Use `runtime.files.data` / `runtime.files.config` |
| `no-restricted-imports` for `path` / `node:path` | Use POSIX template literals — paths are platform-normalised |
| `no-console` | Use `runtime.log.*` so output lands in the central log files |

Allowed Node built-ins: `node:crypto` (`randomUUID` etc.), `node:url` (URL parsing).

When you see `import { something } from "node:fs"` in Mulmo App source — even one — that's the audit signal. The Mulmo App is reaching around the platform; review carefully.

## Action discriminator pattern (recommended)

The runtime Mulmo App dispatch route hands the LLM's `tool_use` block to your handler unchanged. The LLM can put anything in there, so handlers must validate before branching. The idiomatic pattern is a Zod discriminated union + exhaustive `switch`:

```ts
const Args = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("save"),   payload: SomeSchema }),
  z.object({ kind: z.literal("load") }),
  z.object({ kind: z.literal("delete"), id: z.string() }),
]);

async function handler(rawArgs: unknown) {
  const args = Args.parse(rawArgs);   // type-narrow + validate in one step
  switch (args.kind) {
    case "save":   return save(args.payload);
    case "load":   return load();
    case "delete": return remove(args.id);
    default: { const exhaustive: never = args; throw new Error(`unknown: ${JSON.stringify(exhaustive)}`); }
  }
}
```

The `default: never` line is the safety net — if you add a new `kind` to `Args` later but forget to add a `case`, TypeScript fails the build instead of the new path silently dropping into the throw at runtime.

## Related

- [`docs/manual-testing.md`](manual-testing.md) — broader manual test scenarios for the app
- [`plans/done/feat-plugin-c2-impl.md`](../plans/done/feat-plugin-c2-impl.md) — the original C-2 rollout plan
- [`plans/done/feat-plugin-runtime-extensions-1110.md`](../plans/done/feat-plugin-runtime-extensions-1110.md) — this PR's plan
- Issue [#1043](https://github.com/receptron/mulmoclaude/issues/1043) — Mulmo App SDK / dynamic install / marketplace umbrella
- Issue [#1110](https://github.com/receptron/mulmoclaude/issues/1110) — runtime extensions spec (factory pattern, scoped pubsub, files split, ESLint preset)

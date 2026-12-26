# Claude ↔ Docker sandbox: what runs where

When MulmoClaude spawns `claude -p` for an agent turn, the CLI runs
inside the Docker sandbox but **most of its power lives on the host**.
This doc walks through the split so you can predict where a given tool
call actually executes — useful when debugging permission errors,
missing binaries in `Bash`, or an MCP tool that "works locally but not
in Docker".

If `DISABLE_SANDBOX=1` is set (or Docker isn't running), every row in
the table below collapses to "host" — the sandbox layer is skipped and
`claude` runs directly on the host with full access.

## Claude built-in tools (Bash / Read / Write / Edit / Grep / Glob …)

**Container.** Claude Code implements these itself; the process is
whatever `docker run` started, so the tool executes inside the
sandbox. Implications:

- `Bash` sees only the binaries in the `node:22-slim` sandbox image
  — no `git`, `python`, `jq`, or arbitrary system tools by default
  ([#162](https://github.com/receptron/mulmoclaude/issues/162),
  [`docs/mcp-sandbox.md`](mcp-sandbox.md)).
- File I/O uses the workspace bind mount: `~/mulmoclaude/` on the host
  shows up as `/home/node/mulmoclaude/` in the container, so writes
  land on real host files but `Read`/`Write` cannot see anything
  outside the mounted paths.
- Host credentials (SSH keys, `.aws`, npm auth …) are **not** visible
  from `Bash` unless you've explicitly opted them in via
  `SANDBOX_SSH_AGENT_FORWARD` or `SANDBOX_MOUNT_CONFIGS`
  ([`docs/sandbox-credentials.md`](sandbox-credentials.md)).

## MCP — the two-tier arrangement

Claude thinks it's calling a local MCP tool. In practice the tool's
**stdio subprocess** lives in the container but its **actual
implementation** lives on the host. The container-side piece is a
thin proxy.

### mulmoclaude built-in MCP (`packages/mulmoclaude/server/agent/mcp-server.ts`)

1. Claude reads `--mcp-config` and starts `tsx /app/server/agent/mcp-server.ts`
   as a subprocess **in the container**
   (`buildMulmoclaudeServer` in `packages/mulmoclaude/server/agent/config.ts:276`).
2. The bridge subprocess talks JSON-RPC over stdio with Claude.
3. For every tool call, the bridge issues an **HTTP request to
   `MCP_HOST=host.docker.internal:PORT/api/…`** — i.e. back to the
   host's Express server (`config.ts:284`).
4. The **real tool logic runs on the host** — file writes to the
   workspace, plugin dispatch, DB queries, external API calls, other
   MCP tools' side effects. The container-side bridge just forwards.

Net effect: Claude gets the full power of the host through a
stdio-shaped hole. This is the "bypass" people describe.

### User-defined MCP (added in the Settings UI)

| Kind                                                                                                         | Docker-mode routing                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HTTP**                                                                                                     | URL rewritten so `localhost` → `host.docker.internal` (`rewriteLocalhostForDocker` in `config.ts:116`). Claude in the container connects over HTTP; the server itself runs on the **host** where the user configured it.                                       |
| **stdio** (default)                                                                                          | **Dropped.** The `node:22-slim` sandbox image can't host arbitrary stdio runtimes ([#162](https://github.com/receptron/mulmoclaude/issues/162), [#1334](https://github.com/receptron/mulmoclaude/issues/1334)). The Settings UI surfaces this before you save. |
| **stdio + `hostExecInDocker: true`** ([#1421 Phase B](https://github.com/receptron/mulmoclaude/issues/1421)) | Explicit opt-in. MulmoClaude starts the stdio server on the **host** behind a `stdio ↔ HTTP` gateway and rewrites the config to `http` so the sandboxed Claude can reach it (`config.ts:186`).                                                                 |

## Claude Code plugins (`/plugin install`)

**Container**, from the host's `plugins/` directory, mounted read-only over the
sandbox's own config dir — but only because the ledgers get translated on the
way in.

The CLI records where each marketplace and each plugin lives as an absolute
path on the machine that installed them:

| file                                                | key               |
| --------------------------------------------------- | ----------------- |
| `<claudeConfigDir>/plugins/known_marketplaces.json` | `installLocation` |
| `<claudeConfigDir>/plugins/installed_plugins.json`  | `installPath`     |

Those are HOST paths (`/Users/you/.claude/...`) pointing into whatever
`claudeConfigDir()` resolves to — `~/.claude`, or the directory
`CLAUDE_CONFIG_DIR` names when it is set, which is the same source the
sandbox's shared entries are overlaid from. The container's `HOME` is `/home/node`, so
read verbatim they are ENOENT. The CLI answers `cache-miss`
for the marketplace and the plugin goes with it — **every surface at once**:
skills, slash commands, MCP servers and hooks, with no error and no warning
([#3186](https://github.com/receptron/mulmoclaude/issues/3186)).

`pluginLedgerMountArgs` (`packages/mulmoclaude/server/agent/pluginLedgerMount.ts`) stages
container-shaped copies of both files and overlays them read-only, the same idea
as `localhost` → `host.docker.internal` for HTTP MCP. The translation itself is
pure and lives in `packages/mulmoclaude/server/agent/pluginLedgerPaths.ts`.

Two things to know when debugging this:

- **`claude plugin list` is not the success signal.** It can report `enabled`
  while the agent still receives nothing. Read the `init` event of
  `claude -p --output-format stream-json --verbose` instead: it carries the
  session's slash commands, tools and `mcp_servers`.
- **A plugin registered from OUTSIDE the config dir is mounted too** (#3198).
  `plugin marketplace add <local path>` is the plugin author's ordinary
  workflow, and that tree is carried by no other mount — so it gets its own,
  read-only, at `/mnt/plugin-src/<name>-<hash>`, and the ledger is translated to
  point there. **What is bound is the RESOLVED path**, and the blocklist runs on
  that: Docker follows a symlinked source and exposes its target, so checking
  the ledger's spelling and binding the ledger's spelling would let
  `~/dev/mp -> ~/.ssh` walk straight in. The rule is the one reference
  directories use (`packages/mulmoclaude/server/utils/sensitiveMountPaths.ts`) — `$HOME` itself,
  `.ssh`, `.aws`, `.gnupg`, `.config/gh`, `.kube`, `.docker`, `.mulmoclaude`, the system
  directories and the filesystem root — and a refused entry is left untranslated
  rather than mounted. That helper is LEXICAL by contract; a caller that mounts
  a user-supplied path must resolve it first.

  **What gets mounted and what gets translated are two different lists.** A
  recorded spelling need not sit AT a mount root: it can resolve BELOW one (it
  then maps to that root's container path plus the offset, and adds no mount —
  two overlapping mounts let the inner one shadow the outer's files), or it can
  resolve INTO one of the config dir's shared entries, which is already overlaid
  (it then maps into that overlay). A tree elsewhere in the config dir is mounted
  on its own like any other, and a tree containing the config dir is never
  mounted: the host's login is in it.

## How a host path becomes a mount argument

Every bind mount the sandbox builds goes through `packages/mulmoclaude/server/agent/dockerMount.ts`,
which exists because two things about host paths are easy to get wrong (#3191):

- **The separator conversion is a Windows rule.** Docker wants `/` and a Windows
  path spells them `\`. On POSIX a backslash is an ordinary filename character,
  so converting there hands Docker a path that does not exist — and Docker
  answers that by creating an empty directory and mounting _that_, silently. A
  workspace with a backslash in its path used to appear empty to the agent while
  its writes went to a phantom directory on the host.
- **`-v` and `--mount` are complementary, not ranked.** `-v` splits its fields on
  `:`; `--mount` parses one CSV record, so it cannot carry `,`, a bare `"`, or a
  control character. Neither can express every path.

So `-v` stays the default — every path that worked before keeps the argument it
had — and `--mount` is used only when a colon rules `-v` out. A path neither can
express is refused, and what that costs depends on the mount: a **skippable** one
(reference directory, `gh`/`gitconfig`, SSH socket, plugin ledgers) is dropped
with a warning and the sandbox still runs, while an **essential** one (workspace,
`~/.claude`, the app's own code) raises `UnmountablePathError` naming the path,
rather than letting Docker reject a spec the user never wrote.

On Windows the drive letter is a colon Docker understands, and it deliberately
does not count — otherwise every Windows mount would switch flags.

**A dropped mount must also disappear from everything that claims it is there.**
Three surfaces say what is attached — the docker argv, the startup log and
`GET /api/sandbox` — and the system prompt tells the agent which reference
directories it may read. They all derive from the same lists, so a skip has to
reach every one of them or they start lying in the user's favour: `#3193` fixed
the first three (`planConfigMounts`) and `#3194` the fourth (`planReferenceDirs`).
The prompt is the one that matters most, because it misleads the **agent**, which
acts on it, rather than a human who can go and look.

**A reference directory is resolved before it is used, and the blocklist runs on
what it resolves to** (#3200). The same rule as a plugin tree, and for the same
measured reason: Docker binds a symlink's target, so a directory named
`~/notes` pointing at `~/.ssh` passed a check on its spelling and mounted the
target. `resolveReferenceDir` in `packages/mulmoclaude/server/workspace/reference-dirs.ts` is the one
place that decides this, and every consumer routes through it — the mount args,
the prompt, `@ref/<label>/…` in the file API and the `ref-roots` listing. The
entry keeps the user's own spelling, so the container path stays put when a
symlink is repointed deliberately; only what is bound and read follows the link.
Without Docker there is no mount and the hole is the same size, because the
prompt hands the agent that host path and the agent's own reads follow the link
— which is why the check runs before the Docker branch, not inside it.

## Which Claude config the sandbox holds

The sandbox never writes the host's configured Claude dir (`~/.claude`, or `CLAUDE_CONFIG_DIR`) ([#3865](https://github.com/receptron/mulmoclaude/issues/3865)).
What is written there — hooks, settings, plugins, the login — is what the
host's own Claude Code later runs or uses as the user, so a writable mount let
the agent plant code that ran outside the sandbox.

- **Its own config dir**, `~/.mulmoclaude/sandbox-claude`, mounted at
  `/home/node/.claude`. Sessions, todos and caches go there.
- **Read-only overlays** from the host config: `settings.json`, `CLAUDE.md`,
  `plugins`, `skills`, `commands`, `agents`, `hooks`, `output-styles`, each
  only when it is a regular file or directory. The list is
  `packages/mulmoclaude/server/agent/sandboxClaudeConfigPlan.ts`.
- **A copy of `.claude.json`** for each spawn, removed when the container exits.
- **No login file.** The host renews its token before each turn and hands the
  container the access token as `CLAUDE_CODE_OAUTH_TOKEN` and its scopes as
  `CLAUDE_CODE_OAUTH_SCOPES`. Without the scopes the CLI takes the token to be
  inference-only and loads no claude.ai connectors ([#3940](https://github.com/receptron/mulmoclaude/issues/3940)). The refresh
  token stays on the host, so nothing in the container can rotate the login,
  and a turn that outlives the access token fails rather than renewing it. The
  value reaches docker through its environment, never its argv; docker keeps a
  container's environment in its own state, readable to whoever can run
  `docker inspect`.

One check runs over every bind in the finished docker argv, whichever code added
it (`sandboxMountBoundary.ts`): no source may hold a host login file — the configured
profile's, or the default `~/.claude` one when `CLAUDE_CONFIG_DIR` names another — and no
writable source may overlap the configured profile's config dir or `.claude.json`. Sources are
judged where links lead, so a workspace folder linked into that config dir is refused
as surely as the dir itself. A config dir that overlaps the workspace is
refused earlier still, before the login is renewed, as are a `.claude.json` that is
either login and a login or shared config file with a second hard link (a renewal
replaces the login file, which would hide its old hard link from the later check).

Chats started before this change were recorded in the host's config, so the
sandbox cannot `--resume` them; `resumeFailover.ts` retries without `--resume`
and replays the chat's recent messages in the prompt instead.

## Which token the sandbox holds

The sandbox calls back into the host's `/api`, so it needs a bearer token — but
never the owner's ([#3855](https://github.com/receptron/mulmoclaude/issues/3855)).
The owner token passes every route, secrets and settings included, and the agent
in the sandbox reads untrusted text.

- **A separate sandbox token**, generated per startup and mirrored to
  `~/.mulmoclaude/sandbox-token-<pid>` (outside the workspace). The broker's MCP
  config carries it under Docker, and the file is mounted read-only over the
  sandbox's `<workspace>/.session-token`, so the workspace hooks and the agent's
  own `curl` read it where they always did.
- **An allow list**: `bearerAuth` admits the sandbox token only on the routes
  code in the container calls — the broker's (`tool-result`, the built-in tool
  endpoints, `/mcp-tools/*`, runtime-plugin dispatch, `/skills`), the hooks'
  (`/hooks/log`, `/wiki/internal/snapshot`, `/config/refresh`), and what the
  shipped helps tell the agent to call (`GET /diagnostics/report`,
  `GET /health`, `GET /sandbox`, `PUT /config/scheduler-overrides`). The list is
  `packages/mulmoclaude/server/api/auth/sandboxTokenAccess.ts`; a route added
  later stays closed to the sandbox until it is listed there. The sockets refuse
  the sandbox token.
- **Browser pairing**: on Docker Desktop the container reaches the host's
  `127.0.0.1` as a loopback peer, and `Host` is its to write, so the #3627
  checks on `GET /` would hand it the owner token. While the sandbox may run, a
  page load gets the token only from a browser holding the pairing cookie, which
  the launcher's `?pair=<key>` link sets. The key lives in
  `~/.mulmoclaude/browser-key` (never mountable: `.mulmoclaude` is on the
  sensitive-mount list); the rule is `server/api/auth/browserPairing.ts`,
  applied by the server and by the dev server's Vite plugin. The desktop icon's
  progress page cannot carry the key, since it is a file on disk, so the icon
  hands the server it spawns a single-use code in `MULMOCLAUDE_LAUNCH_PAIR_CODE`
  and the page lands on `?pair=<code>`; the server drops the code from its
  environment at startup and forgets it once used. With Docker on and
  `MULMOCLAUDE_AUTH_TOKEN` pinned, the dev server does not require pairing.

Not covered here: the tools the agent is given still do what they do on the
host — `presentBrep` runs code in the server process by design (only when the
agent runs on the host; it refuses while sandboxed). (`config/`,
which the host acts on, is mounted read-only since
[#3856](https://github.com/receptron/mulmoclaude/issues/3856).)

## Where-what summary

| What                                                                 | Where it runs                                        |
| -------------------------------------------------------------------- | ---------------------------------------------------- |
| `claude -p` CLI itself                                               | **container**                                        |
| Claude built-in `Bash` / `Read` / `Write` / `Edit` / `Grep` / `Glob` | **container**                                        |
| mulmoclaude MCP stdio subprocess (bridge proxy)                      | container                                            |
| mulmoclaude MCP tool **implementation**                              | **host** (Express)                                   |
| User HTTP MCP                                                        | **host** (URL rewritten to reach it)                 |
| User stdio MCP (default)                                             | _not called_                                         |
| User stdio MCP (`hostExecInDocker: true`)                            | **host** (via stdio↔HTTP gateway)                    |
| Claude Code plugins (skills / commands / hooks)                      | **container** (ledgers translated)                   |
| A plugin's own MCP server                                            | **container** (spawned from the mounted plugin tree) |
| Anthropic API traffic                                                | container (outbound directly)                        |

## Consequences

- Host secrets (`git` config, `npm` token, `~/.aws`, SSH keys, …) are
  **safe from `Bash`** by default. Escape hatches are explicit env
  vars documented in [`sandbox-credentials.md`](sandbox-credentials.md).
- The workspace is writable, because the bind mount is `rw`. Files
  Claude writes appear on the host under `~/mulmoclaude/`.
- MCP is the **intended** channel for exposing host capabilities to
  the agent. If you want Claude to reach a host service, expose it as
  an HTTP MCP (auto-rewritten) or add a tool to the mulmoclaude
  broker.
- `DISABLE_SANDBOX=1` collapses everything to the host — useful for
  debugging without a container rebuild, but Claude then has host-wide
  authority through `Bash`.

## Related

- [`docs/developer.md#docker-sandbox`](developer.md#docker-sandbox-dockerfilesandbox)
  — bind mounts, image build, path translation
- [`docs/developer.md#container-only-env-auto-set`](developer.md#container-only-env-auto-set)
  — env vars auto-set inside the container
- [`docs/mcp-sandbox.md`](mcp-sandbox.md) — TL;DR of the stdio-vs-HTTP
  MCP situation
- [`docs/sandbox-credentials.md`](sandbox-credentials.md) — SSH agent
  forward + `SANDBOX_MOUNT_CONFIGS` allowlist

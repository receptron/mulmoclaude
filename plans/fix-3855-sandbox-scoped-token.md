# fix: the Docker sandbox can obtain the owner bearer token (#3855)

## Problem

The agent inside the Docker sandbox can get the owner (session) token, and the
owner token passes every `/api/*` route, including the ones #3618 keeps from
client tokens (`OWNER_ONLY_PREFIXES`: `/secrets`, `/shutdown`, `/remote-host`, …).

Routes by which the token reaches the sandbox, traced on `main`:

1. `<workspace>/.session-token` — the workspace is bind-mounted read-write
   (`dockerBindMountArgs`). Reported in the issue.
2. `<workspace>/.mulmoclaude/mcp-<sid>.json` — written each turn under Docker
   (`resolveMcpConfigPaths` / `writeMcpConfig`); its `env.MULMOCLAUDE_AUTH_TOKEN`
   is the owner token (`buildMulmoclaudeServer`). Also the broker's own env,
   readable from inside the same container.
3. `GET /` owner-token handoff (#3627, `decideOwnerTokenHandoff`). On Docker
   Desktop a container reaches the host's `127.0.0.1`-bound server through
   `host.docker.internal`, so the peer is loopback; `Host` is the client's to
   write, so `curl -H 'Host: localhost:<port>' http://host.docker.internal:<port>/`
   satisfies every check. Inferred from the code when the plan was written;
   confirmed by the run under Verification.

## Fix

### A. Sandbox token (routes 1 and 2)

- A second per-startup random token, held in memory beside the owner token. It
  resolves to a new principal `{ kind: "sandbox" }`.
- `bearerAuth` lets a sandbox principal through only on an allowlist of what
  in-container code actually calls (pure, in `sandboxTokenAccess.ts`):
  - broker: `POST /internal/tool-result`, `/skills` (+ `/skills/:name`),
    `/mcp-tools/*`, every `TOOL_ENDPOINTS` value (derived, not copied),
    `/plugins/runtime/:pkg/dispatch`, `/mcp/broker-ready`, `/mcp/broker-starting`
  - workspace hooks (`hooks/shared/sidecar.ts`): `/hooks/log`,
    `/wiki/internal/snapshot`, `/config/refresh`
  - what the shipped helps tell the agent to call: `GET /diagnostics/report`,
    `GET /health`, `GET /sandbox`, `PUT /config/scheduler-overrides`
  - anything else → 403, logged.
- Sockets (`/ws/pubsub`, `/ws/chat`) refuse the sandbox token.
- Under Docker, the broker's MCP config env carries the sandbox token, and the
  container's `.session-token` is overlaid read-only with a host file holding
  the sandbox token (`~/.mulmoclaude/sandbox-token-<pid>`, outside the
  workspace, removed when Node exits, failed starts included), so hooks and the help's `curl` keep working
  unchanged. Native (no-Docker) runs are unchanged.

### B. Browser pairing (route 3), only while the Docker sandbox may run

- A persistent random browser key in `~/.mulmoclaude/browser-key` (outside the
  workspace; `.mulmoclaude` is on the sensitive-mount list). A complete draft is
  published with `link`, so of several processes starting at once one wins and
  the rest read its whole key.
- `GET /…?pair=<key>` (with the #3627 checks passing) sets an
  `HttpOnly; SameSite=Lax` cookie and redirects to the same URL without the
  parameter. `Lax`, not `Strict`: a link to the app from another site must still
  open it signed in. Leading slashes in the redirect collapse to one.
- The owner token is embedded in `index.html` only when the #3627 checks pass
  AND (the agent runs on the host OR the cookie carries the key). "May run" is
  `!agentRunsOnHost()`, so before Docker is probed pairing is required.
- An unpaired browser gets a small static page saying to open the launcher's
  link, instead of an app that fails every request.
- The npm launcher opens and prints the pairing link (`server/utils/browser-key.mjs`,
  shared because the launcher boots before tsx). The desktop icon opens it for a
  running server; on a cold start it hands the server a single-use code
  (`MULMOCLAUDE_LAUNCH_PAIR_CODE`) and its progress page lands on `?pair=<code>`,
  so the page file never holds the key.
- The dev server cannot see whether the backend runs the sandbox, so it requires
  pairing unless `DISABLE_SANDBOX=1` or a token is pinned through
  `MULMOCLAUDE_AUTH_TOKEN` (the mock e2e suite), and prints the link at startup.
  Live e2e starts its browser contexts with the pairing cookie.

## Not in scope

- `<workspace>/config/` is writable from the sandbox, and `config/mcp.json`
  accepts `stdio` + `hostExecInDocker: true`, which the host then runs. That
  path needs no token at all — #3856 (fixed separately while this PR was open:
  `config/` is now mounted read-only).
- HTML the agent writes and the browser renders on the app's origin.

## Verification

- Pure rules (`sandboxTokenAccess`, `browserPairing`) covered both ways in
  `packages/mulmoclaude/test/server/`; each decision was inverted to confirm a
  test fails.
- Run the app with Docker (`NODE_ENV=production`, temp workspace): from the host,
  the unpaired page, the pairing redirect and cookie, and the paired page; from a
  container on the sandbox image, the overlaid `.session-token` (read-only, not
  the owner token), 403 on `/secrets`, `/config/mcp`, `/shutdown`, and a forged
  `Host` on `GET /` reaching "not paired" — i.e. passing every #3627 check.
- A real agent turn under Docker: the broker came up and reported ready with the
  sandbox token. The turn itself stopped on the account's usage limit, so tool
  calls and hooks were not exercised through the CLI.

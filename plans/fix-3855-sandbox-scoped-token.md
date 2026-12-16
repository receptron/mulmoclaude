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
   satisfies every check. Inferred (the server binds `127.0.0.1` only and the
   broker reaches it), not yet run.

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
  - agent-facing help (`error-recovery.md` Step 4): `GET /diagnostics/report`
  - anything else → 403, logged.
- Sockets (`/ws/pubsub`, `/ws/chat`) refuse the sandbox token.
- Under Docker, the broker's MCP config env carries the sandbox token, and the
  container's `.session-token` is overlaid read-only with a host file holding
  the sandbox token (kept outside the workspace), so hooks and the help's
  `curl` keep working unchanged. Native (no-Docker) runs are unchanged.

### B. Browser pairing (route 3), only while the Docker sandbox is active

- A persistent random browser key in `~/.mulmoclaude/` (outside the workspace,
  not mounted).
- `GET /…?pair=<key>` (with the existing #3627 checks passing) sets an
  `HttpOnly; SameSite=Strict` cookie and redirects to the same URL without the
  parameter.
- The owner token is embedded in `index.html` only when the #3627 checks pass
  AND (the sandbox is not active OR the cookie carries the key).
- The launcher opens the browser at the pairing URL. The dev server's Vite
  plugin applies the same rule.

## Not in scope

- `<workspace>/config/` is writable from the sandbox, and `config/mcp.json`
  accepts `stdio` + `hostExecInDocker: true`, which the host then runs. That
  path needs no token at all — #3856.
- HTML the agent writes and the browser renders on the app's origin.

## Verification

- Pure rules (`sandboxTokenAccess`, pairing decision) covered both ways in `test/`.
- Run the app with Docker: the broker's tools and hooks work, and from inside the
  container `GET /api/secrets` with the overlaid token is 403, `GET /` with a
  forged `Host` returns a page without the token, and the browser opened by the
  launcher is signed in.

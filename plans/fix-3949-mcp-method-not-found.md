# Answer unknown MCP requests with Method not found (#3949)

## Problem

Claude CLI sends `server/discover` to each stdio MCP server before `initialize`. `dispatchRpc`
ignores methods it does not know, so the CLI waits out its probe timeout (about 3 seconds) on
every turn, because the broker is spawned per turn.

## Change

- `packages/mulmoclaude/server/agent/mcp-server.ts`: `dispatchRpc` answers an unknown request
  (one with an `id`) with JSON-RPC `-32601 Method not found`. An unknown notification (no `id`)
  still gets no reply.
- `packages/mulmoclaude/test/agent/test_mcp_smoke.ts`: covers both, and that `initialize` is still
  answered after the probe.

## Out of scope

- Implementing `server/discover` itself. The CLI falls back to `initialize` on the error.
- MCP servers the user configures: the same wait applies to any that ignore unknown requests,
  but those are not this repo's code.

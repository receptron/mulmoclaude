# fix: time limit of the MCP broker smoke test (#3914)

## Problem

`test_mcp_smoke.ts` spawns the source broker through `tsx` and kills it after 15 s. On a slow Windows runner startup alone can take that long, so a different test of the file fails each time.

## Change

- The limit becomes `BROKER_EXIT_TIMEOUT_MS`, 30 s, the value `test_mcp_docker_smoke.ts` already uses.
- Nothing else changes. A broker that exits with an error still fails at once, because the test waits for the process to close; only a hang is reported later.

Not done: making the broker start faster, or driving the built bundle instead of the source.

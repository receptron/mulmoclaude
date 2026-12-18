# fix: read the Claude profile's own Keychain item (#3876)

On macOS the server always read `Claude Code-credentials`, so with `CLAUDE_CONFIG_DIR` pointing at a second profile it used the default profile's login, and handed its access token to the sandbox.

## How the CLI names the item (checked against Claude Code 2.1.352)

Checked with `claude auth status` and a temporary item holding a fake token, removed afterwards:

- Unset or empty: `Claude Code-credentials`.
- Any other value: `Claude Code-credentials-` plus the first eight hex digits of the SHA-256 of the value exactly as written. A trailing slash, `/tmp` for `/private/tmp`, or `x/../x` names another item.
- A profile without its own item is logged out; the default item is not consulted.
- Set to `~/.claude` itself: reported logged in although only the default item held tokens. The CLI wrote the hashed item with account details and empty tokens.

## Change

- `claudeKeychainServices` (pure) returns the items for a profile; the default item is included only when the variable is unset, blank, or exactly the default dir.
- `readFromKeychain` looks all of them up and keeps the best login. Startup, renewal polling, the sandbox handoff and `scripts/sandbox-login.ts` all read through it.

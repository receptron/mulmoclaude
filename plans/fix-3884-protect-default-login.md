# fix: keep the default profile's login out of the sandbox too (#3884)

With `CLAUDE_CONFIG_DIR` naming another profile, every mount check looked only at that profile's login file. A reference directory on `~/.claude` was then bound read-only with the default profile's refresh token in it.

## Change

- `claudeLoginFiles` (pure) lists the configured profile's login file and the default one, as a single entry when they are the same file path.
- `isSensitiveMountPath` uses the list, which covers reference directories and plugin trees.
- `SandboxClaudeConfigPaths.loginFiles` carries it to the final bind check, the check that `.claude.json` is not a login, and the hard-link check.
- `~/.claude` itself is now refused as a mount under a custom profile, as it already was under the default one. Folders inside it stay allowed.

## Left out

Writable mounts over the rest of the default profile's config (its `settings.json`, hooks) are not checked under a custom profile. This change is about the login.

## Tests

`test_defaultLoginProtected.ts` runs the production defaults in a fresh process, because the profile is read once at load: a reference directory, a plugin tree, the final bind, `CLAUDE_CONFIG_JSON`, a hard link and a symlinked login, plus a folder beside the login that must stay allowed.

# fix: the sandbox gets a Claude config of its own (#3865)

## Problem

The Docker sandbox mounted the host's `~/.claude` and `~/.claude.json`
read-write. What sits there — hooks, `settings.json`, plugins, the login — is
what the host's own Claude Code later runs or uses as the user, so the agent
inside the sandbox (which reads untrusted text) could plant a hook that runs
outside it, or take the refresh token.

## Fix

- **Own config dir**: `~/.mulmoclaude/sandbox-claude` → `/home/node/.claude`,
  writable. The host's Claude Code never reads it.
- **Read-only overlays** from the host config: `settings.json`, `CLAUDE.md`,
  `plugins`, `skills`, `commands`, `agents`, `hooks`, `output-styles`; each only
  when it is a regular file or directory (a link would mount whatever it points
  at). Their targets are created in the sandbox dir before the spawn, and one the
  sandbox replaced with the wrong kind or a link is recreated.
- **`.claude.json`**: a private copy per spawn (0600, in `tmpdir()`), removed when
  the container exits.
- **Login (design changed from the issue comment)**: the first design mounted the
  host's `.credentials.json` on its own, writable. The CLI keeps its refresh locks
  in the config dir, which the host would no longer share, and a single-file bind
  mount cannot be replaced by rename from inside. So the host renews its own login
  before every sandboxed turn (all platforms now, not only macOS) and passes the
  **access token alone** as `CLAUDE_CODE_OAUTH_TOKEN` — by name in the argv, value
  in docker's environment. The refresh token never enters the container.
  Off macOS the login source is `~/.claude/.credentials.json`; renewal runs the
  host's `claude` CLI, as on macOS.
- Pure rules: `sandboxClaudeConfigPlan.ts` (what is mounted) and
  `validAccessToken` in `credentialsState.ts`. fs half: `sandboxClaudeConfig.ts`.

- Plugin ledgers: a path is "already in the container" only under a shared entry.
  A marketplace elsewhere in the config dir is mounted read-only on its own; a tree
  containing the config dir is never mounted.
- Each spawn's `.claude.json` staging dir is a `mkdtemp` directly under the temp dir,
  so no shared parent is created with one user's private mode.
- A token that is not printable ASCII is treated as no login (spawn would put it in
  its error message). On Windows the OAuth variable is matched ignoring case.

## Consequences

- A turn that outlives the access token fails instead of renewing.
- Chats recorded in the host's config cannot be `--resume`d by the sandbox;
  `resumeFailover.ts` retries without `--resume` and replays the chat's recent messages.
- The host login takes the place of a `CLAUDE_CODE_OAUTH_TOKEN` in the server's own
  environment; the renewal CLI does not inherit it, so it renews the stored login.
- Per-turn renewal moved from `prepareAgentRun` into the sandboxed Claude spawn, so a
  fake or host-run turn never launches it (the macOS startup refresh is unchanged). A Stop pressed during renewal drops the turn.
- Renewal launches the resolved CLI binary (`claudeBinPath()`), as node-pty on Windows
  does not append `.exe`.
- The config is prepared before the plugin ledgers, and only the shared entries it
  actually overlays as directories carry a recorded plugin path into the sandbox;
  any other recorded path is mounted on its own or left as it was.
- Nothing that holds the host's login file is mounted: the sensitive-path list
  covers it (as configured and as resolved), so reference dirs and plugin trees
  are refused too. A plugin root that is not a directory is not mounted.
- The host config and `.claude.json` must not overlap the workspace or the
  sandbox's own dir (real paths, either way round); the turn is refused before
  its login is renewed and before the sandbox config is prepared.
- A turn already stopped does not renew the login (renewal can launch a billed CLI).
- One check over every bind in the finished docker argv (`sandboxMountBoundary.ts`),
  each source judged where links lead (nearest existing ancestor resolved): none
  may hold the login file (configured, in its resolved dir, or where a link at it
  points); none writable may overlap the host config dir or `.claude.json`. The
  per-source checks above stay as earlier, clearer refusals.
- The config/workspace overlap, a `.claude.json` that is the login, and a second hard
  link to the login, either JSON or a shared config file are refused before the login
  is renewed (a renewal replaces the login file, hiding its old hard link), and again
  at the final gate. A config dir that cannot be listed is refused, and a top-level
  link is followed hop by hop even when its last target does not exist yet.
- The renewal CLI inherits only an allowlisted environment (enough to start, find
  its config and reach the network), so no variable that selects another account
  reaches it, listed or not.
- No automatic renewal when the profile's or the working directory's settings
  select another way to authenticate (`apiKeyHelper`, the AWS credential hooks,
  or an auth variable in `env`): the CLI would bill that account and leave the
  login expired. Managed settings are not read. Settings and the credentials file
  are read without blocking (a FIFO or device is refused) and with a size bound; a
  settings file that cannot be checked (not a JSON object, not a regular file, a
  short read) also skips renewal. The PTY launch is
  injectable and tested with a recording spawn.
- On macOS the Keychain and `~/.claude/.credentials.json` are read as one store,
  the better login winning, for renewal and the sandbox handoff alike; a login
  kept only in the file is renewed like a Keychain one. Nothing is mirrored or
  written back: the CLI owns both, and a write-back could replace a newer login.
  `yarn sandbox:login` still exports on request. A token that could not travel as an environment value ranks as
  renewable, never valid.
- The protected host config also covers where its top-level entries link to and the
  CLI's own `.claude.json` (which ignores `CLAUDE_CONFIG_JSON`). A `.claude.json` that
  is the login file, or a login with a second hard link, is refused. Which Keychain item
  belongs to a custom `CLAUDE_CONFIG_DIR` is #3876.

## Verification

- Ground truth for the login mechanism, on the host: `claude -p` with only
  `CLAUDE_CODE_OAUTH_TOKEN` and an empty `CLAUDE_CONFIG_DIR` authenticated (the
  account's usage limit answered); a bogus token got `401`. No
  `.credentials.json` was written.
- Tests: the planner (listed entries only, kinds, exact names, nothing under the
  host dir writable), the fs half on a temp home (host tree unchanged, targets and
  kinds, planted link replaced, private copy 0600, staging removed on failure),
  `validAccessToken` both ways, the argv (token by name only, only when asked).
  Each decision mutated turns a test red.
- Not run: a real Docker container (the daemon was not running here).

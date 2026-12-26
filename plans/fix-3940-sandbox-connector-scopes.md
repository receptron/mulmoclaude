# claude.ai connectors in the Docker sandbox (#3940)

## Cause

#3865 stopped mounting the host's login and hands the container the access token as
`CLAUDE_CODE_OAUTH_TOKEN`. Claude Code assumes a token from that variable has the
`user:inference` scope only, and without `user:mcp_servers` it never asks for the
claude.ai connector list. `claude --debug-to-stderr mcp list` says so:
`[claudeai-mcp] Missing user:mcp_servers scope (scopes=user:inference)`.

## Fix

Pass the scopes the host login records (`claudeAiOauth.scopes`) as
`CLAUDE_CODE_OAUTH_SCOPES`, beside the token and from the same read of the login.

- The recorded scopes, not a fixed list: the CLI must not be told of a scope the token lacks.
- A login that records none adds no scopes variable; one forwarded through `SANDBOX_ENV` still gets through.
- By name in the docker argv, like the token. The login file and the refresh token stay on the host.

## Rejected

- Mounting a login file without the refresh token: also gets past the check, but puts a
  login file in the container, which #3865 removed.

## Not covered

- MulmoTerminal's token rotation hands sessions a `claude setup-token` token. That token
  is a different credential, so passing scopes would not be a truthful fix there.

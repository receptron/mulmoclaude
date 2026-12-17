/** Claude Code's own variable for an OAuth access token: the sandbox's `claude`
 *  reads its login from it (#3865), and the host's renewal CLI must not see it. */
export const CLAUDE_OAUTH_TOKEN_ENV = "CLAUDE_CODE_OAUTH_TOKEN";

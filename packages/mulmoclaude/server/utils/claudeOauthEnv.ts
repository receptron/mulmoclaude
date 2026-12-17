/** Claude Code's own variable for an OAuth access token: the sandbox's `claude`
 *  reads its login from it (#3865), and the host's renewal CLI must not see it. */
export const CLAUDE_OAUTH_TOKEN_ENV = "CLAUDE_CODE_OAUTH_TOKEN";

/** Whether an environment entry is that variable. Windows matches names
 *  ignoring case, so `claude_code_oauth_token` is the same variable there. */
export function isOauthTokenEnvName(name: string, platform: typeof process.platform): boolean {
  return platform === "win32" ? name.toUpperCase() === CLAUDE_OAUTH_TOKEN_ENV : name === CLAUDE_OAUTH_TOKEN_ENV;
}

/** The host environment without that variable, under any spelling the platform treats as it. */
export function withoutOauthTokenEnv(hostEnv: Readonly<Record<string, string | undefined>>, platform: typeof process.platform): Record<string, string> {
  return Object.fromEntries(
    Object.entries(hostEnv).filter((entry): entry is [string, string] => !isOauthTokenEnvName(entry[0], platform) && typeof entry[1] === "string"),
  );
}

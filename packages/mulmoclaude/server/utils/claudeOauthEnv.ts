/** Claude Code's own variable for an OAuth access token: the sandbox's `claude`
 *  reads its login from it (#3865), and the host's renewal CLI must not see it. */
export const CLAUDE_OAUTH_TOKEN_ENV = "CLAUDE_CODE_OAUTH_TOKEN";

/** The scopes that token was issued with, space-separated. Without it the CLI takes
 *  a token from the environment to be inference-only and loads no claude.ai connectors. */
export const CLAUDE_OAUTH_SCOPES_ENV = "CLAUDE_CODE_OAUTH_SCOPES";

/** A host login as the sandbox gets it: never the refresh token. */
export interface SandboxLogin {
  accessToken: string;
  /** As the host's login records them; empty when it records none. */
  scopes: readonly string[];
}

/** The variables that carry `login`, by name. */
export function sandboxLoginEnv(login: SandboxLogin | null): Record<string, string> {
  if (login === null) return {};
  const scopes = login.scopes.length === 0 ? {} : { [CLAUDE_OAUTH_SCOPES_ENV]: login.scopes.join(" ") };
  return { [CLAUDE_OAUTH_TOKEN_ENV]: login.accessToken, ...scopes };
}

/** Whether an environment entry is the variable `target`. Windows matches names
 *  ignoring case, so `claude_code_oauth_token` is the same variable there. */
export function isEnvName(name: string, target: string, platform: typeof process.platform): boolean {
  return platform === "win32" ? name.toUpperCase() === target.toUpperCase() : name === target;
}

/** The host environment without `names`, under any spelling the platform treats as them. */
export function withoutEnvNames(
  hostEnv: Readonly<Record<string, string | undefined>>,
  names: readonly string[],
  platform: typeof process.platform,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(hostEnv).filter(
      (entry): entry is [string, string] => !names.some((target) => isEnvName(entry[0], target, platform)) && typeof entry[1] === "string",
    ),
  );
}

/** Only the variables named, or starting with one of `prefixes`, matched as the platform matches names. */
export function onlyEnvNames(
  hostEnv: Readonly<Record<string, string | undefined>>,
  names: readonly string[],
  prefixes: readonly string[],
  platform: typeof process.platform,
): Record<string, string> {
  const fold = (value: string): string => (platform === "win32" ? value.toUpperCase() : value);
  const allowed = (name: string): boolean =>
    names.some((target) => isEnvName(name, target, platform)) || prefixes.some((prefix) => fold(name).startsWith(fold(prefix)));
  return Object.fromEntries(Object.entries(hostEnv).filter((entry): entry is [string, string] => allowed(entry[0]) && typeof entry[1] === "string"));
}

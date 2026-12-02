// The GitHub token a plugin install hands @mulmoclaude/core, for `mulmoclaude plugin add` and
// Settings → Installed plugins alike. Core sends it to GitHub's API only: with it a private
// repository's release is reachable; without it a private repository answers 404, exactly as a
// missing one does. Plain `.mjs` because the launcher imports it before the server exists.

export const GITHUB_TOKEN_ENV = "GITHUB_TOKEN";

/** The token in the environment, or undefined when it is unset or blank. Nothing here prints it. */
export function githubTokenFrom(env) {
  const value = env[GITHUB_TOKEN_ENV];
  const token = typeof value === "string" ? value.trim() : "";
  return token === "" ? undefined : token;
}

const GITHUB_SOURCE = /^\s*github:/;
const NOT_FOUND = /\bHTTP 404\b/;

/**
 * A line to add to a failed install, or null. GitHub answers 404 for a private repository it is not
 * shown, so when no token was sent the error alone would wrongly read as "there is no such release".
 * `whereToSet` says where the variable has to be: the command's shell, or the server's start.
 */
export function privateRepositoryHint(source, error, tokenSent, whereToSet) {
  if (tokenSent || typeof source !== "string" || !GITHUB_SOURCE.test(source) || !NOT_FOUND.test(error)) return null;
  return `If the repository is private, set ${GITHUB_TOKEN_ENV} to a token that can read it ${whereToSet}.`;
}

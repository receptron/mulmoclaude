// Type declarations for github-token.mjs.
export const GITHUB_TOKEN_ENV: string;
export function githubTokenFrom(env: Record<string, string | undefined>): string | undefined;
export function privateRepositoryHint(source: unknown, error: string, tokenSent: boolean, whereToSet: string): string | null;

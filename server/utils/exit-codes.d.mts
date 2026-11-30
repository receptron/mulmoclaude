// Type declarations for exit-codes.mjs. See exit-codes.mjs for rationale.

export const EXIT_CODE_NEEDS_USER_ACTION: number;

export function exitCodeOf(code: number | null, signal: string | null, signalNumbers: Readonly<Record<string, number>>): number;

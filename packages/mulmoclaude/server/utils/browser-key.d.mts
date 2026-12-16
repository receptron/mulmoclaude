// Type declarations for browser-key.mjs.

export const PAIRING_QUERY_PARAM: string;

export const LAUNCH_PAIR_CODE_VAR: string;

export function newPairingSecret(): string;

export function takeLaunchPairCode(env: Record<string, string | undefined>): string | null;

export function browserKeyPath(home: string): string;

export function readBrowserKey(filePath: string): string | null;

export function readOrCreateBrowserKey(filePath: string): string;

export function pairingUrl(origin: string, browserKey: string): string;

export function launchUrl(origin: string, home: string): string;

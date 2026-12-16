// Type declarations for browser-key.mjs.

export const PAIRING_QUERY_PARAM: string;

export function browserKeyPath(home: string): string;

export function readBrowserKey(filePath: string): string | null;

export function pairingUrl(origin: string, browserKey: string): string;

export function launchUrl(origin: string, home: string): string;

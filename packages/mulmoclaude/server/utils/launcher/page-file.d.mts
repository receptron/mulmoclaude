// Type declarations for page-file.mjs.

export const STALE_PAGE_AGE_MS: number;

export type LauncherPageKind = "starting" | "error";

export function launcherPageName(kind: LauncherPageKind, launchId: string): string;

export function stalePageNames(entries: readonly { name: string; isFile: boolean; mtimeMs: number }[], now_ms: number, maxAge_ms?: number): string[];

export function removeStalePages(dir: string, now_ms?: number): void;

export function publishPage(dir: string, kind: LauncherPageKind, html: string): string;

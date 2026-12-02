// Type declarations for plugin-command.mjs.
import type { InstallPlan, InstallResult, LedgerEntry, RuntimePluginInstallPaths, UninstallResult } from "@mulmoclaude/core/runtime-plugins";

export type PluginAction = "add" | "remove" | "list";
export type ParsedPluginArgs = { help: true } | { error: string } | { action: PluginAction; target: string | null; yes: boolean };
export type PathKind = "file" | "directory" | "other" | "none";
export type ExitStatus = InstallResult["status"] | UninstallResult["status"] | "listed";

export const PLUGIN_USAGE: string;
export const RESTART_LINE: string;
export const GITHUB_TOKEN_ENV: string;

export function parsePluginArgs(args: string[]): ParsedPluginArgs;
export function installSourceFor(target: string, cwd: string, kindOf: (abs: string) => PathKind): { source: string } | { error: string };
export function pluginPathsFor(workspace: string): RuntimePluginInstallPaths;
export function planLines(plan: InstallPlan): string[];
export function installResultLines(result: InstallResult): string[];
export function removeResultLines(result: UninstallResult, name: string): string[];
export function listLines(entries: LedgerEntry[]): string[];
export function exitCodeFor(status: ExitStatus): number;
export function githubTokenFrom(env: Record<string, string | undefined>): string | undefined;
export function privateRepositoryHint(source: unknown, error: string, tokenSent: boolean): string | null;

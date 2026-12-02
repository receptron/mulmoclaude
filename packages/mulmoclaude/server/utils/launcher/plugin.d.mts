// Type declarations for plugin.mjs.
import type { Readable, Writable } from "node:stream";
import type { FetchFn } from "@mulmoclaude/core/runtime-plugins";
import type { PathKind } from "./plugin-command.mjs";

export const ANSWER_DEADLINE_MS: number;

export interface PluginEffects {
  fetch: FetchFn;
  ask: (question: string) => Promise<boolean>;
  isTTY: boolean;
  env: Record<string, string | undefined>;
  cwd: string;
  pathKind: (abs: string) => PathKind;
  out: (line: string) => void;
  err: (line: string) => void;
}

export function pathKind(abs: string): PathKind;
export function askYesNo(question: string, deps?: { input?: Readable; output?: Writable; deadlineMs?: number }): Promise<boolean>;
export function workspaceFor(
  env: Record<string, string | undefined>,
  cwd: string,
  readEnvFile?: (filePath: string) => { exists: boolean; parsed: Record<string, string> },
): string;
export function runPluginCommand(args: string[], effects?: PluginEffects): Promise<number>;

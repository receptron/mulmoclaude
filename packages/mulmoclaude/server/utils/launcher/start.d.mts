// Type declarations for start.mjs.

export function launcherLogPath(home?: string, platform?: string): string;

export function detectLocale(options?: { env?: Record<string, string | undefined>; run?: () => string; platform?: string; intl?: () => string }): string;

export function serverSpawnPlan(options: { port: number; home?: string; platform?: string }): { command: string; args: string[]; cwd: string };

export function serverSpawnEnv(env: Record<string, string | undefined>, pairCode?: string | null): Record<string, string | undefined>;

export interface StartLauncherOptions {
  env?: Record<string, string | undefined>;
  tmpDir?: string;
  localeRunner?: () => string;
}

export type StartLauncherOutcome = "opened-existing" | "preflight-failed" | "starting" | "no-port";

export function startLauncher(options?: StartLauncherOptions): Promise<StartLauncherOutcome>;

export function showPage(html: string, target: { tmpDir: string; kind: "starting" | "error" }, open?: (path: string) => void): string;

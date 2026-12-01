// Type declarations for importGraph.mjs. Sidecar keeps the script plain JS
// (it runs with node during a move) while tests get a typed surface.

export type Renames = readonly (readonly [string, string])[];

export interface Reference {
  importer: string;
  specifier: string;
  target: string | null;
}

export interface Outcome {
  importer: string;
  specifier: string;
  expected: string | null;
  actual: string | null;
}

export function codeRanges(file: string, text: string): { start: number; end: number }[];
export function relativeReferences(file: string, text: string): { specifier: string; start: number; end: number }[];
export function resolveRelative(tracked: ReadonlySet<string>, importer: string, specifier: string): string | null;
export function trackedFiles(root: string): string[];
export function snapshot(root: string, files: readonly string[]): Reference[];
export function mapPath(renames: Renames, file: string): string;
export function compareSnapshots(before: readonly Reference[], after: readonly Reference[], renames: Renames): { changed: Outcome[]; resolved: Outcome[] };
export function rewriteSpecifier(renames: Renames, importer: string, specifier: string): string;
export function rewriteText(renames: Renames, oldFile: string, text: string): string;
export function rewriteTree(root: string, renames: Renames): string[];

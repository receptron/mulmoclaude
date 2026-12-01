// Type declarations for compileServer.mjs. Sidecar keeps the script plain JS
// (no build step on the pack path) while tests get a typed surface.

export function listTsSources(dir: string): string[];

/** Transpile every `.ts` under `rootDir/<dirs>` to a sibling `.js`, delete the `.ts`, return how many. */
export function compileInPlace(rootDir: string, dirs: readonly string[]): Promise<number>;

export interface ModuleReference {
  specifier: string;
  computed: boolean;
  leading?: string;
  /** Offsets of a literal specifier's text inside its quotes. */
  start?: number;
  end?: number;
}

export function moduleReferences(code: string): ModuleReference[];

export function relativeSpecifiers(code: string): string[];

export function computedRelativeSpecifiers(code: string): string[];

export function isLoadableImport(fromDir: string, specifier: string): boolean;

export interface UnresolvedImport {
  importer: string;
  specifier: string;
}

export function findUnresolvedImports(root: string, entries: readonly string[]): UnresolvedImport[];

export function nodeTargetFor(enginesRange: string | undefined): string;

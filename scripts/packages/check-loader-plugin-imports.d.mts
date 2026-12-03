// Type declarations for check-loader-plugin-imports.mjs.
export type ImportmapEntry = [key: string, target: string | null];
export function importmapEntries(html: string): ImportmapEntry[];
export function importmapResolves(specifier: string, entries: ImportmapEntry[]): boolean;
export function providedKeys(entries: ImportmapEntry[]): string[];
/** Call after awaiting es-module-lexer's `init`. A computed dynamic import is a symbol (see isComputed). */
export function moduleSpecifiers(source: string): (string | symbol)[];
export function isComputed(specifier: string | symbol): boolean;
export function isBare(specifier: string): boolean;
export function bareImportsFrom(entry: string, read: (file: string) => string | null): { bare: string[]; computedDynamicImports: number };
export function disallowedImports(imports: string[], entries: ImportmapEntry[]): string[];
export function isNodeBuiltin(specifier: string): boolean;
export function serverDisallowedImports(imports: string[]): string[];

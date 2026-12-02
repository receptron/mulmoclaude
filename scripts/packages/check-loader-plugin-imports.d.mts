// Type declarations for check-loader-plugin-imports.mjs.
export function importmapKeys(html: string): string[];
export function importmapResolves(specifier: string, keys: string[]): boolean;
/** Call after awaiting es-module-lexer's `init`. A computed dynamic import is a symbol (see isComputed). */
export function moduleSpecifiers(source: string): (string | symbol)[];
export function isComputed(specifier: string | symbol): boolean;
export function isBare(specifier: string): boolean;
export function bareImportsFrom(entry: string, read: (file: string) => string | null): { bare: string[]; computedDynamicImports: number };
export function disallowedImports(imports: string[], provided: string[]): string[];

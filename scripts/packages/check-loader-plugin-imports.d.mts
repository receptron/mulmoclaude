// Type declarations for check-loader-plugin-imports.mjs.
export function importmapKeys(html: string): string[];
export function moduleSpecifiers(source: string): string[];
export function bareImportsFrom(entry: string, read: (file: string) => string | null): string[];
export function disallowedImports(imports: string[], provided: string[]): string[];

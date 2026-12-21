import { isObject } from "graphai";

/** Every `{ kind: "path", path }` a script holds, at any depth: mulmocast reads each one from the script's folder. */
export function pathReferences(script: unknown): string[] {
  if (Array.isArray(script)) return script.flatMap(pathReferences);
  if (!isObject(script)) return [];
  const own = script.kind === "path" && typeof script.path === "string" ? [script.path] : [];
  return [...own, ...Object.values(script).flatMap(pathReferences)];
}

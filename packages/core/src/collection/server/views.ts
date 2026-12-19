// Server-side custom-view management: removing a collection's custom view.
//
// A custom view spans two on-disk facts that must be removed together:
//   1. an entry in the collection's schema.json `views[]` array
//   2. its HTML file at `<base>/views/<file>` (the entry's `file` field)
//
// The base dir is source-aware, mirroring `readCustomViewHtml`. A PROJECT
// collection authored in-place keeps schema + view HTML in the staging tree
// (`data/skills/<slug>/`) AND mirrors schema into the active dir
// (`.claude/skills/<slug>/`, i.e. `collection.skillDir`). A PROJECT collection
// IMPORTED via the discover panel (rename-on-conflict) lives entirely under
// the active dir — no staging mirror is created. We pick the canonical base
// (and the schema-write set) by *what's actually on disk*, so both layouts
// delete cleanly without ENOENT. The skill-bridge hook that normally keeps
// staging+active in sync only fires on the agent's own tool calls, never from
// an API route — exactly as `deleteCollection` reasons. A FEED / USER
// collection is a single tree at `collection.skillDir`.
//
// Custom-view HTML is staging-only for project collections (never mirrored —
// rendering is host-side), so only the canonical base's copy is unlinked.

import { isErrorWithCode, isRecord, isUnknownArray } from "@mulmoclaude/common";
import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../../files/atomic.js";
import { leadsOutsideWorkspace, workspaceEntryPath } from "../../files/workspaceBoundary.js";
import { getWorkspaceRoot, isPresetSlug } from "./host";
import { stagedSkillDir } from "./skillAssets";
import { resolveTemplatePath, safeSlugName, SCHEMA_FILE } from "./paths";
import type { IoOptions } from "./io";
import type { LoadedCollection } from "./discoveredCollection";

export type DeleteViewResult =
  | { kind: "ok"; viewId: string }
  | { kind: "not-found"; viewId: string }
  | { kind: "user-scope" }
  | { kind: "preset" }
  | { kind: "unsafe-path"; viewId: string };

/** The authoritative base dir for a collection's schema.json + view HTML.
 *  For a project collection, prefer the staging tree when its schema.json is
 *  present (authoring layout); otherwise fall back to the active skill dir
 *  (imported layout — staging never materialised). For feed / user, it's
 *  always the discovered skillDir.
 *
 *  Matches `readCustomViewHtml` so reads and deletes agree on both layouts —
 *  through the SAME function now (`stagedSkillDir`), not through two copies of
 *  one expression. The read side had drifted off it and was preferring staging
 *  per root rather than per slug (#3031), which is precisely the drift a shared
 *  predicate makes unrepresentable. */
async function canonicalBase(collection: Pick<LoadedCollection, "source" | "skillDir">, workspaceRoot: string, safeSlug: string): Promise<string> {
  if (collection.source !== "project") return collection.skillDir;
  return (await stagedSkillDir(workspaceRoot, safeSlug)) ?? collection.skillDir;
}

/** Every on-disk schema.json that must reflect the removal. The active
 *  `<skillDir>/schema.json` is the discovery anchor and is always present.
 *  The staging copy is included only when it actually exists, so an imported
 *  project collection (no staging mirror) doesn't have an empty staging tree
 *  materialised by a side effect of the delete. */
async function schemaWriteTargets(collection: Pick<LoadedCollection, "source" | "skillDir">, workspaceRoot: string, safeSlug: string): Promise<string[]> {
  const active = path.join(collection.skillDir, SCHEMA_FILE);
  if (collection.source !== "project") return [active];
  const staging = await stagedSkillDir(workspaceRoot, safeSlug);
  const targets: string[] = [];
  if (staging !== null) targets.push(path.join(staging, SCHEMA_FILE));
  targets.push(active);
  return targets;
}

/** Idempotent unlink — a missing file is fine (the schema entry still gets
 *  cleaned), but a real error (permissions, etc.) propagates. */
async function unlinkIfPresent(target: string): Promise<void> {
  try {
    await unlink(workspaceEntryPath(target));
  } catch (err) {
    if (!isErrorWithCode(err) || err.code !== "ENOENT") throw err;
  }
}

/** Re-read the canonical schema.json, drop the `views[]` entry, and write the
 *  result back to every on-disk copy so staging + active stay identical. Reads
 *  raw (not `collection.schema`) so fields the typed schema doesn't model are
 *  preserved verbatim. */
async function removeViewFromSchemas(base: string, schemaFiles: readonly string[], viewId: string): Promise<void> {
  const canonical = path.join(base, SCHEMA_FILE);
  const parsed: unknown = JSON.parse(await readFile(canonical, "utf-8"));
  // Anything that isn't an object with a `views` array is written back
  // byte-identical — this function only ever removes one entry, so a schema
  // it can't recognise must survive the round-trip untouched.
  const next =
    isRecord(parsed) && isUnknownArray(parsed.views) ? { ...parsed, views: parsed.views.filter((entry) => !isRecord(entry) || entry.id !== viewId) } : parsed;
  const serialized = `${JSON.stringify(next, null, 2)}\n`;
  for (const target of schemaFiles) {
    await writeFileAtomic(target, serialized);
  }
}

/** Delete one custom view from `collection`: unlink its HTML file and drop it
 *  from every schema.json copy. User-scope and preset (mc-*) collections are
 *  refused (read-only / re-seeded on boot), consistent with `deleteCollection`. */
export async function deleteCustomView(collection: LoadedCollection, viewId: string, opts: IoOptions = {}): Promise<DeleteViewResult> {
  if (collection.source === "user") return { kind: "user-scope" };
  if (isPresetSlug(collection.slug)) return { kind: "preset" };
  const safeSlug = safeSlugName(collection.slug);
  if (safeSlug === null) return { kind: "unsafe-path", viewId };
  const views = collection.schema.views ?? [];
  const view = views.find((entry) => entry.id === viewId);
  if (!view) return { kind: "not-found", viewId };
  const workspaceRoot = opts.workspaceRoot ?? getWorkspaceRoot();
  const base = await canonicalBase(collection, workspaceRoot, safeSlug);
  const htmlPath = resolveTemplatePath(base, view.file);
  if (htmlPath === null) return { kind: "unsafe-path", viewId };
  // Distinct ids may point at the same `file` (unique ids are enforced, unique
  // files are not), so only unlink when no remaining view still references it.
  const unreferenced = views.some((entry) => entry.id !== viewId && entry.file === view.file) ? [] : [htmlPath];
  const schemaFiles = await schemaWriteTargets(collection, workspaceRoot, safeSlug);
  if (leadsOutsideWorkspace(() => [...schemaFiles, ...unreferenced].forEach(workspaceEntryPath))) return { kind: "unsafe-path", viewId };
  // Rewrite the schema BEFORE unlinking: if the write fails the request errors
  // out, but the HTML stays put and the still-registered view keeps working —
  // an orphaned `views[]` entry pointing at a deleted file would 404 forever.
  await removeViewFromSchemas(base, schemaFiles, viewId);
  for (const file of unreferenced) await unlinkIfPresent(file);
  return { kind: "ok", viewId };
}

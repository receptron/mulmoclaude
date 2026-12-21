// Project-scope skill writer. Phase 1 of #139.
//
// Writes are confined to <workspaceRoot>/.claude/skills/<slug>/SKILL.md.
// User-scope skills (~/.claude/skills/) are never touched — the
// safety boundary is enforced by always going through
// `projectSkillPath` and never accepting an arbitrary destination.
//
// `saveProjectSkill` is non-overwriting: if the slug already has a
// SKILL.md (in either scope), the call returns a `kind: "exists"`
// result and the file is left alone. The caller (REST handler /
// MCP bridge) maps this to a 409 Conflict so Claude can ask the
// user for a different name.

import { unlink, rmdir } from "node:fs/promises";
import { workspaceEntryPath } from "@mulmoclaude/core/files";
import { discoverSkills } from "./discovery.js";
import { projectSkillDir, projectSkillPath } from "./paths.js";
import { isValidSlug } from "../../utils/slug.js";
import { log } from "../../system/logger/index.js";
import { writeFileAtomic } from "../../utils/files/index.js";
import { isErrorWithCode } from "../../utils/types.js";

export interface SaveSkillInput {
  /** Workspace root (typically `~/mulmoclaude`). */
  workspaceRoot: string;
  /** Slug — also the dir name and the slash-command name. */
  name: string;
  /** YAML frontmatter `description:` value. One-line summary. */
  description: string;
  /** Markdown body following the frontmatter. May be empty. */
  body: string;
}

export type SaveResult =
  | { kind: "saved"; path: string }
  | { kind: "invalid-slug"; slug: string }
  | { kind: "missing-field"; field: "description" | "body" }
  | { kind: "exists"; name: string };

// The slug + required-field checks shared by save and update. Returns
// the error variant to return verbatim, or null when the input is
// valid. Its variants are a subset of both SaveResult and UpdateResult.
type SkillInputProblem = { kind: "invalid-slug"; slug: string } | { kind: "missing-field"; field: "description" | "body" };

function validateSkillInput(input: SaveSkillInput): SkillInputProblem | null {
  if (!isValidSlug(input.name)) return { kind: "invalid-slug", slug: input.name };
  if (typeof input.description !== "string" || input.description.trim().length === 0) {
    return { kind: "missing-field", field: "description" };
  }
  if (typeof input.body !== "string") {
    return { kind: "missing-field", field: "body" };
  }
  return null;
}

/**
 * Write a new SKILL.md atomically. Refuses to overwrite — if the
 * skill already exists at either scope, returns `kind: "exists"`.
 */
export async function saveProjectSkill(input: SaveSkillInput): Promise<SaveResult> {
  const problem = validateSkillInput(input);
  if (problem) return problem;
  const { workspaceRoot, name, description, body } = input;

  // Conflict check across BOTH scopes — we don't want to shadow a
  // user-scope skill with the same name (project would silently
  // override it via the precedence rule).
  //
  // Plugin skills are out of scope for every writer here: their names carry a
  // `<plugin>:` namespace, and `isValidSlug` rejects `:`, so no write can ever
  // name one. Reading them would only make these calls depend on the machine's
  // installed plugins.
  const existing = await discoverSkills({ workspaceRoot, includeClaudePlugins: false });
  if (existing.some((skill) => skill.name === name)) {
    return { kind: "exists", name };
  }

  const finalPath = projectSkillPath(workspaceRoot, name);
  const contents = formatSkillFile(description, body);

  // Atomic + uniqueTmp: same-FS rename is atomic on POSIX so a
  // partial write can never leave a half-baked SKILL.md visible to a
  // concurrent reader. The uniqueTmp flag guards against leftover
  // `.tmp` from a previous crashed run colliding with a new write.
  try {
    await writeFileAtomic(finalPath, contents, { uniqueTmp: true });
  } catch (err) {
    log.error("skills", "save failed", { name, error: String(err) });
    throw err;
  }

  return { kind: "saved", path: finalPath };
}

export type UpdateResult =
  | { kind: "updated"; path: string }
  | { kind: "invalid-slug"; slug: string }
  | { kind: "missing-field"; field: "description" | "body" }
  | { kind: "not-found"; name: string }
  | { kind: "user-scope"; name: string };

/**
 * Overwrite an existing project-scope SKILL.md. Refuses to touch
 * user-scope skills and rejects names that don't exist.
 */
export async function updateProjectSkill(input: SaveSkillInput): Promise<UpdateResult> {
  const problem = validateSkillInput(input);
  if (problem) return problem;
  const { workspaceRoot, name, description, body } = input;

  const existing = await discoverSkills({ workspaceRoot, includeClaudePlugins: false });
  const skill = existing.find((candidate) => candidate.name === name);
  if (!skill) return { kind: "not-found", name };
  if (skill.source === "user") return { kind: "user-scope", name };

  const finalPath = projectSkillPath(workspaceRoot, name);
  const contents = formatSkillFile(description, body);

  try {
    await writeFileAtomic(finalPath, contents, { uniqueTmp: true });
  } catch (err) {
    log.error("skills", "update failed", { name, error: String(err) });
    throw err;
  }

  return { kind: "updated", path: finalPath };
}

export interface DeleteSkillInput {
  workspaceRoot: string;
  name: string;
  /** Override the `~/.claude/skills` root the user-scope refusal
   *  guard consults. Real callers omit this and get the default
   *  `USER_SKILLS_DIR`; unit tests pass a temp dir to exercise the
   *  refusal path without touching the caller's home. */
  userDir?: string | undefined;
}

export type DeleteResult =
  { kind: "deleted"; name: string } | { kind: "invalid-slug"; slug: string } | { kind: "not-found"; name: string } | { kind: "user-scope"; name: string };

/**
 * Remove a project-scope skill (SKILL.md + its containing folder).
 * Refuses to touch the user scope even if a user skill with this
 * name exists — protects against accidental ~/.claude mutation.
 */
export async function deleteProjectSkill(input: DeleteSkillInput): Promise<DeleteResult> {
  const { workspaceRoot, name, userDir } = input;

  if (!isValidSlug(name)) return { kind: "invalid-slug", slug: name };

  // Look up the skill's effective source via discovery — if the
  // matching name is user-scope, we refuse.
  const all = await discoverSkills({ workspaceRoot, userDir, includeClaudePlugins: false });
  const skill = all.find((candidate) => candidate.name === name);
  if (!skill) return { kind: "not-found", name };
  if (skill.source === "user") return { kind: "user-scope", name };

  const dir = workspaceEntryPath(projectSkillDir(workspaceRoot, name));
  // Remove SKILL.md, then try to remove the directory if it's empty.
  // If the user has dropped extra files alongside SKILL.md (e.g. a
  // README, assets), rmdir() fails and we leave the directory in
  // place — the skill itself (the SKILL.md) is gone either way.
  try {
    await unlink(workspaceEntryPath(projectSkillPath(workspaceRoot, name)));
  } catch (err) {
    // ENOENT is fine — discovery may be stale. Anything else is
    // surfaced so the caller knows the delete didn't fully work.
    if (!isErrorWithCode(err) || err.code !== "ENOENT") throw err;
  }
  await rmdir(dir).catch(() => {
    // Dir may contain user-added files (e.g. the user dropped a
    // README.md alongside SKILL.md). Don't fail in that case —
    // the skill itself is gone.
  });

  return { kind: "deleted", name };
}

/** Compose the final SKILL.md content. Body is trimmed of trailing
 *  whitespace; a final newline is always added. */
function formatSkillFile(description: string, body: string): string {
  const escaped = escapeYamlScalar(description);
  return `---\ndescription: ${escaped}\n---\n\n${body.trimEnd()}\n`;
}

/**
 * Escape a one-line string for use as a YAML scalar value. We
 * stay defensive: if the value contains any character that could
 * confuse the parser (`:`, `#`, `'`, `"`, leading whitespace), wrap
 * it in double quotes and JSON-escape the inner content. Plain
 * ASCII text passes through unchanged so the file stays readable.
 */
function escapeYamlScalar(value: string): string {
  const oneLine = value.replace(/\r?\n/g, " ").trim();
  const needsQuoting = /[:#'"\\[\]{}>|`*&!%@?]/.test(oneLine) || /^\s|\s$/.test(oneLine) || /^(true|false|null|~|yes|no|on|off)$/i.test(oneLine);
  if (!needsQuoting) return oneLine;
  // JSON.stringify gives us escapes for `\`, `"`, control chars in
  // one shot — the result is also valid YAML when wrapped in `"..."`.
  return JSON.stringify(oneLine);
}

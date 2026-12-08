import { TOOL_NAMES } from "../../config/toolNames";

const DRAFT_SEPARATOR = "\n\n";

// Only views we ship may put text in the composer: a draft is not sent, but a
// third-party view could still stage a message the user sends without reading.
const DRAFTING_TOOLS: ReadonlySet<string> = new Set([TOOL_NAMES.presentDocument]);

export function canDraftIntoComposer(toolName: string): boolean {
  return DRAFTING_TOOLS.has(toolName);
}

/** A view's draft goes after whatever the user had already typed, never over it. */
export function appendToComposer(existing: string, draft: string): string {
  return existing.trim() === "" ? draft : `${existing.trimEnd()}${DRAFT_SEPARATOR}${draft}`;
}

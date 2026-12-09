import { createTwoFilesPatch, FILE_HEADERS_ONLY } from "diff";
import { toLf } from "./lineEndings";

const DIFF_CONTEXT_LINES = 3;
const MIN_FENCE_LENGTH = 3;
// Past this many inserted + removed lines the diff search is cut off (it grows
// quadratically and runs on the UI thread) and the full new text is sent instead.
export const MAX_DIFF_EDIT_LENGTH = 1000;

export interface ChatDraftInput {
  /** Already localised: the line above a diff, and the line above the full text. */
  leads: { diff: string; fullText: string };
  /** Name shown in the diff's `---` / `+++` headers. */
  fileName: string;
  /** What the agent last saw. */
  baseline: string;
  /** What the user has now. */
  current: string;
}

/** A backtick fence longer than any backtick run inside `body`, so a code
 *  block in the document cannot close the block early. */
// The path sits in prose outside the fence, so a control character in it
// (a newline above all) could start text the user did not write.
export function leadSafePath(path: string): string {
  return path.replace(/\p{Cc}+/gu, " ");
}

export function fenceFor(body: string): string {
  const longestRun = (body.match(/`+/g) ?? []).reduce((longest, run) => Math.max(longest, run.length), 0);
  return "`".repeat(Math.max(MIN_FENCE_LENGTH, longestRun + 1));
}

function fenced(lead: string, language: string, body: string): string {
  const fence = fenceFor(body);
  const closedBody = body.endsWith("\n") ? body : `${body}\n`;
  return [lead, "", `${fence}${language}`, `${closedBody}${fence}`, ""].join("\n");
}

/** The composer draft telling the agent what changed, or null when nothing did. */
export function buildChatDraft(input: ChatDraftInput): string | null {
  const baseline = toLf(input.baseline);
  const current = toLf(input.current);
  if (baseline === current) return null;
  const patch = createTwoFilesPatch(input.fileName, input.fileName, baseline, current, undefined, undefined, {
    context: DIFF_CONTEXT_LINES,
    headerOptions: FILE_HEADERS_ONLY,
    maxEditLength: MAX_DIFF_EDIT_LENGTH,
  });
  return patch === undefined ? fenced(input.leads.fullText, "markdown", current) : fenced(input.leads.diff, "diff", patch);
}

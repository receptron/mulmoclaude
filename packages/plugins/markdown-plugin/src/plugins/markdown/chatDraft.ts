import { createTwoFilesPatch, FILE_HEADERS_ONLY } from "diff";
import { toLf } from "./lineEndings";

const DIFF_CONTEXT_LINES = 3;
const MIN_FENCE_LENGTH = 3;

export interface ChatDraftInput {
  /** One line above the diff, already localised. */
  lead: string;
  /** Name shown in the diff's `---` / `+++` headers. */
  fileName: string;
  /** What the agent last saw. */
  baseline: string;
  /** What the user has now. */
  current: string;
}

/** A backtick fence longer than any backtick run inside `body`, so a code
 *  block in the document cannot close the diff block early. */
export function fenceFor(body: string): string {
  const longestRun = (body.match(/`+/g) ?? []).reduce((longest, run) => Math.max(longest, run.length), 0);
  return "`".repeat(Math.max(MIN_FENCE_LENGTH, longestRun + 1));
}

/** The composer draft telling the agent what changed, or null when nothing did. */
export function buildChatDraft(input: ChatDraftInput): string | null {
  const baseline = toLf(input.baseline);
  const current = toLf(input.current);
  if (baseline === current) return null;
  const patch = createTwoFilesPatch(input.fileName, input.fileName, baseline, current, undefined, undefined, {
    context: DIFF_CONTEXT_LINES,
    headerOptions: FILE_HEADERS_ONLY,
  });
  const fence = fenceFor(patch);
  const body = patch.endsWith("\n") ? patch : `${patch}\n`;
  return [input.lead, "", `${fence}diff`, `${body}${fence}`, ""].join("\n");
}

import { WIKI_ACTION } from "@mulmoclaude/core/wiki";

export interface EditablePageInput {
  action: string;
  /** The page the loaded text was read from. */
  contentSlug: string | null;
  /** The page the view is meant to show. The URL names it before its text has loaded. */
  currentSlug: string | null;
}

/** The page an edit of the text on screen may be saved to, or null when it must not be saved. */
export const editablePage = ({ action, contentSlug, currentSlug }: EditablePageInput): string | null =>
  action === WIKI_ACTION.page && contentSlug === currentSlug ? currentSlug : null;

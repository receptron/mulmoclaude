import { WIKI_ACTION, isSafeWikiSlug } from "@mulmoclaude/core/wiki";
import type { WikiDataPatch } from "./index";

/** The page file whose text is on screen. Every load makes a new object, so
 *  comparing two of them also tells whether the text was loaded again. */
export interface LoadedPage {
  readonly pageName: string;
  /** What the file holds as far as this view knows. A save names it, and the
   *  server refuses the save when the file holds anything else. */
  fileText: string;
}

/** The page a response carries, or null when it is not a page. The server names
 *  the file it read, which can differ from the name that was asked for. */
export const loadedPageOf = (data: WikiDataPatch | undefined, requested: string | null): LoadedPage | null => {
  if (data?.action !== WIKI_ACTION.page) return null;
  const pageName = data.pageName ?? requested;
  return isSafeWikiSlug(pageName) ? { pageName, fileText: data.content ?? "" } : null;
};

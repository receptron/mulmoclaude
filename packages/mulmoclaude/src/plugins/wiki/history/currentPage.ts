import type { LoadedPage } from "../loadedPage";

export interface PageText {
  readonly body: string;
  readonly meta: Record<string, unknown>;
}

/** The text on screen, or null when it is not the text of `slug`: that page may
 *  still be loading, or the server may have answered with a similar one. Case is
 *  ignored: a link may spell the page differently, and its history is still found
 *  where file names ignore case. */
export const currentTextOf = (slug: string | null, loadedPage: LoadedPage | null, onScreen: PageText): PageText | null =>
  loadedPage !== null && loadedPage.pageName.toLowerCase() === slug?.toLowerCase() ? onScreen : null;

import type { LoadedPage } from "../loadedPage";

export interface PageText {
  readonly body: string;
  readonly meta: Record<string, unknown>;
}

/** The text on screen, or null when it is not the text of `slug`: that page may
 *  still be loading, or the server may have answered with a similar one. */
export const currentTextOf = (slug: string | null, loadedPage: LoadedPage | null, onScreen: PageText): PageText | null =>
  loadedPage !== null && loadedPage.pageName === slug ? onScreen : null;

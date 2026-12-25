import type { LoadedPage } from "../loadedPage";

export interface PageText {
  readonly body: string;
  readonly meta: Record<string, unknown>;
}

/** The text on screen, or null when it is not the text of `slug`: that page may
 *  still be loading, or the server may have answered with a similar one. The case
 *  counts too: `Alpha` and `alpha` can be two pages with two histories. */
export const currentTextOf = (slug: string | null, loadedPage: LoadedPage | null, onScreen: PageText): PageText | null =>
  loadedPage !== null && loadedPage.pageName === slug ? onScreen : null;

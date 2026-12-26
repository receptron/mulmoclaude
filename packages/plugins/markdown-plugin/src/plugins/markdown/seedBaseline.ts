import type { BaselineStore } from "./chatBaseline";

export interface Baseline {
  key: string;
  text: string;
}

export interface LoadedDocument {
  key: string;
  text: string;
  /** Make the loaded text the baseline even when one is stored. */
  adopt: boolean;
  /** Whether the host listens for the Chat button's draft. */
  canChat: boolean;
}

/** After a load: keep the stored baseline, or start one from what loaded.
 *  Only the Chat button reads a baseline, so without it the document's text is
 *  not copied into the browser's storage. */
export function seedBaseline(store: BaselineStore, loaded: LoadedDocument): Baseline | null {
  if (!loaded.canChat) return null;
  const stored = store.get(loaded.key);
  const text = loaded.adopt || stored === null ? loaded.text : stored;
  if (text !== stored) store.set(loaded.key, text);
  return { key: loaded.key, text };
}

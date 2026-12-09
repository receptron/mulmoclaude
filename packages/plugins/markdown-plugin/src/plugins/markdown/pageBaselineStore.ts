import { createBaselineStore, type BaselineStorage, type BaselineStore } from "./chatBaseline";

function browserStorage(): BaselineStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let store: BaselineStore | null = null;

/** One store for the page, so its in-memory fallback outlives a remounted card. */
export function pageBaselineStore(): BaselineStore {
  store ??= createBaselineStore(browserStorage());
  return store;
}

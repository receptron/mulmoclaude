// The serialised save queue behind wiki task-checkbox toggles (#775),
// extracted from useWikiPageSave so its intricate ordering rules can be
// unit-tested without a Vue runtime. The composable keeps only the DOM /
// optimistic-update glue; every decision below is pure control flow over
// injected dependencies.
//
// The rules, in one place:
//   - Each click queues onto the previous save (a slow network can't
//     reorder writes).
//   - A save is sent only while the text it was made from is still the text on
//     screen. Loading any page, the same one included, abandons the saves
//     still waiting and ignores the result of the one in flight.
//   - A save names the text the file is expected to hold, so one that would
//     overwrite a change made elsewhere fails instead.
//   - On failure the page is reloaded, which abandons the waiting saves the
//     same way: they were made from the state the reload discarded. If the
//     reload fails, that state is still on screen and they are sent.
//   - The chain is self-healing: a rejected persist must not leave the
//     chain permanently rejected (which would silently drop every later
//     click).
//   - A persist that THROWS (rather than returning `{ ok: false }`) is
//     converted to a network-level failure so it still reaches onError,
//     instead of being swallowed silently by the self-healing `.catch`.

import { errorMessage } from "../../utils/errors";
import type { LoadedPage } from "./loadedPage";

export interface SaveResult {
  ok: boolean;
  /** 0 for a network-level failure, else the HTTP status. */
  status: number;
  error: string;
  /** The file's text after a successful save; the server adds date fields to it. */
  fileText?: string | undefined;
}

export interface TaskSaveQueueDeps {
  /** Perform the actual save. Returns a discriminated ok/err result. */
  persist: (page: LoadedPage, content: string) => Promise<SaveResult>;
  /** Reload canonical page state after a failed save. */
  refresh: () => Promise<unknown>;
  /** Whether the text on screen still comes from this load — read at each checkpoint. */
  isLoaded: (page: LoadedPage) => boolean;
  /** Surface a save failure to the user. */
  onError: (message: string) => void;
  /** Clear any prior error after a successful save. */
  onSuccess: () => void;
}

export interface TaskSaveQueue {
  /** Queue a save of `content`, made from the text of `page`, onto the serialised chain. */
  queueSave: (page: LoadedPage, content: string) => void;
}

export function createTaskSaveQueue(deps: TaskSaveQueueDeps): TaskSaveQueue {
  let chain: Promise<unknown> = Promise.resolve();

  async function persistOne(page: LoadedPage, content: string): Promise<void> {
    if (!deps.isLoaded(page)) return;
    const result = await runPersist(page, content);
    if (result.fileText !== undefined) page.fileText = result.fileText;
    if (!deps.isLoaded(page)) return;

    if (!result.ok) {
      deps.onError(result.status === 0 ? result.error : `Wiki save failed (${result.status}): ${result.error}`);
      await deps.refresh();
      return;
    }
    deps.onSuccess();
  }

  // Never rejects: a throw from the injected persist becomes a status-0
  // failure so persistOne's failure path (onError + refresh) handles it.
  async function runPersist(page: LoadedPage, content: string): Promise<SaveResult> {
    try {
      return await deps.persist(page, content);
    } catch (err) {
      return { ok: false, status: 0, error: errorMessage(err) };
    }
  }

  function queueSave(page: LoadedPage, content: string): void {
    // `.catch` keeps the chain self-healing: an uncaught rejection would
    // leave the chain permanently rejected and silently drop every later
    // click. The error is already surfaced via onError inside persistOne.
    chain = chain.then(() => persistOne(page, content)).catch(() => undefined);
  }

  return { queueSave };
}

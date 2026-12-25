import type { Ref } from "vue";
import { useI18n } from "vue-i18n";
import { WIKI_ACTION } from "@mulmoclaude/core/wiki";
import { apiPost } from "../../../utils/api";
import { errorMessage } from "../../../utils/errors";
import { computeToggledContent } from "../helpers";
import type { LoadedPage } from "../loadedPage";
import { createTaskSaveQueue, type SaveResult } from "../taskSaveQueue";

interface WikiPageSaveDeps {
  action: Ref<string>;
  content: Ref<string>;
  loadedPage: Readonly<Ref<LoadedPage | null>>;
  navError: Ref<string | null>;
  endpointBase: string;
  /** The base dir the page body is rendered with. */
  baseDir: Readonly<Ref<string>>;
  refresh: () => Promise<boolean>;
  /** After a save, only while the saved page is still the loaded one. */
  onSaved: () => void;
}

export interface WikiPageSave {
  onTaskCheckboxClick: (event: MouseEvent, target: HTMLInputElement) => void;
}

function revert(target: HTMLInputElement): void {
  target.checked = !target.checked;
}

// Thin DOM/optimistic-update glue over the pure `createTaskSaveQueue`, which
// owns the serialisation + reload + page-switch rules (#775). This composable
// only wires the wiki API, i18n, and the checkbox event into that queue.
export function useWikiPageSave(deps: WikiPageSaveDeps): WikiPageSave {
  const { t } = useI18n();

  const queue = createTaskSaveQueue({
    persist: async (page, content): Promise<SaveResult> => {
      // apiPost already encodes network failures as { ok:false, status:0 },
      // but guard the fetch call anyway (repo rule: handle throws too).
      try {
        const response = await apiPost<{ data?: { content?: string } }>(deps.endpointBase, {
          action: WIKI_ACTION.save,
          pageName: page.pageName,
          content,
          baseContent: page.fileText,
        });
        if (!response.ok) return { ok: false, status: response.status, error: response.error };
        return { ok: true, status: 200, error: "", fileText: response.data.data?.content };
      } catch (err) {
        return { ok: false, status: 0, error: errorMessage(err) };
      }
    },
    refresh: () => deps.refresh(),
    isLoaded: (page) => deps.loadedPage.value === page,
    onError: (message) => {
      deps.navError.value = message;
    },
    onSuccess: () => {
      deps.navError.value = null;
      deps.onSaved();
    },
  });

  function onTaskCheckboxClick(event: MouseEvent, target: HTMLInputElement): void {
    const root = event.currentTarget;
    const page = deps.loadedPage.value;
    // Only the live page view persists toggles; everything else is read-only.
    if (deps.action.value !== WIKI_ACTION.page || !page || !(root instanceof HTMLElement)) {
      revert(target);
      return;
    }

    const result = computeToggledContent(target, root, deps.content.value, deps.baseDir.value);
    if (result.status !== "toggled") {
      // `mismatch` = the click cannot be traced to a source line; surface it.
      // `skip` reverts silently (target not among the tasks).
      if (result.status === "mismatch") deps.navError.value = t("pluginWiki.taskCountMismatch");
      revert(target);
      return;
    }

    // Optimistic local update — re-render is driven by content's watcher.
    deps.content.value = result.content;
    deps.navError.value = null;
    queue.queueSave(page, result.content);
  }

  return { onTaskCheckboxClick };
}

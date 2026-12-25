// The reactive shell around the hold-while-editing rule: which refetch runs, for
// which collection, and when (packages/plugins/collection-plugin/src/vue/composables).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRenderer, defineComponent, nextTick, ref } from "vue";

import type { EditState } from "@mulmoclaude/core/collection";
import { LIVE_REFRESH_DEBOUNCE_MS } from "../../../../plugins/collection-plugin/src/vue/liveRefresh";
import { useLiveCollectionRefresh } from "../../../../plugins/collection-plugin/src/vue/composables/useLiveCollectionRefresh";
import type { CollectionUi } from "../../../../plugins/collection-plugin/src/vue/uiContext";

const draft = (): EditState => ({ mode: "create", text: {}, bool: {}, boolOriginallyPresent: {}, boolTouched: {}, table: {}, originalId: null });

/** Runs the composable inside a component that renders nothing. */
function inComponent<T>(setup: () => T): { api: T; unmount: () => void } {
  const nothing = (): null => null;
  const noop = (): void => {};
  const renderer = createRenderer<object, object>({
    patchProp: noop,
    insert: noop,
    remove: noop,
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText: noop,
    setElementText: noop,
    parentNode: nothing,
    nextSibling: nothing,
  });
  const made: { api?: T } = {};
  const app = renderer.createApp(
    defineComponent({
      setup: () => {
        made.api = setup();
        return nothing;
      },
    }),
  );
  app.mount({});
  assert.ok(made.api);
  return { api: made.api, unmount: () => app.unmount() };
}

function start() {
  const activeSlug = ref<string | undefined>("todos");
  const editing = ref<EditState | null>(null);
  const calls: string[] = [];
  const spy = (name: string) => async (slug: string) => {
    calls.push(`${name} ${slug}`);
  };
  const changed: { fire: () => void } = { fire: () => {} };
  const subscribeChanges = (_slug: string, onChange: () => void) => {
    changed.fire = onChange;
    return () => {};
  };
  const cui = { subscribeChanges } as unknown as CollectionUi;
  const { api, unmount } = inComponent(() => useLiveCollectionRefresh({ activeSlug, editing, cui, refreshItemsInPlace: spy("live") }));
  const reload = (slug: string) => api.reloadUnlessEditing(slug, spy("now"), spy("held"));
  const remoteChange = async () => {
    changed.fire();
    await new Promise((resolve) => setTimeout(resolve, LIVE_REFRESH_DEBOUNCE_MS * 2));
  };
  return { activeSlug, editing, calls, reload, remoteChange, dropHeldRefetch: api.dropHeldRefetch, unmount };
}

describe("useLiveCollectionRefresh", () => {
  it("runs the immediate reload when no form is open", async () => {
    const view = start();
    await view.reload("todos");
    assert.deepEqual(view.calls, ["now todos"]);
    view.unmount();
  });

  it("runs the held reload once, when the form closes", async () => {
    const view = start();
    view.editing.value = draft();
    await view.reload("todos");
    await view.reload("todos");
    assert.deepEqual(view.calls, []);
    view.editing.value = null;
    await nextTick();
    view.editing.value = draft();
    await nextTick();
    view.editing.value = null;
    await nextTick();
    assert.deepEqual(view.calls, ["held todos"]);
    view.unmount();
  });

  it("keeps an operation's held reload when a remote change comes on top", async () => {
    const view = start();
    view.editing.value = draft();
    await view.reload("todos");
    await view.remoteChange();
    view.editing.value = null;
    await nextTick();
    assert.deepEqual(view.calls, ["held todos"]);
    view.unmount();
  });

  it("an operation's held reload takes the place of a held remote change", async () => {
    const view = start();
    view.editing.value = draft();
    await view.remoteChange();
    await view.reload("todos");
    view.editing.value = null;
    await nextTick();
    assert.deepEqual(view.calls, ["held todos"]);
    view.unmount();
  });

  it("holds a remote change, and runs it at once with no form open", async () => {
    const view = start();
    await view.remoteChange();
    assert.deepEqual(view.calls, ["live todos"]);
    view.editing.value = draft();
    await view.remoteChange();
    assert.deepEqual(view.calls, ["live todos"]);
    view.editing.value = null;
    await nextTick();
    assert.deepEqual(view.calls, ["live todos", "live todos"]);
    view.unmount();
  });

  it("does nothing for a collection the view has left, held or not", async () => {
    const view = start();
    view.editing.value = draft();
    await view.reload("todos");
    view.activeSlug.value = "other";
    await nextTick();
    await view.reload("todos");
    view.editing.value = null;
    await nextTick();
    await view.reload("todos");
    assert.deepEqual(view.calls, []);
    view.unmount();
  });

  it("a reload held for the collection left does not stand in for the next one's change", async () => {
    const view = start();
    view.editing.value = draft();
    await view.reload("todos");
    view.activeSlug.value = "other";
    await nextTick();
    await view.remoteChange();
    view.editing.value = null;
    await nextTick();
    assert.deepEqual(view.calls, ["live other"]);
    view.unmount();
  });

  it("forgets a held reload when told to", async () => {
    const view = start();
    view.editing.value = draft();
    await view.reload("todos");
    view.dropHeldRefetch();
    view.editing.value = null;
    await nextTick();
    assert.deepEqual(view.calls, []);
    view.unmount();
  });
});

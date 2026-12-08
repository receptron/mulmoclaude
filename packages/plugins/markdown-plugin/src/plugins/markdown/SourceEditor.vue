<template>
  <div ref="hostRef" class="source-editor" data-testid="markdown-source-editor"></div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Compartment, EditorSelection, EditorState, type Extension } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { markdown } from "@codemirror/lang-markdown";

const props = defineProps<{
  modelValue: string;
  editorLabel: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
  save: [];
  scroll: [];
}>();

const hostRef = ref<HTMLElement | null>(null);
let view: EditorView | null = null;
// Set while a new `modelValue` is pushed in, so that update is not emitted
// straight back as if the user had typed it.
let applyingExternal = false;
const labelCompartment = new Compartment();

// CodeMirror's document joins lines with "\n" whatever the input used, so a
// CRLF `modelValue` never equals `doc.toString()`; comparing raw strings would
// replace the document on every prop change.
const toLf = (text: string): string => text.replace(/\r\n?/g, "\n");

const labelExtension = (label: string): Extension => EditorView.contentAttributes.of({ "aria-label": label });

function saveCommand(): boolean {
  emit("save");
  return true;
}

function emitUserEdits(): Extension {
  return EditorView.updateListener.of((update) => {
    if (update.docChanged && !applyingExternal) emit("update:modelValue", update.state.doc.toString());
  });
}

function buildExtensions(): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    history(),
    drawSelection(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    markdown(),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    EditorView.lineWrapping,
    keymap.of([{ key: "Mod-s", run: saveCommand, preventDefault: true }, ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
    labelCompartment.of(labelExtension(props.editorLabel)),
    emitUserEdits(),
  ];
}

onMounted(() => {
  if (!hostRef.value) return;
  view = new EditorView({
    parent: hostRef.value,
    state: EditorState.create({ doc: props.modelValue, extensions: buildExtensions() }),
  });
  view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
});

onBeforeUnmount(() => {
  view?.scrollDOM.removeEventListener("scroll", onScroll);
  view?.destroy();
  view = null;
});

function onScroll(): void {
  emit("scroll");
}

watch(
  () => props.modelValue,
  (next) => {
    if (!view || toLf(next) === view.state.doc.toString()) return;
    applyingExternal = true;
    try {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    } finally {
      applyingExternal = false;
    }
  },
);

watch(
  () => props.editorLabel,
  (label) => view?.dispatch({ effects: labelCompartment.reconfigure(labelExtension(label)) }),
);

/** The element that scrolls — what the View's scroll sync reads and writes. */
function scrollElement(): HTMLElement | null {
  return view?.scrollDOM ?? null;
}

/** Where each offset's line starts, measured from the top of the document,
 *  plus the document's full height — the same frame `scrollTop` counts in. */
function offsetTops(offsets: readonly number[]): { tops: number[]; contentHeight: number } | null {
  if (!view || offsets.length === 0) return null;
  const editor = view;
  const clamp = (offset: number): number => Math.max(0, Math.min(editor.state.doc.length, offset));
  return { tops: offsets.map((offset) => editor.lineBlockAt(clamp(offset)).top), contentHeight: editor.contentHeight };
}

/** Put the caret at `offset` and scroll its line to the top of the box. */
function revealOffset(offset: number): void {
  if (!view) return;
  const anchor = Math.max(0, Math.min(view.state.doc.length, offset));
  view.dispatch({ selection: EditorSelection.cursor(anchor), effects: EditorView.scrollIntoView(anchor, { y: "start" }) });
  view.focus();
}

defineExpose({ scrollElement, offsetTops, revealOffset });
</script>

<style scoped>
.source-editor {
  display: flex;
  min-height: 0;
  background: var(--bg-input, #ffffff);
  border: 1px solid var(--border, #ccc);
  border-radius: 4px;
  overflow: hidden;
}

.source-editor:focus-within {
  border-color: var(--accent, #4caf50);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent, #4caf50) 10%, transparent);
}

.source-editor :deep(.cm-editor) {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  color: var(--text, #1f2937);
  font-size: 0.9rem;
}

.source-editor :deep(.cm-editor.cm-focused) {
  outline: none;
}

/* MulmoTerminal's xterm stack, as the textarea this replaces used: Latin first,
   then the CJK tail with Japanese ahead so kanji don't get mainland glyphs. */
.source-editor :deep(.cm-scroller) {
  font-family:
    "JetBrains Mono", "Fira Code", Menlo, Consolas, "Noto Sans Mono CJK JP", "Hiragino Sans", "BIZ UDGothic", "MS Gothic", IPAGothic, "Noto Sans Mono CJK KR",
    "Malgun Gothic", "Noto Sans Mono CJK SC", "Microsoft YaHei", "Noto Sans Mono CJK TC", "Microsoft JhengHei", monospace;
  line-height: 1.5;
}

.source-editor :deep(.cm-gutters) {
  background: var(--bg-subtle, #f5f5f5);
  color: var(--text-dim, #9e9e9e);
  border-right: 1px solid var(--border, #e0e0e0);
}
</style>

<template>
  <div class="html-container">
    <div class="px-4 py-2 border-b border-[var(--border,var(--color-gray-100))] shrink-0 flex items-center justify-between gap-2">
      <span class="text-sm font-medium text-[var(--text-secondary,var(--color-gray-700))] truncate">{{ title ?? t.untitled }}</span>
      <div class="flex items-center gap-2 shrink-0">
        <button
          v-if="filePath"
          class="px-2 py-1 text-xs rounded border border-[var(--border,var(--color-gray-300))] text-[var(--text-muted,var(--color-gray-500))] hover:bg-[var(--bg-hover,var(--color-gray-50))] disabled:opacity-50"
          :disabled="sourceLoading"
          :title="t.reload"
          :aria-label="t.reload"
          data-testid="present-html-reload"
          @click="reloadFromDisk"
        >
          <span class="material-icons text-sm align-middle">refresh</span>
        </button>
        <button
          class="px-2 py-1 text-xs rounded border border-[var(--border,var(--color-gray-300))] text-[var(--text-muted,var(--color-gray-500))] hover:bg-[var(--bg-hover,var(--color-gray-50))] disabled:opacity-50"
          :title="t.downloadZip"
          :disabled="downloading || !filePath"
          data-testid="present-html-download"
          @click="downloadZip"
        >
          <span class="material-icons text-sm align-middle">download</span>
          {{ t.download }}
        </button>
        <button
          class="px-2 py-1 text-xs rounded border border-[var(--border,var(--color-gray-300))] text-[var(--text-muted,var(--color-gray-500))] hover:bg-[var(--bg-hover,var(--color-gray-50))]"
          :title="t.saveAsPdf"
          @click="printToPdf"
        >
          <span class="material-icons text-sm align-middle">picture_as_pdf</span>
          {{ t.pdf }}
        </button>
      </div>
    </div>
    <div v-if="downloadError" class="download-error" role="alert">{{ t.downloadError(downloadError) }}</div>
    <div
      v-if="sentNotice"
      class="px-4 py-1.5 border-b border-[var(--border,var(--color-green-200))] bg-[var(--bg-subtle,var(--color-green-50))] shrink-0 text-sm text-[var(--text-secondary,var(--color-green-800))]"
      role="status"
      data-testid="present-html-submit-sent"
    >
      {{ t.submitSent }}
    </div>
    <div
      v-if="submission"
      class="px-4 py-3 border-b border-[var(--border,var(--color-blue-200))] bg-[var(--bg-subtle,var(--color-blue-50))] shrink-0 flex flex-col gap-2"
      data-testid="present-html-submit"
    >
      <div class="text-sm font-medium text-[var(--text,var(--color-gray-800))]">{{ t.submitTitle }}</div>
      <div class="text-xs text-[var(--text-secondary,var(--color-gray-600))]">{{ t.submitHint }}</div>
      <div v-if="sendFailed" class="text-xs text-red-700" role="alert" data-testid="present-html-submit-failed">{{ t.submitFailed }}</div>
      <textarea
        v-model="submission.text"
        :maxlength="MAX_SUBMIT_TEXT_CHARS"
        spellcheck="false"
        class="w-full h-32 p-2 text-sm font-mono bg-[var(--bg-input,var(--color-white))] border border-[var(--border,var(--color-gray-300))] rounded resize-y focus:outline-none focus:border-[var(--accent,var(--color-blue-500))]"
        data-testid="present-html-submit-text"
      ></textarea>
      <div class="flex justify-end gap-2">
        <button
          class="px-3 py-1 text-sm rounded border border-[var(--border,var(--color-gray-300))] text-[var(--text-secondary,var(--color-gray-600))] hover:bg-[var(--bg-hover,var(--color-gray-100))]"
          data-testid="present-html-submit-discard"
          @click="discard"
        >
          {{ t.submitDiscard }}
        </button>
        <button
          class="px-3 py-1 text-sm rounded bg-[var(--accent-bg,var(--color-blue-600))] text-[var(--on-accent,var(--color-white))] hover:bg-[var(--accent-bg-hover,var(--color-blue-700))] disabled:opacity-50"
          :disabled="submission.text.trim() === ''"
          data-testid="present-html-submit-send"
          @click="sendHeld"
        >
          {{ t.submitSend }}
        </button>
      </div>
    </div>
    <div v-else-if="rejectedTooLong" class="px-4 py-2 border-b border-red-200 bg-red-50 shrink-0 flex items-center justify-between gap-2" role="alert">
      <span class="text-sm text-red-800">{{ t.submitTooLong(MAX_SUBMIT_TEXT_CHARS) }}</span>
      <button class="px-2 py-1 text-xs rounded border border-red-300 text-red-700 hover:bg-red-100" @click="discard">{{ t.submitDiscard }}</button>
    </div>
    <div class="iframe-wrapper">
      <iframe
        v-if="frameSrc"
        :key="frameKey"
        ref="frame"
        data-testid="present-html-iframe"
        @load="discard"
        :src="framedSrc"
        sandbox="allow-scripts"
        class="w-full h-full border-0"
      />
      <div v-else class="h-full flex items-center justify-center text-sm text-[var(--text-muted,var(--color-gray-500))]">
        {{ t.untitled }}
      </div>
    </div>

    <div class="bottom-bar-wrapper">
      <details ref="sourceDetails" class="html-source" @toggle="onDetailsToggle">
        <summary>{{ t.editSource }}</summary>
        <div v-if="sourceError" class="load-error-banner" role="alert">
          {{ t.sourceError(sourceError) }}
        </div>
        <textarea
          v-model="editableHtml"
          :disabled="sourceLoading"
          :placeholder="sourceLoading ? t.loadingSource : ''"
          spellcheck="false"
          class="html-editor"
        ></textarea>
        <div class="editor-actions">
          <button class="apply-btn" :disabled="!hasChanges || saving || sourceLoading" @click="applyHtml">
            {{ saving ? t.saving : t.applyChanges }}
          </button>
          <button class="cancel-btn" @click="cancelEdit">{{ t.cancel }}</button>
        </div>
        <p v-if="saveError" class="save-error" role="alert">{{ t.saveError(saveError) }}</p>
      </details>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRuntime, type ToolResultComplete } from "gui-chat-protocol/vue";
import type { PresentHtmlData } from "../core/types";
import { readLoadHtmlResult, readPackHtmlResult, readSaveHtmlResult } from "../core/contract";
import { htmlArtifactPreviewUrl } from "../core/paths";
import { useT } from "../lang";
import { buildPrintCspContent } from "./previewCsp";
import { useFileWatch } from "@mulmoclaude/core/plugin-vue";
import { errorMessage } from "@mulmoclaude/common";
import { MAX_SUBMIT_TEXT_CHARS } from "../core/submitMessage";
import { useHtmlSubmit, type SendText } from "./useHtmlSubmit";
import { submitModeOfResult, withSubmitKey } from "../core/submitMode";

const runtime = useRuntime();
const t = useT();

const props = defineProps<{
  selectedResult: ToolResultComplete<PresentHtmlData>;
  sendTextMessage?: SendText;
}>();

const frame = ref<HTMLIFrameElement>();
const { submission, rejectedTooLong, sendFailed, sentNotice, discard, sendHeld } = useHtmlSubmit(frame, {
  mode: () => directMode.value,
  expectedKey: () => (directMode.value ? submitKey.value : undefined),
  sender: () => props.sendTextMessage,
});

const PRINT_STYLE_CSS = `@media print {
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { width: 100% !important; margin: 0 !important; padding: 8px !important; }
  @page { margin: 10mm; }
}`;

// Inline auto-print script tags injected into the hidden print iframe. Both
// tags are built by concatenation so the raw open/close-script byte sequences
// never appear verbatim in this SFC source (the Vue SFC parser would otherwise
// misread them).
const PRINT_SCRIPT_OPEN_TAG = `<` + `script>`;
const PRINT_SCRIPT_CLOSE_TAG = `<` + `/script>`;
const PRINT_AUTO_SCRIPT = `${PRINT_SCRIPT_OPEN_TAG}addEventListener("load", () => setTimeout(() => window.print(), 100));${PRINT_SCRIPT_CLOSE_TAG}`;

const data = computed(() => props.selectedResult.data);
const title = computed(() => data.value?.title);
const filePath = computed(() => data.value?.filePath ?? null);

// `version` bumps to the post-write `mtimeMs` whenever any tab / the agent loop
// rewrites this file. Wired to the iframe `:src` as `?v=<mtime>` so the browser
// cache-busts the stale page.
const { version: previewVersion } = useFileWatch(filePath);

// Prefer the host-injected served URL (`data.previewUrl`) when present — a host
// can serve `artifacts/html/…` at a custom path. Otherwise derive the default
// `/artifacts/html/…` URL from `filePath` so already-presented results (whose
// stored data predates `previewUrl`) still render. Relative asset refs resolve
// against this real URL. Single source for BOTH the iframe render and the print
// base href, so they stay in lockstep for pre-`previewUrl` artifacts.
const previewBaseUrl = computed(() => data.value?.previewUrl ?? htmlArtifactPreviewUrl(filePath.value));

// Bumped by the manual reload button. Kept separate from `previewVersion`
// (which mirrors the file's mtime) so a click still cache-busts the iframe
// when the bytes on disk did not change — or when no file-change event was
// heard at all.
const reloadNonce = ref(0);

// A new iframe element per page and per result: its Window is what a submit is matched against, and
// a reused element keeps the same Window across a navigation, so a message the previous document
// queued would otherwise be judged by the next result's mode.
const directMode = computed(() => submitModeOfResult(data.value));

const frameKey = computed(() => `${props.selectedResult.uuid}|${frameSrc.value ?? ""}`);

// A fresh key for each frame document, recomputed only when frameKey changes. It reaches the page
// through its URL fragment and only a direct page is given one.
const submitKey = computed(() => (frameKey.value ? crypto.randomUUID() : ""));
const framedSrc = computed(() => {
  const src = frameSrc.value;
  if (!src) return undefined;
  return directMode.value ? withSubmitKey(src, submitKey.value) : src;
});

const frameSrc = computed(() => {
  const base = previewBaseUrl.value;
  if (!base) return null;
  const query = [previewVersion.value > 0 ? `v=${previewVersion.value}` : null, reloadNonce.value > 0 ? `r=${reloadNonce.value}` : null].filter(Boolean);
  return query.length > 0 ? `${base}?${query.join("&")}` : base;
});

const sourceDetails = ref<HTMLDetailsElement>();
// Keyed by filePath so a remounted/reused View instance with a different
// selectedResult does not return stale source.
const sourceCache = ref<Record<string, string>>({});
const sourceLoading = ref(false);
const sourceError = ref<string | null>(null);
const editableHtml = ref("");
const saving = ref(false);
const saveError = ref<string | null>(null);
const downloading = ref(false);
const downloadError = ref<string | null>(null);

// Decode the base64 zip returned by the host into a Blob and trigger a
// browser download — keeps the transport JSON-safe over `dispatch`.
function triggerBlobDownload(zipBase64: string, filename: string) {
  const bytes = Uint8Array.from(atob(zipBase64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function downloadZip() {
  const path = filePath.value;
  if (!path || downloading.value) return;
  downloading.value = true;
  downloadError.value = null;
  try {
    const { zipBase64, filename } = await runtime.dispatch({ kind: "packHtml", path }, readPackHtmlResult);
    triggerBlobDownload(zipBase64, filename);
  } catch (err) {
    downloadError.value = errorMessage(err);
  } finally {
    downloading.value = false;
  }
}

const cachedSource = computed(() => (filePath.value ? (sourceCache.value[filePath.value] ?? null) : null));
const hasChanges = computed(() => cachedSource.value !== null && editableHtml.value !== cachedSource.value);

// Generation counter for in-flight source loads. The path check alone lets
// two reads of the SAME file (a reload click racing the file-change watcher)
// commit out of order, so every commit is also gated on being the latest.
let sourceRequestId = 0;

async function fetchSource(): Promise<string | null> {
  const path = filePath.value;
  if (!path) return null;
  const hit = sourceCache.value[path];
  if (hit !== undefined) return hit;
  const requestId = ++sourceRequestId;
  sourceLoading.value = true;
  sourceError.value = null;
  try {
    const { html } = await runtime.dispatch({ kind: "loadHtml", path }, readLoadHtmlResult);
    // Stale-response guard: only commit if the user hasn't navigated away
    // and no newer read has started.
    if (filePath.value === path && requestId === sourceRequestId) {
      sourceCache.value = { ...sourceCache.value, [path]: html };
      // Seed the editor only if the user hasn't started typing — avoids
      // clobbering an in-progress edit if a refetch races with input.
      if (editableHtml.value === "") {
        editableHtml.value = html;
      }
    }
    return html;
  } catch (err) {
    if (filePath.value === path && requestId === sourceRequestId) {
      sourceError.value = errorMessage(err);
    }
    return null;
  } finally {
    if (filePath.value === path && requestId === sourceRequestId) {
      sourceLoading.value = false;
    }
  }
}

function onDetailsToggle(event: Event) {
  const { open } = event.target as HTMLDetailsElement;
  if (open) {
    saveError.value = null;
    editableHtml.value = cachedSource.value ?? "";
    if (cachedSource.value === null) {
      void fetchSource();
    }
  } else {
    editableHtml.value = cachedSource.value ?? "";
    saveError.value = null;
  }
}

function cancelEdit() {
  if (sourceDetails.value) sourceDetails.value.open = false;
}

async function applyHtml() {
  const path = filePath.value;
  if (!path) return;
  saveError.value = null;
  saving.value = true;
  try {
    await runtime.dispatch({ kind: "saveHtml", path, html: editableHtml.value }, readSaveHtmlResult);
    // Commit the just-saved text as canonical so the editor doesn't refetch
    // over its own write when the file-change event arrives. Iframe cache-bust
    // happens via `previewVersion` when the event lands.
    sourceCache.value = { ...sourceCache.value, [path]: editableHtml.value };
    if (sourceDetails.value) sourceDetails.value.open = false;
  } catch (err) {
    saveError.value = errorMessage(err);
  } finally {
    saving.value = false;
  }
}

// Reset the editor when the user navigates to a different result so stale text
// doesn't carry over. `previewVersion` resets inside the composable when
// `filePath` flips.
watch(filePath, () => {
  if (sourceDetails.value) sourceDetails.value.open = false;
  editableHtml.value = "";
  saveError.value = null;
  sourceError.value = null;
  reloadNonce.value = 0;
  // A read still in flight for the previous file skips its own `finally`
  // (the path no longer matches), so clear the flag here — otherwise the
  // reload button stays disabled on the newly selected file.
  sourceLoading.value = false;
});

// Remote write detected: invalidate the editor's cached source so the next read
// goes back to disk. If the edit panel is open AND the user has no pending
// changes, silently refresh `editableHtml`; otherwise leave their edits alone.
async function invalidateSource(path: string) {
  // Snapshot dirtiness BEFORE invalidating the cache — `hasChanges` depends on
  // `cachedSource`, which flips to null the moment we delete the entry. Keep
  // the text the editor holds right now too: the user can type during the
  // await, and only an untouched buffer may be overwritten with disk content.
  const wasDirty = hasChanges.value;
  const textAtRequest = editableHtml.value;
  const next = { ...sourceCache.value };
  Reflect.deleteProperty(next, path);
  sourceCache.value = next;
  if (sourceDetails.value?.open === true) {
    const fresh = await fetchSource();
    if (fresh !== null && !wasDirty && editableHtml.value === textAtRequest) {
      editableHtml.value = fresh;
    }
  }
}

watch(previewVersion, async (current, previous) => {
  if (current === 0 || current === previous) return;
  const path = filePath.value;
  if (!path) return;
  await invalidateSource(path);
});

// Manual refresh: re-render the iframe from disk and drop the cached source so
// the edit panel reads the file again. The file-change subscription already
// does this on writes it hears about — this is the explicit escape hatch.
async function reloadFromDisk() {
  const path = filePath.value;
  if (!path) return;
  reloadNonce.value += 1;
  await invalidateSource(path);
}

// Build the print-mode HTML by injecting four pieces into <head>: a `<base href>`
// so relative refs resolve against the file's real URL, a `<meta CSP>` with the
// explicit origin (srcdoc is opaque-origin so `'self'` wouldn't match), the
// print stylesheet, and the auto-print script. Match `</head>`
// case-insensitively (same convention as the preview CSP wrapper).
const HEAD_CLOSE_RE = /<\/head\s*>/i;

function buildPrintableHtml(sourceHtml: string, baseHrefDir: string): string {
  const cspContent = buildPrintCspContent(window.location.origin);
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${cspContent}">`;
  const baseTag = `<base href="${baseHrefDir}">`;
  const styleTag = `<style>${PRINT_STYLE_CSS}</style>`;
  const injection = `${baseTag}${cspMeta}${styleTag}${PRINT_AUTO_SCRIPT}`;
  const match = HEAD_CLOSE_RE.exec(sourceHtml);
  if (match) {
    return sourceHtml.replace(match[0], `${injection}${match[0]}`);
  }
  return `<head>${injection}</head>${sourceHtml}`;
}

// Strip the filename from the host-served preview URL:
// `/artifacts/html/2026/04/page.html` -> `/artifacts/html/2026/04/`
function printableBaseHrefDir(previewUrlValue: string): string {
  const lastSlash = previewUrlValue.lastIndexOf("/");
  return lastSlash >= 0 ? previewUrlValue.slice(0, lastSlash + 1) : previewUrlValue;
}

async function printToPdf() {
  // Same fallback source as `frameSrc` — print must work for legacy results
  // that have no persisted `previewUrl`, exactly like the iframe render.
  const url = previewBaseUrl.value;
  if (!url) return;
  const baseHrefDir = printableBaseHrefDir(url);
  const sourceHtml = await fetchSource();
  if (sourceHtml === null) {
    // Reuse the sourceError banner so the failure is visible; open the panel.
    if (sourceDetails.value) sourceDetails.value.open = true;
    return;
  }
  const printable = buildPrintableHtml(sourceHtml, baseHrefDir);
  const printFrame = document.createElement("iframe");
  printFrame.style.cssText = "position:fixed;left:-10000px;top:0;width:0;height:0;border:0";
  printFrame.sandbox.value = "allow-scripts allow-modals";
  printFrame.srcdoc = printable;
  document.body.appendChild(printFrame);
  // Browsers keep the iframe alive until the print dialog is dismissed.
  // Schedule a long-tail cleanup so the frame doesn't leak.
  setTimeout(() => printFrame.remove(), 60_000);
}
</script>

<style scoped>
.html-container {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-panel, white);
  overflow: hidden;
}

/* The page itself: a browser draws a document with no background of its own on white, and the
   page's own text colours assume it, whatever the theme around the card. */
.iframe-wrapper {
  background: rgb(255 255 255);
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.bottom-bar-wrapper {
  position: relative;
  flex-shrink: 0;
}

.html-source {
  padding: 0.5rem;
  background: var(--bg-subtle, #f5f5f5);
  border-top: 1px solid var(--border, #e0e0e0);
  font-family: Consolas, "MS Gothic", "BIZ UDGothic", monospace;
  font-size: 0.85rem;
  flex-shrink: 0;
}

.html-source summary {
  cursor: pointer;
  user-select: none;
  padding: 0.5rem;
  background: var(--bg-elevated, #e8e8e8);
  border-radius: 4px;
  font-weight: 500;
  color: var(--text-secondary, #333);
}

.html-source[open] summary {
  margin-bottom: 0.5rem;
}

.html-source summary:hover {
  background: var(--bg-hover, #d8d8d8);
}

.html-editor {
  width: 100%;
  height: 40vh;
  padding: 1rem;
  background: var(--bg-input, #ffffff);
  border: 1px solid var(--border, #ccc);
  border-radius: 4px;
  color: var(--text, #333);
  font-family: "Courier New", "MS Gothic", "BIZ UDGothic", monospace;
  font-size: 0.9rem;
  resize: vertical;
  margin-bottom: 0.5rem;
  line-height: 1.5;
}

.html-editor:focus {
  outline: none;
  border-color: var(--accent, #4caf50);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent, #4caf50) 10%, transparent);
}

.html-editor:disabled {
  background: var(--bg-subtle, #f5f5f5);
  color: var(--text-muted, #888);
  cursor: not-allowed;
}

.apply-btn {
  padding: 0.5rem 1rem;
  background: var(--accent-bg, #4caf50);
  color: var(--on-accent, white);
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.9rem;
  transition: background 0.2s;
  font-weight: 500;
}

.apply-btn:hover {
  background: var(--accent-bg-hover, #45a049);
}

.apply-btn:active {
  background: var(--accent-bg-hover, #3d8b40);
}

.apply-btn:disabled {
  background: var(--bg-elevated, #cccccc);
  color: var(--text-muted, #666666);
  cursor: not-allowed;
  opacity: 0.6;
}

.apply-btn:disabled:hover {
  background: var(--bg-elevated, #cccccc);
}

.editor-actions {
  display: flex;
  justify-content: space-between;
}

.save-error {
  margin: 0.5rem 0 0;
  padding: 0.4rem 0.6rem;
  background: #fdecea;
  color: #b71c1c;
  border: 1px solid #f5c2c7;
  border-radius: 4px;
  font-size: 0.85rem;
}

.load-error-banner {
  margin: 0 0 0.5rem;
  padding: 0.5rem 0.75rem;
  background: #fdecea;
  color: #b71c1c;
  border: 1px solid #f5c2c7;
  border-radius: 4px;
  font-size: 0.875rem;
}

.download-error {
  margin: 0;
  padding: 0.5rem 0.75rem;
  background: #fdecea;
  color: #b71c1c;
  border-bottom: 1px solid #f5c2c7;
  font-size: 0.85rem;
}

.cancel-btn {
  padding: 0.5rem 1rem;
  background: var(--bg-elevated, #e0e0e0);
  color: var(--text-secondary, #333);
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.9rem;
  transition: background 0.2s;
  font-weight: 500;
}

.cancel-btn:hover {
  background: var(--bg-hover, #d0d0d0);
}
</style>

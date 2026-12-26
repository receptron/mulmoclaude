<template>
  <div class="h-full overflow-y-auto bg-[var(--bg-subtle,var(--color-slate-50))]/50 px-6 py-6" data-testid="feeds-view-root">
    <div class="max-w-4xl mx-auto">
      <div class="flex items-center justify-between mb-6">
        <h1 class="text-xl font-semibold text-[var(--text,var(--color-slate-800))]">{{ t("collectionsView.feedsTitle") }}</h1>
        <button
          type="button"
          class="h-8 px-2.5 flex items-center gap-1 rounded bg-[var(--accent-bg,var(--color-indigo-600))] hover:bg-[var(--accent-bg-hover,var(--color-indigo-700))] text-[var(--on-accent,var(--color-white))] font-bold text-xs transition-colors shadow-sm"
          data-testid="feeds-add"
          @click="startAddFeedChat"
        >
          <span class="material-icons text-sm">add</span>
          <span>{{ t("common.add") }}</span>
        </button>
      </div>

      <div
        v-if="refreshError"
        class="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/50 p-3 text-sm text-red-800 shadow-sm"
        data-testid="feeds-refresh-error"
      >
        <span class="material-icons text-base text-red-600">error</span>
        <span>{{ refreshError }}</span>
      </div>

      <div v-if="loading" class="flex flex-col items-center justify-center py-20 text-sm text-[var(--text-muted,var(--color-slate-500))] gap-3">
        <div
          class="h-8 w-8 border-2 border-[var(--accent,var(--color-indigo-600))]/20 border-t-[var(--accent,var(--color-indigo-600))] rounded-full animate-spin"
        ></div>
        <span>{{ t("common.loading") }}</span>
      </div>

      <div v-else-if="loadError" class="rounded-xl border border-red-200 bg-red-50/50 p-4 text-sm text-red-800 shadow-sm flex items-center gap-3">
        <span class="material-icons text-red-600">error</span>
        <span>{{ t("collectionsView.loadFailed") }}: {{ loadError }}</span>
      </div>

      <div
        v-else-if="feeds.length === 0"
        class="rounded-xl border border-[var(--border,var(--color-slate-200))] bg-[var(--bg-panel,var(--color-white))] px-6 py-12 text-center text-sm text-[var(--text-muted,var(--color-slate-500))] shadow-sm"
      >
        <span class="material-icons text-4xl text-[var(--text-dim,var(--color-slate-300))] mb-2">dynamic_feed</span>
        <p class="font-medium text-[var(--text-secondary,var(--color-slate-700))]">{{ t("collectionsView.feedsEmpty") }}</p>
      </div>

      <div v-else class="grid gap-4 sm:grid-cols-2">
        <div
          v-for="feed in feeds"
          :key="feed.slug"
          class="group relative rounded-xl border border-[var(--border,var(--color-slate-200))] bg-[var(--bg-panel,var(--color-white))] p-5 shadow-sm hover:shadow-md hover:border-[var(--accent,var(--color-indigo-300))] transition-all duration-300 cursor-pointer flex items-center gap-4 focus:outline-none focus:ring-2 focus:ring-[var(--accent,var(--color-indigo-500))]/20"
          role="button"
          tabindex="0"
          :data-testid="`feeds-card-${feed.slug}`"
          @click="open(feed.slug)"
          @keydown.enter.self="open(feed.slug)"
          @keydown.space.self.prevent="open(feed.slug)"
        >
          <div
            class="h-12 w-12 flex items-center justify-center rounded-xl bg-[var(--bg-selected,var(--color-indigo-50))] text-[var(--accent,var(--color-indigo-600))] border border-[var(--border,var(--color-indigo-100))]/50"
          >
            <IconGlyph :icon="feed.icon" fallback="dynamic_feed" size-class="text-2xl" />
          </div>

          <div class="flex-1 min-w-0">
            <span class="block font-semibold text-[var(--text,var(--color-slate-800))] text-[15px] truncate">{{ feed.title }}</span>
            <span class="block text-[10px] text-[var(--text-dim,var(--color-slate-400))] mt-1 tracking-wider font-semibold uppercase">
              {{ feed.kind }} · {{ feed.schedule }}
              <template v-if="feed.lastFetchedAt"> · {{ formatTime(feed.lastFetchedAt) }}</template>
            </span>
          </div>

          <component :is="pinToggle" kind="feed" :slug="feed.slug" :title="feed.title" :icon="feed.icon || 'dynamic_feed'" :color="feed.color" />

          <button
            type="button"
            class="h-8 w-8 flex items-center justify-center rounded-lg bg-[var(--bg-subtle,var(--color-slate-50))] hover:bg-[var(--bg-selected,var(--color-indigo-50))] text-[var(--text-dim,var(--color-slate-400))] hover:text-[var(--accent,var(--color-indigo-600))] transition-all duration-300 disabled:opacity-50"
            :disabled="refreshingSlug === feed.slug"
            :title="t('collectionsView.refreshFeed')"
            :aria-label="t('collectionsView.refreshFeed')"
            :data-testid="`feeds-refresh-${feed.slug}`"
            @click.stop="refresh(feed.slug)"
          >
            <span class="material-icons text-lg">{{ refreshingSlug === feed.slug ? "hourglass_empty" : "refresh" }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Add-feed prompt: the user supplies only a URL; the agent fetches
         it, infers the title + fields, and registers the feed itself. -->
    <div
      v-if="addOpen"
      class="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4 focus:outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feeds-add-title"
      tabindex="-1"
      data-testid="feeds-add-modal"
      @click.self="closeAdd"
      @keydown.esc="closeAdd"
    >
      <div class="w-full max-w-md rounded-xl bg-[var(--bg-panel,var(--color-white))] p-5 shadow-xl">
        <h2 id="feeds-add-title" class="text-sm font-semibold text-[var(--text,var(--color-slate-800))] mb-1">{{ t("collectionsView.addFeedTitle") }}</h2>
        <p class="text-xs text-[var(--text-muted,var(--color-slate-500))] mb-3">{{ t("collectionsView.addFeedHint") }}</p>
        <input
          ref="addInputEl"
          v-model="addUrl"
          type="url"
          placeholder="https://example.com/feed.xml"
          class="w-full rounded border border-[var(--border,var(--color-slate-200))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent,var(--color-indigo-500))]/20 focus:border-[var(--accent,var(--color-indigo-500))]"
          data-testid="feeds-add-url"
          @keydown.enter="submitAdd"
        />
        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            class="h-8 px-3 rounded text-xs font-medium text-[var(--text-secondary,var(--color-slate-600))] hover:bg-[var(--bg-hover,var(--color-slate-100))]"
            data-testid="feeds-add-cancel"
            @click="closeAdd"
          >
            {{ t("common.cancel") }}
          </button>
          <button
            type="button"
            class="h-8 px-3 rounded bg-[var(--accent-bg,var(--color-indigo-600))] hover:bg-[var(--accent-bg-hover,var(--color-indigo-700))] text-[var(--on-accent,var(--color-white))] text-xs font-bold disabled:opacity-50"
            :disabled="!addUrl.trim()"
            data-testid="feeds-add-submit"
            @click="submitAdd"
          >
            {{ t("common.add") }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from "vue";
import { IconGlyph } from "@mulmoclaude/core/plugin-vue";
import { toShortcutInfo } from "@mulmoclaude/core/collection";
import { useCollectionI18n } from "../lang";
import { useCollectionUi } from "../scopedUi";
import type { FeedSummary } from "@mulmoclaude/core/collection";

const { t } = useCollectionI18n();
// Host couplings (list/refresh/navigate/chat/shortcuts/pin) via the binding.
const cui = useCollectionUi();
const { pinToggle, reconcileShortcuts } = cui;

const feeds = ref<FeedSummary[]>([]);
const loading = ref(true);
const loadError = ref<string | null>(null);
const refreshingSlug = ref<string | null>(null);
/** Non-destructive banner for a per-feed Refresh that failed (the
 *  endpoint reports retriever errors via `errors` even on HTTP 200). */
const refreshError = ref<string | null>(null);

// Add-feed prompt state: the user types a URL, the agent does the rest.
const addOpen = ref(false);
const addUrl = ref("");
const addInputEl = ref<HTMLInputElement | null>(null);

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = null;
  const result = await cui.listFeeds();
  loading.value = false;
  if (!result.ok) {
    loadError.value = result.error;
    return;
  }
  feeds.value = result.data.feeds;
  // Bulk-reconcile pinned feed shortcuts against this authoritative list:
  // prune dead slugs, refresh stale titles/icons, self-heal the file.
  void reconcileShortcuts(
    "feed",
    feeds.value.map((feed) => toShortcutInfo(feed, "dynamic_feed")),
  );
}

function open(slug: string): void {
  cui.gotoDetail("feed", slug);
}

async function refresh(slug: string): Promise<void> {
  refreshingSlug.value = slug;
  refreshError.value = null;
  const result = await cui.refreshCollection(slug);
  refreshingSlug.value = null;
  if (!result.ok) {
    refreshError.value = t("collectionsView.refreshFailed", { error: result.error });
    return;
  }
  await load(); // reload to refresh lastFetchedAt
  // refreshOne reports retriever failures via `errors` even on HTTP 200.
  if (result.data.errors.length > 0) {
    refreshError.value = t("collectionsView.refreshFailed", { error: result.data.errors.join("; ") });
  }
}

function startAddFeedChat(): void {
  addUrl.value = "";
  addOpen.value = true;
  void nextTick(() => addInputEl.value?.focus());
}

function closeAdd(): void {
  addOpen.value = false;
}

// Hand the URL to the agent with an autonomous seed prompt: it reads
// config/helps/feeds.md, fetches the URL, infers the schema from the data,
// and writes feeds/<slug>/schema.json — no follow-up questions, no tool.
function submitAdd(): void {
  const url = addUrl.value.trim();
  if (!url) return;
  addOpen.value = false;
  cui.startChat(t("collectionsView.addFeedPrompt", { url }), cui.personalRoleId);
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

onMounted(load);
</script>

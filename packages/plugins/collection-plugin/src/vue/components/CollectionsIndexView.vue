<template>
  <div class="h-full overflow-y-auto bg-[var(--bg-subtle,var(--color-slate-50))]/50 px-6 py-6" data-testid="collections-view-root">
    <div class="max-w-4xl mx-auto">
      <div class="flex items-center justify-between mb-6">
        <div class="flex items-center gap-4">
          <h1 class="text-xl font-semibold text-[var(--text,var(--color-slate-800))]">
            {{ t("collectionsView.title") }}
          </h1>
          <div class="flex items-center gap-0.5 rounded-lg bg-[var(--bg-elevated,var(--color-slate-100))] p-0.5">
            <button
              type="button"
              class="px-3 h-7 rounded-md text-xs font-semibold transition-colors"
              :class="
                tab === 'installed'
                  ? 'bg-[var(--bg-panel,var(--color-white))] text-[var(--accent,var(--color-indigo-700))] shadow-sm'
                  : 'text-[var(--text-muted,var(--color-slate-500))] hover:text-[var(--text-secondary,var(--color-slate-700))]'
              "
              data-testid="collections-tab-installed"
              @click="tab = 'installed'"
            >
              {{ t("collectionsView.discover.installedTab") }}
            </button>
            <button
              type="button"
              class="px-3 h-7 rounded-md text-xs font-semibold transition-colors"
              :class="
                tab === 'discover'
                  ? 'bg-[var(--bg-panel,var(--color-white))] text-[var(--accent,var(--color-teal-700))] shadow-sm'
                  : 'text-[var(--text-muted,var(--color-slate-500))] hover:text-[var(--text-secondary,var(--color-slate-700))]'
              "
              data-testid="collections-tab-discover"
              @click="tab = 'discover'"
            >
              {{ t("collectionsView.discover.tab") }}
            </button>
            <button
              v-if="hasOntology"
              type="button"
              class="px-3 h-7 rounded-md text-xs font-semibold transition-colors"
              :class="
                tab === 'map'
                  ? 'bg-[var(--bg-panel,var(--color-white))] text-[var(--accent,var(--color-indigo-700))] shadow-sm'
                  : 'text-[var(--text-muted,var(--color-slate-500))] hover:text-[var(--text-secondary,var(--color-slate-700))]'
              "
              data-testid="collections-tab-map"
              @click="tab = 'map'"
            >
              {{ t("collectionsView.mapTab") }}
            </button>
          </div>
        </div>
        <button
          v-if="tab === 'installed'"
          type="button"
          class="h-8 px-2.5 flex items-center gap-1 rounded bg-[var(--accent-bg,var(--color-indigo-600))] hover:bg-[var(--accent-bg-hover,var(--color-indigo-700))] text-[var(--on-accent,var(--color-white))] font-bold text-xs transition-colors shadow-sm"
          data-testid="collections-add-collection"
          @click="showNewCollectionModal = true"
        >
          <span class="material-icons text-sm">add</span>
          <span>{{ t("collectionsView.addCollectionLabel") }}</span>
        </button>
      </div>

      <NewCollectionModal v-if="showNewCollectionModal" @close="showNewCollectionModal = false" />

      <DiscoverPanel v-if="tab === 'discover'" @imported="loadCollections" />
      <CollectionOntologyGraphView v-else-if="tab === 'map'" @open="openCollection" />
      <template v-else>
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
          v-else-if="collections.length === 0"
          class="rounded-xl border border-[var(--border,var(--color-slate-200))] bg-[var(--bg-panel,var(--color-white))] px-6 py-12 text-center text-sm text-[var(--text-muted,var(--color-slate-500))] shadow-sm"
        >
          <span class="material-icons text-4xl text-[var(--text-dim,var(--color-slate-300))] mb-2">dashboard_customize</span>
          <p class="font-medium text-[var(--text-secondary,var(--color-slate-700))]">{{ t("collectionsView.indexEmpty") }}</p>
        </div>

        <div v-else>
          <!-- The chrome row: search (always — it is the narrowing that works
               before anything is classified), the Editable/Data chips (only when
               the workspace has read-only dataSource-backed collections to
               separate out), and the display-order toggle on the right. -->
          <div class="flex items-center flex-wrap gap-x-3 gap-y-2 mb-4">
            <div class="relative flex-1 min-w-[12rem] max-w-xs">
              <span class="absolute inset-y-0 left-0 flex items-center pl-3 text-[var(--text-dim,var(--color-slate-400))] pointer-events-none">
                <span class="material-icons text-lg">search</span>
              </span>
              <input
                v-model="searchQuery"
                type="text"
                :placeholder="t('collectionsView.indexSearchPlaceholder')"
                :aria-label="t('collectionsView.indexSearchPlaceholder')"
                class="w-full bg-[var(--bg-panel,var(--color-white))] border border-[var(--border,var(--color-slate-200))]/80 rounded-xl pl-9 pr-8 py-1.5 text-xs placeholder-[var(--text-dim,var(--color-slate-400))] focus:outline-none focus:ring-2 focus:ring-[var(--accent,var(--color-indigo-500))]/20 focus:border-[var(--accent,var(--color-indigo-500))] transition-all font-medium"
                data-testid="collections-index-search"
              />
              <button
                v-if="searchQuery"
                type="button"
                :aria-label="t('collectionsView.clearSearch')"
                class="absolute inset-y-0 right-0 flex items-center pr-2.5 text-[var(--text-dim,var(--color-slate-400))] hover:text-[var(--text-secondary,var(--color-slate-600))]"
                data-testid="collections-index-search-clear"
                @click="searchQuery = ''"
              >
                <span class="material-icons text-sm">close</span>
              </button>
            </div>

            <div v-if="hasReadonlyCollections" class="flex items-center gap-1.5" data-testid="collections-filter-chips">
              <button
                v-for="chip in INDEX_FILTER_CHIPS"
                :key="chip"
                type="button"
                class="px-3 h-7 rounded-full text-xs font-semibold border transition-colors"
                :class="
                  filter === chip
                    ? 'bg-[var(--accent-bg,var(--color-indigo-600))] border-[var(--accent,var(--color-indigo-600))] text-[var(--on-accent,var(--color-white))]'
                    : 'bg-[var(--bg-panel,var(--color-white))] border-[var(--border,var(--color-slate-200))] text-[var(--text-muted,var(--color-slate-500))] hover:text-[var(--text-secondary,var(--color-slate-700))] hover:bg-[var(--bg-hover,var(--color-slate-50))]'
                "
                :data-testid="`collections-filter-${chip}`"
                @click="filter = chip"
              >
                {{ t(`collectionsView.filter.${chip}`) }}
              </button>
            </div>

            <div v-if="canSort" class="ml-auto flex items-center gap-2" data-testid="collections-sort">
              <span class="text-xs font-medium text-[var(--text-dim,var(--color-slate-400))]">{{ t("collectionsView.sort.label") }}</span>
              <div class="flex items-center gap-0.5 rounded-lg bg-[var(--bg-elevated,var(--color-slate-100))] p-0.5">
                <button
                  v-for="key in INDEX_SORT_KEYS"
                  :key="key"
                  type="button"
                  class="px-3 h-7 rounded-md text-xs font-semibold transition-colors"
                  :class="
                    sort === key
                      ? 'bg-[var(--bg-panel,var(--color-white))] text-[var(--accent,var(--color-indigo-700))] shadow-sm'
                      : 'text-[var(--text-muted,var(--color-slate-500))] hover:text-[var(--text-secondary,var(--color-slate-700))]'
                  "
                  :data-testid="`collections-sort-${key}`"
                  :aria-pressed="sort === key"
                  @click="setSort(key)"
                >
                  {{ t(`collectionsView.sort.${key}`) }}
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="visibleCollections.length === 0"
            class="flex flex-col items-center justify-center py-20 text-sm text-[var(--text-dim,var(--color-slate-400))] gap-2"
            data-testid="collections-index-no-matches"
          >
            <span class="material-icons text-4xl text-[var(--text-dim,var(--color-slate-300))]">search_off</span>
            <p class="font-semibold text-[var(--text-secondary,var(--color-slate-600))]">{{ t("collectionsView.indexNoMatches") }}</p>
            <button type="button" class="text-xs text-[var(--accent,var(--color-indigo-600))] font-semibold hover:underline" @click="clearNarrowing">
              {{ t("collectionsView.clearSearch") }}
            </button>
          </div>

          <div v-else class="grid gap-4 sm:grid-cols-2">
            <div
              v-for="collection in visibleCollections"
              :key="collection.slug"
              class="group relative rounded-xl border border-[var(--border,var(--color-slate-200))] bg-[var(--bg-panel,var(--color-white))] p-5 shadow-sm hover:shadow-md hover:border-[var(--accent,var(--color-indigo-300))] transition-all duration-300 cursor-pointer flex items-center gap-4 focus:outline-none focus:ring-2 focus:ring-[var(--accent,var(--color-indigo-500))]/20"
              role="button"
              tabindex="0"
              :aria-label="t('collectionsView.openCollection', { title: collection.title })"
              :data-testid="`collections-index-card-${collection.slug}`"
              @click="openCollection(collection.slug)"
              @keydown.enter.self="openCollection(collection.slug)"
              @keydown.space.self.prevent="openCollection(collection.slug)"
            >
              <!-- Left border color line showing source -->
              <div
                class="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl transition-all duration-300 group-hover:w-1.5"
                :class="collection.source === 'project' ? 'bg-[var(--accent-bg,var(--color-indigo-600))]' : 'bg-violet-600'"
              ></div>

              <!-- Styled icon badge -->
              <div
                class="h-12 w-12 flex items-center justify-center rounded-xl transition-all duration-300 group-hover:scale-105 shadow-sm"
                :class="
                  collection.source === 'project'
                    ? 'bg-[var(--bg-selected,var(--color-indigo-50))] text-[var(--accent,var(--color-indigo-600))] group-hover:bg-[var(--bg-selected,var(--color-indigo-100))]/80 border border-[var(--border,var(--color-indigo-100))]/50'
                    : 'bg-violet-50 text-violet-600 group-hover:bg-violet-100/80 border border-violet-100/50'
                "
              >
                <IconGlyph :icon="collection.icon" size-class="text-2xl" />
              </div>

              <div class="flex-1 min-w-0">
                <span
                  class="block font-semibold text-[var(--text,var(--color-slate-800))] text-[15px] group-hover:text-[var(--accent,var(--color-indigo-950))] transition-colors truncate"
                >
                  {{ collection.title }}
                </span>
                <span
                  class="block text-[10px] text-[var(--text-dim,var(--color-slate-400))] mt-1 tracking-wider font-semibold uppercase flex items-center gap-1.5"
                >
                  <span
                    class="h-1.5 w-1.5 rounded-full"
                    :class="collection.source === 'project' ? 'bg-[var(--accent-bg,var(--color-indigo-500))]' : 'bg-violet-500'"
                  ></span>
                  {{ t(`collectionsView.source.${collection.source}`) }} ·
                  <code
                    class="text-[10px] bg-[var(--bg-elevated,var(--color-slate-100))] px-1 rounded lowercase text-[var(--text-muted,var(--color-slate-500))] font-mono font-normal"
                    >{{ collection.slug }}</code
                  >
                  <span
                    v-if="collection.readonly"
                    class="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-amber-50 text-amber-700 border border-amber-200 normal-case tracking-normal"
                    :data-testid="`collections-readonly-badge-${collection.slug}`"
                  >
                    <span class="material-icons text-[11px]">lock</span>
                    {{ t("collectionsView.readonlyChip") }}
                  </span>
                </span>
              </div>

              <component
                :is="pinToggle"
                kind="collection"
                :slug="collection.slug"
                :title="collection.title"
                :icon="collection.icon"
                :color="collection.color"
              />

              <!-- Contribute is meaningless for a dataSource collection: its
                 records are a machine-local file no registry bundle can carry
                 (the server refuses the export too). -->
              <button
                v-if="!collection.readonly"
                type="button"
                class="h-8 w-8 flex items-center justify-center rounded-lg bg-[var(--bg-subtle,var(--color-slate-50))] text-[var(--text-dim,var(--color-slate-400))] hover:bg-[var(--bg-selected,var(--color-teal-50))] hover:text-[var(--accent,var(--color-teal-600))] transition-all duration-300"
                :title="t('collectionsView.contribute')"
                :aria-label="t('collectionsView.contribute')"
                :data-testid="`collections-contribute-${collection.slug}`"
                @click.stop="startContributeChat(collection)"
              >
                <span class="material-icons text-lg">ios_share</span>
              </button>

              <div
                class="h-8 w-8 flex items-center justify-center rounded-lg bg-[var(--bg-subtle,var(--color-slate-50))] group-hover:bg-[var(--bg-selected,var(--color-indigo-50))] text-[var(--text-dim,var(--color-slate-400))] group-hover:text-[var(--accent,var(--color-indigo-600))] transition-all duration-300"
              >
                <span class="material-icons text-lg transition-transform duration-300 group-hover:translate-x-0.5">chevron_right</span>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { IconGlyph } from "@mulmoclaude/core/plugin-vue";
import { toShortcutInfo } from "@mulmoclaude/core/collection";
import { useCollectionI18n } from "../lang";
import { useCollectionUi } from "../scopedUi";
import DiscoverPanel from "./DiscoverPanel.vue";
import CollectionOntologyGraphView from "./CollectionOntologyGraphView.vue";
import NewCollectionModal from "./NewCollectionModal.vue";
import { INDEX_FILTER_CHIPS, filterIndexCollections, type CollectionIndexFilter } from "../collectionsIndexFilter";
import { INDEX_SORT_KEYS, readCollectionIndexSort, sortCollectionsForIndex, writeCollectionIndexSort, type CollectionIndexSort } from "../collectionIndexSort";
import type { CollectionSummary } from "@mulmoclaude/core/collection";

const { t, locale } = useCollectionI18n();
// Host couplings (list/navigate/chat/shortcuts/pin) via the injected binding.
const cui = useCollectionUi();
const { pinToggle, reconcileShortcuts } = cui;

const tab = ref<"installed" | "discover" | "map">("installed");
// The Map tab needs the host's ontology route; a host without the
// binding (older MulmoTerminal) simply doesn't show the tab.
const hasOntology = cui.fetchOntology !== undefined;
const showNewCollectionModal = ref(false);
const collections = ref<CollectionSummary[]>([]);
const loading = ref(true);
const loadError = ref<string | null>(null);

// Chips render only when a read-only (dataSource) collection exists — the
// facet is noise otherwise. The search box has no such condition: it is the
// narrowing that works before anyone has classified anything.
const filter = ref<CollectionIndexFilter>("all");
const searchQuery = ref("");
const hasReadonlyCollections = computed<boolean>(() => collections.value.some((collection) => collection.readonly === true));
const filteredCollections = computed<CollectionSummary[]>(() => filterIndexCollections(collections.value, filter.value, searchQuery.value));

// The empty state clears the chip as well as the query: either narrowing can be
// the one that emptied the grid, and the reader can't tell which from an empty
// grid.
function clearNarrowing(): void {
  searchQuery.value = "";
  filter.value = "all";
}

// Display order (#2836). A UI-local preference layered over the fetched list —
// the server's discovery order stays slug-ascending for the watchers, the
// ontology and the mobile remote, which all read the same call. Sorting title-
// first gives the user a way to arrange the index by renaming a title, which is
// safe, instead of renaming a slug, which means migrating the data.
const sort = ref<CollectionIndexSort>(readCollectionIndexSort());
// Reads the FILTERED list, not the whole one: a facet that leaves a single card
// leaves nothing to order, and a toggle that cannot change what you see is noise.
const canSort = computed<boolean>(() => filteredCollections.value.length > 1);
const visibleCollections = computed<CollectionSummary[]>(() => sortCollectionsForIndex(filteredCollections.value, sort.value, locale.value));

function setSort(key: CollectionIndexSort): void {
  sort.value = key;
  writeCollectionIndexSort(key);
}

async function loadCollections(): Promise<void> {
  loading.value = true;
  loadError.value = null;
  const result = await cui.listCollections();
  loading.value = false;
  if (!result.ok) {
    loadError.value = result.error;
    return;
  }
  // Feeds (source "feed") have their own /feeds surface — keep the
  // Collections index to skill-backed collections so they don't double-list.
  collections.value = result.data.collections.filter((collection) => collection.source !== "feed");
  // Bulk-reconcile pinned collection shortcuts against this authoritative
  // list (free — we already fetched it): prune dead slugs, refresh stale
  // titles/icons, self-heal the file. Feed shortcuts are left to FeedsView.
  void reconcileShortcuts(
    "collection",
    collections.value.map((collection) => toShortcutInfo(collection, "dataset")),
  );
}

function openCollection(slug: string): void {
  cui.gotoDetail("collection", slug);
}

// Defence against prompt injection via collection metadata. CodeRabbit
// flagged title + slug as untrusted data interpolated straight into an
// agent instruction that can drive git / gh. The slug is already
// constrained to [a-z0-9-]+ at the schema layer, but title is free-
// form and a crafted value (newlines, angle brackets, Unicode line
// separators) could plausibly steer the agent off the contribute path
// into something unintended. Strip the structural attack surface
// before the values reach the prompt template; plain text still
// travels through, but without markers it can use to fabricate the
// appearance of a new instruction line or escape the surrounding
// context. Applied to the AGENT prompt only — the confirm dialog
// below renders the untouched title so the user sees what they're
// about to share.
/* eslint-disable no-control-regex -- intentional: we strip ASCII control chars from untrusted user input */
function sanitizeForPrompt(value: string): string {
  return (
    value
      // ASCII control chars (incl. CR / LF / tab) → space.
      .replace(/[\x00-\x1f\x7f]/g, " ")
      // Unicode line / paragraph separators (U+2028 / U+2029). Some
      // string-rendering paths and LLM tokenizers treat these as real
      // line breaks, so a crafted title containing one could visually
      // smuggle a new "line" of instruction past a reader scanning the
      // prompt (Codex follow-up on the ASCII-only first pass).
      .replace(/[\u2028\u2029]/g, " ")
      // Angle brackets — can't open or close a wrapper tag.
      .replace(/[<>]/g, "")
      .trim()
  );
}
/* eslint-enable no-control-regex */

// Contributing runs an agent that exports the collection and opens a GitHub PR —
// confirm before launching so a stray click doesn't start a share unprompted.
async function startContributeChat(collection: CollectionSummary): Promise<void> {
  const confirmed = await cui.confirm({
    message: t("collectionsView.contributeConfirm", { title: collection.title }),
    confirmText: t("collectionsView.contribute"),
    variant: "primary",
  });
  if (!confirmed) return;
  const title = sanitizeForPrompt(collection.title);
  const slug = sanitizeForPrompt(collection.slug);
  cui.startChat(t("collectionsView.contributePrompt", { title, slug }), cui.generalRoleId);
}

onMounted(loadCollections);
</script>

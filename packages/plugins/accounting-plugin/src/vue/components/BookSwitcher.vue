<template>
  <div class="flex items-center gap-2">
    <label class="text-xs text-gray-500" for="accounting-book-select">{{ t("pluginAccounting.bookSwitcher.label") }}</label>
    <select
      id="accounting-book-select"
      :value="modelValue"
      class="h-8 px-2 rounded border border-gray-300 text-sm bg-white"
      data-testid="accounting-book-select"
      @change="onSelect"
    >
      <option v-if="modelValue === ''" value="" disabled>{{ t("pluginAccounting.bookSwitcher.placeholder") }}</option>
      <option v-for="book in books" :key="book.id" :value="book.id">{{ formatBookOption(book) }}</option>
      <!-- eslint-disable-next-line @intlify/vue-i18n/no-raw-text -- decorative separator inside the books <select>, not user copy -->
      <option disabled>──────────</option>
      <option :value="NEW_BOOK_SENTINEL" data-testid="accounting-new-book-option">+ {{ t("pluginAccounting.bookSwitcher.newBook") }}</option>
    </select>
    <NewBookForm v-if="showNewBook" @cancel="showNewBook = false" @created="onCreated" />
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useAccountingI18n } from "../lang";
import NewBookForm from "./NewBookForm.vue";
import type { BookSummary } from "../api";

const { t } = useAccountingI18n();

const props = defineProps<{ modelValue: string; books: BookSummary[] }>();
const emit = defineEmits<{
  "update:modelValue": [bookId: string];
  "books-changed": [];
  "book-created": [book: BookSummary];
}>();

// Sentinel value for the "+ New book" option living inside the
// books <select>. Picking it opens the modal and reverts the
// select's displayed value to the current selection — the option
// must not collide with any real book id, which are nanoid-shaped.
const NEW_BOOK_SENTINEL = "__new__";

const showNewBook = ref(false);

function formatBookOption(book: BookSummary): string {
  // `Name (CCY · Country)` when a country is set; otherwise fall back
  // to `Name (CCY)`. Keeps the option label compact while surfacing
  // the country so a multi-jurisdiction user can pick the right book
  // by tax regime, not just currency.
  const suffix = book.country ? `${book.currency} · ${book.country}` : book.currency;
  return `${book.name} (${suffix})`;
}

function onSelect(event: Event): void {
  const { target } = event;
  if (!(target instanceof HTMLSelectElement)) return;
  const bookId = target.value;
  if (bookId === NEW_BOOK_SENTINEL) {
    target.value = props.modelValue;
    showNewBook.value = true;
    return;
  }
  if (bookId === props.modelValue) return;
  // The View persists the new selection to localStorage; no server
  // round-trip needed since there's no shared "active book" state.
  emit("update:modelValue", bookId);
}

function onCreated(book: BookSummary): void {
  // One event: the parent selects the new book before it reads the list
  // again, and a list from before the book existed must not undo that.
  showNewBook.value = false;
  emit("book-created", book);
}
</script>

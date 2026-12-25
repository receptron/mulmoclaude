<template>
  <div v-if="loadError" class="flex items-center gap-2 mb-3">
    <p class="text-xs text-red-500" data-testid="accounting-opening-load-error">{{ t("pluginAccounting.common.error", { error: loadError }) }}</p>
    <button
      type="button"
      class="h-8 px-2.5 rounded border border-gray-300 text-sm text-gray-600 hover:bg-gray-50"
      data-testid="accounting-opening-retry"
      @click="loadExisting"
    >
      {{ t("pluginAccounting.common.retry") }}
    </button>
  </div>
  <form data-testid="accounting-opening-form" @change="settleDraft" @submit.prevent="onSubmit">
    <fieldset class="flex flex-col gap-3 min-w-0" :disabled="!ready">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-base font-semibold">{{ t("pluginAccounting.openingForm.title") }}</h3>
        <button
          type="button"
          class="h-8 px-2.5 flex items-center gap-1 rounded border border-gray-300 text-sm text-gray-600 hover:bg-gray-50"
          data-testid="accounting-opening-manage-accounts"
          @click="showAccountsModal = true"
        >
          <span class="material-icons text-base">tune</span>
          <span>{{ t("pluginAccounting.accounts.manageButton") }}</span>
        </button>
      </div>
      <p class="text-xs text-gray-500">{{ t("pluginAccounting.openingForm.explainer") }}</p>
      <p class="text-xs text-blue-600" data-testid="accounting-opening-empty-hint">{{ t("pluginAccounting.openingForm.emptyHint") }}</p>
      <div v-if="existing" class="text-xs text-gray-500" data-testid="accounting-opening-existing">
        {{ t("pluginAccounting.openingForm.setBy", { date: existing.date }) }}
        <span v-if="existing" class="text-amber-600 ml-2">{{ t("pluginAccounting.openingForm.replaceWarning") }}</span>
      </div>
      <p v-else-if="ready" class="text-xs text-gray-400" data-testid="accounting-opening-none">{{ t("pluginAccounting.openingForm.none") }}</p>
      <p v-if="changedElsewhere" class="text-xs text-amber-600" role="status" data-testid="accounting-opening-changed-elsewhere">
        {{ t("pluginAccounting.openingForm.changedElsewhere") }}
      </p>
      <label class="text-xs text-gray-500 flex flex-col gap-1 w-fit">
        {{ t("pluginAccounting.openingForm.asOfLabel") }}
        <input v-model="asOfDate" type="date" required class="h-8 px-2 rounded border border-gray-300 text-sm" data-testid="accounting-opening-asof" />
      </label>
      <table class="w-full text-sm">
        <thead>
          <tr class="text-xs text-gray-500 border-b border-gray-200">
            <th class="text-left py-1 px-2">{{ t("pluginAccounting.entryForm.accountLabel") }}</th>
            <th class="text-right py-1 px-2 w-32">{{ t("pluginAccounting.entryForm.debitLabel") }}</th>
            <th class="text-right py-1 px-2 w-32">{{ t("pluginAccounting.entryForm.creditLabel") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ account, row } in accountRows" :key="account.code" class="border-b border-gray-100">
            <td class="py-1 px-2">
              <span class="font-mono text-[10px] text-gray-400 mr-2">{{ account.code }}</span>
              <span>{{ account.name }}</span>
              <span class="ml-2 text-xs text-gray-400">{{ account.type }}</span>
            </td>
            <td class="py-1 px-2">
              <input
                v-model.number="row.debit"
                type="number"
                :step="step"
                min="0"
                class="h-8 px-2 w-full rounded border border-gray-300 text-sm text-right"
                :data-testid="`accounting-opening-debit-${account.code}`"
                @input="onDebitInput(account.code)"
              />
            </td>
            <td class="py-1 px-2">
              <input
                v-model.number="row.credit"
                type="number"
                :step="step"
                min="0"
                class="h-8 px-2 w-full rounded border border-gray-300 text-sm text-right"
                :data-testid="`accounting-opening-credit-${account.code}`"
                @input="onCreditInput(account.code)"
              />
            </td>
          </tr>
        </tbody>
      </table>
      <div class="flex items-center justify-between">
        <span class="text-xs text-gray-400">{{ t("pluginAccounting.openingForm.explainer2") }}</span>
        <span :class="balanced ? 'text-green-600' : 'text-red-500'" class="text-xs" data-testid="accounting-opening-balance">
          {{ balanced ? t("pluginAccounting.entryForm.balanced") : t("pluginAccounting.entryForm.imbalance", { amount: imbalanceText }) }}
        </span>
      </div>
      <p v-if="error" class="text-xs text-red-500" data-testid="accounting-opening-error">{{ error }}</p>
      <p v-if="successMessage" class="text-xs text-green-600" data-testid="accounting-opening-success">{{ successMessage }}</p>
      <div class="flex justify-end">
        <button
          type="submit"
          class="h-8 px-3 rounded bg-blue-600 hover:bg-blue-700 text-white text-sm disabled:opacity-50"
          :disabled="!canSubmit"
          data-testid="accounting-opening-submit"
        >
          {{ submitting ? t("pluginAccounting.entryForm.submitting") : t("pluginAccounting.openingForm.submit") }}
        </button>
      </div>
    </fieldset>
  </form>
  <!-- Sibling of the parent <form> on purpose: the modal renders
       its own <form @submit.prevent> for the inline editor, and
       nesting <form>s is invalid HTML that breaks Enter-key submit
       routing in some browsers. Vue 3 multi-root templates let us
       keep the markup flat with no wrapper div. -->
  <AccountsModal v-if="showAccountsModal" :book-id="bookId" :accounts="accounts" @close="showAccountsModal = false" />
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useAccountingI18n } from "../lang";
import { useAccountingApi, type Account, type JournalEntry, type JournalLine } from "../api";
import { formatAmount, inputStepFor, localDateString } from "../../shared";
import { useLatestRequest } from "./useLatestRequest";
import { openingSnapshot, type OpeningRow } from "./openingDraft";
import AccountsModal from "./AccountsModal.vue";
import { errorMessage } from "../../shared/errors";

const api = useAccountingApi();

const { t } = useAccountingI18n();

const props = defineProps<{
  bookId: string;
  accounts: Account[];
  accountsLoaded: boolean;
  /** The chart is the one on file, as far as the page knows. */
  accountsCurrent: boolean;
  currency: string;
  version: number;
}>();
const emit = defineEmits<{ submitted: [] }>();

const showAccountsModal = ref(false);

const asOfDate = ref(localDateString());
const rows = ref<Record<string, OpeningRow>>({});
const existing = ref<JournalEntry | null>(null);
const submitting = ref(false);
const error = ref<string | null>(null);
const successMessage = ref<string | null>(null);
const { begin: beginLoad, isCurrent: isCurrentLoad } = useLatestRequest();
const loadError = ref<string | null>(null);
const loading = ref(false);

interface OpeningOnFile {
  snapshot: string;
  openingId: string | null;
}

// What the form was filled with, and what the last read found: they differ
// when the opening changed during a draft. Null until a read succeeded, and
// until then the form is disabled: saving would replace an opening nobody has seen.
const filledWith = ref<OpeningOnFile | null>(null);
const lastRead = ref<OpeningOnFile | null>(null);
const ready = computed(() => filledWith.value !== null && props.accountsLoaded);
const formSnapshot = computed(() => openingSnapshot(asOfDate.value, rows.value));
const matchesLastRead = computed(() => formSnapshot.value === lastRead.value?.snapshot);
const dirty = computed(() => filledWith.value !== null && formSnapshot.value !== filledWith.value.snapshot && !matchesLastRead.value);
const changedElsewhere = computed(() => !submitting.value && filledWith.value?.openingId !== lastRead.value?.openingId && !matchesLastRead.value);

const bsAccounts = computed(() =>
  props.accounts.filter((account) => (account.type === "asset" || account.type === "liability" || account.type === "equity") && account.active !== false),
);

function ensureRows(): void {
  for (const account of bsAccounts.value) {
    if (!rows.value[account.code]) rows.value[account.code] = { debit: null, credit: null };
  }
}

// Pair each visible account with its row so the template never indexes
// `rows`. The paired `row` is the reactive object itself, so `v-model`
// still writes through; a missing row is skipped, matching the
// `if (!row) continue` the rest of this file already uses.
const accountRows = computed(() =>
  bsAccounts.value.flatMap((account) => {
    const row = rows.value[account.code];
    return row ? [{ account, row }] : [];
  }),
);

function onDebitInput(code: string): void {
  const row = rows.value[code];
  if (!row) return;
  if (row.debit !== null && row.debit !== 0) row.credit = null;
}
function onCreditInput(code: string): void {
  const row = rows.value[code];
  if (!row) return;
  if (row.credit !== null && row.credit !== 0) row.debit = null;
}

const imbalance = computed<number>(() => {
  // Iterate the live bsAccounts (already active-filtered) rather
  // than rows.value keys so a row for a now-inactive account
  // doesn't tilt `balanced` against what `toApiLines` will
  // actually post.
  let sum = 0;
  for (const account of bsAccounts.value) {
    const row = rows.value[account.code];
    if (!row) continue;
    if (typeof row.debit === "number") sum += row.debit;
    if (typeof row.credit === "number") sum -= row.credit;
  }
  return sum;
});
// An all-empty form is valid: it submits as a zero-line opening
// marker so the user can unlock the rest of the UI without
// committing to specific balances on day one.
const balanced = computed(() => Math.abs(imbalance.value) <= 0.005);
// Not while the opening is being read again: it may be one nobody has seen.
const upToDate = computed(() => ready.value && !loading.value && loadError.value === null);
// A line whose account is missing from the chart is not shown, and would be lost.
const allLinesKnown = computed(() => {
  const known = new Set(props.accounts.map((account) => account.code));
  return known.size > 0 && (existing.value?.lines ?? []).every((line) => known.has(line.accountCode));
});
const canSubmit = computed(() => upToDate.value && props.accountsCurrent && allLinesKnown.value && balanced.value && !submitting.value);
const imbalanceText = computed(() => formatAmount(imbalance.value, props.currency));
const step = computed(() => inputStepFor(props.currency));

function isPositiveAmount(value: unknown): value is number {
  // Robust against the empty string `v-model.number` produces when
  // the user clears a previously-typed field — without this, the
  // skip condition `value === 0` was false for `""` and the form
  // emitted ghost lines like `{accountCode: "3000"}` with no
  // amount on either side.
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function toApiLines(): JournalLine[] {
  const out: JournalLine[] = [];
  // Iterate the visible bsAccounts list (which already filters
  // out inactive accounts) rather than `rows.value` keys. A row
  // for an account that was active when the user typed amounts
  // and then got deactivated mid-edit would otherwise still post —
  // the row stays in the map even after the v-for stops rendering
  // it, so iterating keys would silently land entries on a
  // soft-deleted account.
  for (const account of bsAccounts.value) {
    const row = rows.value[account.code];
    if (!row) continue;
    const { debit, credit } = row;
    const debitOk = isPositiveAmount(debit);
    const creditOk = isPositiveAmount(credit);
    if (!debitOk && !creditOk) continue;
    const line: JournalLine = { accountCode: account.code };
    if (debitOk) line.debit = debit;
    if (creditOk) line.credit = credit;
    out.push(line);
  }
  return out;
}

function freshRows(): Record<string, OpeningRow> {
  const out: Record<string, OpeningRow> = {};
  for (const account of bsAccounts.value) out[account.code] = { debit: null, credit: null };
  return out;
}

function rowsOf(opening: JournalEntry | null): Record<string, OpeningRow> {
  const next = freshRows();
  for (const line of opening?.lines ?? []) {
    next[line.accountCode] = { debit: line.debit ?? null, credit: line.credit ?? null };
  }
  return next;
}

function takeOpening(opening: JournalEntry | null): void {
  const wasDirty = dirty.value;
  const date = opening?.date ?? localDateString();
  const next = rowsOf(opening);
  existing.value = opening;
  lastRead.value = { snapshot: openingSnapshot(date, next), openingId: opening?.id ?? null };
  if (!wasDirty && !matchesLastRead.value) {
    asOfDate.value = date;
    rows.value = next;
  }
  settleDraft();
}

// A finished edit that says what is on file is not a draft any more. On
// `change`, not on every key: 95 passes through 9.
function settleDraft(): void {
  if (matchesLastRead.value) filledWith.value = lastRead.value;
}

async function loadExisting(): Promise<void> {
  const token = beginLoad();
  loading.value = true;
  try {
    const result = await api.getOpeningBalances(props.bookId);
    if (!isCurrentLoad(token)) return;
    loadError.value = result.ok ? null : result.error;
    if (result.ok) takeOpening(result.data.opening);
  } finally {
    if (isCurrentLoad(token)) loading.value = false;
  }
}

async function onSubmit(): Promise<void> {
  if (!canSubmit.value) return;
  submitting.value = true;
  error.value = null;
  successMessage.value = null;
  try {
    const result = await api.setOpeningBalances({ bookId: props.bookId, asOfDate: asOfDate.value, lines: toApiLines() });
    if (!result.ok) {
      error.value = result.error;
      return;
    }
    successMessage.value = t("pluginAccounting.openingForm.success");
    emit("submitted");
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.bookId, props.version, props.accounts.length],
  () => {
    ensureRows();
    void loadExisting();
  },
  { immediate: true },
);
</script>

<style scoped>
/* Hide the WebKit / Firefox spin buttons on amount inputs. The
   step attribute still controls validation; this is purely UI.
   Accounting amount fields don't benefit from a spinner — users
   type the number and the up/down arrows just clutter the row. */
input[type="number"]::-webkit-outer-spin-button,
input[type="number"]::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
input[type="number"] {
  -moz-appearance: textfield;
  appearance: textfield;
}
</style>

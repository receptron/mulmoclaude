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
  <form data-testid="accounting-opening-form" @input="typing = true" @change="finishTyping" @focusout="finishTyping" @submit.prevent="onSubmit">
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
      <div v-if="existing" class="text-xs text-gray-500" data-testid="accounting-opening-existing" :data-entry-id="existing.id">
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
          <tr
            v-for="{ account, row } in accountRows"
            :key="account.code"
            class="border-b border-gray-100"
            @focusin="codeInUse = account.code"
            @focusout="codeInUse = null"
          >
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
import { everyAmountHasAccount, hasAmount, openingRows, openingSnapshot, reconcileDraft, type OpeningRow } from "./openingDraft";
import AccountsModal from "./AccountsModal.vue";
import { errorMessage } from "../../shared/errors";

const api = useAccountingApi();

const { t } = useAccountingI18n();

const props = defineProps<{
  bookId: string;
  accounts: Account[];
  accountsLoaded: boolean;
  currency: string;
  version: number;
}>();
const emit = defineEmits<{ submitted: [asOfDate: string] }>();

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
const typing = ref(false);
const changedElsewhere = computed(() => !submitting.value && filledWith.value?.openingId !== lastRead.value?.openingId && !matchesLastRead.value);

function isOffered(account: Account): boolean {
  return (account.type === "asset" || account.type === "liability" || account.type === "equity") && account.active !== false;
}

// Codes are free text, and an account called "constructor" is no row by itself.
function rowOf(code: string): OpeningRow | undefined {
  return Object.hasOwn(rows.value, code) ? rows.value[code] : undefined;
}

// An account that is not offered any more keeps its row while it has an amount,
// typed or on file: what is saved is what is on screen, no less. The row being
// typed in stays as well, because an amount is often cleared to be typed anew.
const codeInUse = ref<string | null>(null);
const shownAccounts = computed(() => {
  const onFile = new Set((existing.value?.lines ?? []).map((line) => line.accountCode));
  return props.accounts.filter(
    (account) => isOffered(account) || onFile.has(account.code) || hasAmount(rowOf(account.code)) || account.code === codeInUse.value,
  );
});

function ensureRows(): void {
  for (const account of shownAccounts.value) {
    if (!rowOf(account.code)) rows.value[account.code] = { debit: null, credit: null };
  }
}

// Pair each visible account with its row so the template never indexes
// `rows`. The paired `row` is the reactive object itself, so `v-model`
// still writes through; a missing row is skipped, matching the
// `if (!row) continue` the rest of this file already uses.
const accountRows = computed(() =>
  shownAccounts.value.flatMap((account) => {
    const row = rowOf(account.code);
    return row ? [{ account, row }] : [];
  }),
);

function onDebitInput(code: string): void {
  const row = rowOf(code);
  if (!row) return;
  if (row.debit !== null && row.debit !== 0) row.credit = null;
}
function onCreditInput(code: string): void {
  const row = rowOf(code);
  if (!row) return;
  if (row.credit !== null && row.credit !== 0) row.debit = null;
}

const imbalance = computed<number>(() => {
  // The same accounts as in `toApiLines`, so that `balanced` is about
  // what will actually be posted.
  let sum = 0;
  for (const account of shownAccounts.value) {
    const row = rowOf(account.code);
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
// False for an amount on an account the chart does not have (yet).
const nothingLeftOut = computed(() => everyAmountHasAccount(rows.value, new Set(shownAccounts.value.map((account) => account.code))));
const canSubmit = computed(() => upToDate.value && nothingLeftOut.value && balanced.value && !submitting.value);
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
  for (const account of shownAccounts.value) {
    const row = rowOf(account.code);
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
  for (const account of props.accounts.filter(isOffered)) out[account.code] = { debit: null, credit: null };
  return out;
}

function reconcile(): void {
  if (!lastRead.value) return;
  const { snapshot } = lastRead.value;
  const decision = reconcileDraft({ form: formSnapshot.value, filledWith: filledWith.value?.snapshot ?? null, lastRead: snapshot, typing: typing.value });
  if (decision === "keep") return;
  filledWith.value = lastRead.value;
  if (decision === "settle") return;
  asOfDate.value = openingDateOf(existing.value);
  rows.value = { ...freshRows(), ...openingRows(existing.value?.lines ?? []) };
}

function openingDateOf(opening: JournalEntry | null): string {
  return opening?.date ?? localDateString();
}

function takeOpening(opening: JournalEntry | null): void {
  existing.value = opening;
  lastRead.value = { snapshot: openingSnapshot(openingDateOf(opening), openingRows(opening?.lines ?? [])), openingId: opening?.id ?? null };
  reconcile();
}

function finishTyping(): void {
  if (!typing.value) return;
  typing.value = false;
  reconcile();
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
    const savedDate = asOfDate.value;
    const result = await api.setOpeningBalances({ bookId: props.bookId, asOfDate: savedDate, lines: toApiLines() });
    if (!result.ok) {
      error.value = result.error;
      return;
    }
    successMessage.value = t("pluginAccounting.openingForm.success");
    emit("submitted", savedDate);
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

// Service layer for the accounting plugin. Wraps the IO + domain
// modules into the handful of operations the route + MCP bridge
// expose. Each function:
//
//  - performs validation,
//  - mutates the journal / accounts / config files atomically,
//  - invalidates dependent snapshots,
//  - publishes a pub/sub event so subscribers refetch.
//
// Snapshot rebuild policy: writes invalidate stale snapshot files
// synchronously, then call `scheduleRebuild` to rebuild them in the
// background. `getOrBuildSnapshot` keeps a lazy fallback so a report
// requested before the rebuild reaches that month still returns the
// right number — it just builds inline. Both paths are byte-identical
// (enforced by `test/accounting/test_snapshotCache.ts`).

import { randomUUID } from "node:crypto";
import { isUnknownArray } from "@mulmoclaude/common";

import {
  appendJournal,
  appendJournalBatch,
  bookExists,
  ensureBookDir,
  assertConfigWritable,
  assertRecordable,
  invalidateAllSnapshots,
  invalidateSnapshotsFrom,
  isSafeBookId,
  listJournalPeriods,
  periodFromDate,
  readAccounts,
  readConfig,
  readJournalMonth,
  removeBookDir,
  writeAccounts,
  writeConfig,
} from "./io.js";
import { findActiveOpening, parseOpening } from "./openingBalances.js";
import { normalizeStoredAccount, parseAccountInput } from "./accountNormalize.js";
import { isValidCalendarDate, localDateString, makeEntry, makeVoidEntries, parseEntry, voidedIdSet, type ParsedEntry } from "./journal.js";
import { aggregateBalances, buildBalanceSheet, buildLedger, buildProfitLoss } from "./report.js";
import {
  bucketize,
  buildTimeSeries,
  TIME_SERIES_GRANULARITIES,
  TIME_SERIES_METRICS,
  type TimeSeriesGranularity,
  type TimeSeriesMetric,
  type TimeSeriesPoint,
} from "./timeSeries.js";
import { awaitRebuildIdle, balancesAtEndOf, cancelRebuild, getOrBuildSnapshot, rebuildAllSnapshots, scheduleRebuild } from "./snapshotCache.js";
import { publishBookChange, publishBooksChanged } from "./eventPublisher.js";
import { DEFAULT_ACCOUNTS } from "./defaultAccounts.js";
import { log } from "./context.js";
import { BOOK_EVENT_KINDS as ACCOUNTING_BOOK_EVENT_KINDS } from "../shared";
import {
  isSupportedCountryCode,
  SUPPORTED_COUNTRY_CODES,
  type SupportedCountryCode,
  DEFAULT_FISCAL_YEAR_END,
  FISCAL_YEAR_END_MONTHS,
  isFiscalYearEnd,
  resolveFiscalYearEnd,
  type FiscalYearEnd,
} from "../shared";
import type { AccountingConfig } from "./types.js";
import type { Account, AccountType, BookSummary, JournalEntry, ReportPeriod } from "../shared/types.js";

export class AccountingError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "AccountingError";
  }
}

const DEFAULT_CURRENCY = "USD";
const GENERATED_ID_RETRIES = 8;

function emptyConfig(): AccountingConfig {
  return { books: [] };
}

async function loadOrInitConfig(workspaceRoot?: string): Promise<AccountingConfig> {
  const cfg = await readConfig(workspaceRoot);
  return cfg ?? emptyConfig();
}

function findBook(config: AccountingConfig, bookId: string): BookSummary | null {
  return config.books.find((book) => book.id === bookId) ?? null;
}

function resolveBookId(config: AccountingConfig, requested: string | undefined): string {
  // Every book-touching action now requires an explicit `bookId` —
  // there's no server-side "active book" to fall back on. Callers
  // are the LLM (which is told to pass bookId on each call) and the
  // View (which tracks the current selection in localStorage).
  if (!requested) {
    throw new AccountingError(400, "bookId is required");
  }
  if (!findBook(config, requested)) {
    throw new AccountingError(404, `book ${JSON.stringify(requested)} not found`);
  }
  return requested;
}

async function generateBookId(config: AccountingConfig, workspaceRoot?: string): Promise<string> {
  // 8 hex chars × small N → collision odds are negligible, but a
  // bounded retry keeps the generator total even if one happens.
  for (let attempt = 0; attempt < GENERATED_ID_RETRIES; attempt += 1) {
    const candidate = `book-${randomUUID().slice(0, 8)}`;
    if (!findBook(config, candidate) && !(await bookExists(candidate, workspaceRoot))) return candidate;
  }
  throw new AccountingError(500, "could not generate a unique book id after several attempts");
}

/** Read every journal entry across every month, in period-sorted
 *  order. Used by paths that need a full-history view (opening
 *  balance lookups, P/L date filtering). */
async function readAllEntries(bookId: string, workspaceRoot?: string): Promise<JournalEntry[]> {
  const periods = await listJournalPeriods(bookId, workspaceRoot);
  const all: JournalEntry[] = [];
  for (const monthKey of periods) {
    const { entries, skipped } = await readJournalMonth(bookId, monthKey, workspaceRoot);
    for (const entry of entries) all.push(entry);
    if (skipped > 0) {
      // Aggregations and reports built from a partial parse are
      // misleading — log so an operator can spot a corrupted
      // jsonl file. Reads still proceed with what we could parse;
      // refusing here would lock the user out of the whole book
      // for a single bad line.
      log.warn("accounting", "journal month had unparseable lines", { bookId, period: monthKey, skipped });
    }
  }
  return all;
}

// ── books ──────────────────────────────────────────────────────────

export async function listBooks(workspaceRoot?: string): Promise<{ books: BookSummary[] }> {
  const config = await loadOrInitConfig(workspaceRoot);
  return { books: config.books };
}

function unsupportedCountryError(received: unknown): AccountingError {
  return new AccountingError(400, `unsupported country code ${JSON.stringify(received)} — must be one of: ${SUPPORTED_COUNTRY_CODES.join(", ")}`);
}

function unsupportedFiscalYearEndError(received: unknown): AccountingError {
  return new AccountingError(
    400,
    `unsupported fiscalYearEnd ${JSON.stringify(received)} — must be a closing-month number ${FISCAL_YEAR_END_MONTHS.join(", ")} (1 = January … 12 = December)`,
  );
}

/** Coerce + validate a free-form `fiscalYearEnd` from any ingress path
 *  (REST body, MCP tool args, direct callers). The service is the
 *  validation boundary, so this is deliberately tolerant of input SHAPE
 *  but strict about the resulting value:
 *    - absent / null / empty string → `undefined` (field omitted; the
 *      caller decides default-vs-no-op);
 *    - a number, or a numeric string ("8") from a hand-rolled client →
 *      that month;
 *    - a legacy calendar-quarter token ("Q1".."Q4") from a stale client
 *      → its closing month (same Q1→3 mapping the read side applies);
 *    - anything else non-empty (a typo, garbage, an out-of-range or
 *      non-integer number) → 400, echoing the ORIGINAL value so the
 *      bad payload can't be silently mistaken for the default. */
function coerceFiscalYearEndInput(raw: unknown): FiscalYearEnd | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  let month: unknown = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") return undefined;
    if (/^Q[1-4]$/.test(trimmed)) return resolveFiscalYearEnd(trimmed);
    month = /^-?\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  }
  if (!isFiscalYearEnd(month)) throw unsupportedFiscalYearEndError(raw);
  return month;
}

/** Boundary checks for updateBook (name / country only — fiscalYearEnd is
 *  coerced + validated separately via `coerceFiscalYearEndInput`). Throws on
 *  the first failure so the surrounding function stays under the
 *  cognitive-complexity threshold, and hands back the country to persist:
 *  `undefined` = the field was omitted, `""` = explicit clear. */
function parseUpdateBookInput(input: { name?: string | undefined; country?: string | undefined }): SupportedCountryCode | "" | undefined {
  if (input.name !== undefined && (typeof input.name !== "string" || input.name.trim() === "")) {
    throw new AccountingError(400, "name must be a non-empty string when supplied");
  }
  const { country } = input;
  // Empty string is the explicit "clear the field" sentinel from the
  // settings UI; anything else has to land in the curated list, same
  // contract as createBook.
  if (country === undefined || country === "") return country;
  if (!isSupportedCountryCode(country)) {
    throw unsupportedCountryError(country);
  }
  return country;
}

export async function createBook(
  input: { id?: string | undefined; name: string; currency?: string | undefined; country?: string | undefined; fiscalYearEnd?: unknown },
  workspaceRoot?: string,
): Promise<{ book: BookSummary }> {
  if (typeof input.name !== "string" || input.name.trim() === "") {
    throw new AccountingError(400, "name is required");
  }
  // Country, when supplied, must be one of the curated codes — keeps
  // the UI dropdown, the role prompt's per-jurisdiction guidance, and
  // the on-disk JSON in sync. A typo from the LLM or an untrusted
  // client is rejected here rather than silently persisted.
  const { country } = input;
  if (country !== undefined && !isSupportedCountryCode(country)) {
    throw unsupportedCountryError(country);
  }
  const fiscalYearEnd = coerceFiscalYearEndInput(input.fiscalYearEnd) ?? DEFAULT_FISCAL_YEAR_END;
  const config = await loadOrInitConfig(workspaceRoot);
  // Auto-generate when no caller id is supplied — every book,
  // including the very first one, gets a generated id. Explicit
  // caller-supplied ids (from a custom config import or a CLI tool)
  // are kept verbatim so users with their own naming scheme can
  // adopt it.
  const bookId = input.id ?? (await generateBookId(config, workspaceRoot));
  // Guard against caller-supplied path-traversal ids before any
  // fs touch (createBook → ensureBookDir → writeAccounts →
  // writeConfig). Auto-generated ids always pass.
  if (!isSafeBookId(bookId)) {
    throw new AccountingError(400, `invalid book id ${JSON.stringify(bookId)} — allowed characters are A-Z a-z 0-9 _ - (1-64 chars; cannot start with _ or -)`);
  }
  if (findBook(config, bookId)) {
    throw new AccountingError(409, `book ${JSON.stringify(bookId)} already exists`);
  }
  if (await bookExists(bookId, workspaceRoot)) {
    throw new AccountingError(409, `book directory ${JSON.stringify(bookId)} already exists on disk`);
  }
  const book: BookSummary = {
    id: bookId,
    name: input.name,
    currency: input.currency ?? DEFAULT_CURRENCY,
    ...(country ? { country } : {}),
    fiscalYearEnd,
    createdAt: new Date().toISOString(),
  };
  assertConfigWritable(workspaceRoot);
  await ensureBookDir(bookId, workspaceRoot);
  await writeAccounts(bookId, [...DEFAULT_ACCOUNTS], workspaceRoot);
  const nextConfig: AccountingConfig = { books: [...config.books, book] };
  await writeConfig(nextConfig, workspaceRoot);
  publishBooksChanged(workspaceRoot);
  return { book };
}

export async function updateBook(
  input: { bookId: string; name?: string | undefined; country?: string | undefined; fiscalYearEnd?: unknown },
  workspaceRoot?: string,
): Promise<{ book: BookSummary }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const target = findBook(config, input.bookId);
  if (!target) {
    throw new AccountingError(404, `book ${JSON.stringify(input.bookId)} not found`);
  }
  const country = parseUpdateBookInput(input);
  // Coerce + validate up front so a malformed value 400s before any
  // write (undefined = the field was omitted → leave it untouched).
  const fiscalYearEnd = coerceFiscalYearEndInput(input.fiscalYearEnd);
  // Currency intentionally absent — once entries reference per-book
  // amounts, switching currency would silently re-interpret every
  // historical figure. Country / name / fiscalYearEnd are pure metadata;
  // safe to swap. Changing fiscalYearEnd does not move any entries —
  // it only changes how the date-range shortcuts resolve from now on.
  const next: BookSummary = {
    ...target,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(country ? { country } : {}),
    ...(fiscalYearEnd !== undefined ? { fiscalYearEnd } : {}),
  };
  // Strip an explicitly-cleared country so the JSON file stays clean
  // (matches the createBook policy of omitting the field when unset).
  if (country === "") delete next.country;
  const nextConfig: AccountingConfig = {
    books: config.books.map((book) => (book.id === input.bookId ? next : book)),
  };
  await writeConfig(nextConfig, workspaceRoot);
  publishBooksChanged(workspaceRoot);
  return { book: next };
}

export async function deleteBook(
  input: { bookId: string; confirm: boolean },
  workspaceRoot?: string,
): Promise<{ deletedBookId: string; deletedBookName: string }> {
  if (!input.confirm) {
    throw new AccountingError(400, "deleteBook requires confirm: true");
  }
  const config = await loadOrInitConfig(workspaceRoot);
  const target = findBook(config, input.bookId);
  if (!target) {
    throw new AccountingError(404, `book ${JSON.stringify(input.bookId)} not found`);
  }
  // Stop any in-flight rebuild before removing the directory; otherwise
  // writeSnapshot could re-create the tree via mkdir-recursive after
  // we delete it, leaving an orphaned book folder on disk.
  assertConfigWritable(workspaceRoot);
  cancelRebuild(input.bookId, workspaceRoot);
  await awaitRebuildIdle(input.bookId, workspaceRoot);
  await removeBookDir(input.bookId, workspaceRoot);
  const remaining = config.books.filter((book) => book.id !== input.bookId);
  await writeConfig({ books: remaining }, workspaceRoot);
  publishBooksChanged(workspaceRoot);
  // Capture the name BEFORE the splice so the LLM-facing message
  // can reference the human-readable book the user just deleted.
  return { deletedBookId: input.bookId, deletedBookName: target.name };
}

// ── accounts ───────────────────────────────────────────────────────

export async function listAccounts(input: { bookId?: string | undefined }, workspaceRoot?: string): Promise<{ bookId: string; accounts: Account[] }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  return { bookId, accounts: await readAccounts(bookId, workspaceRoot) };
}

/** Parse the caller's account, then apply the one rule the chart owns
 *  rather than the record: codes starting with `_` are reserved for the
 *  synthetic rows the report layer injects (e.g. `_currentEarnings` in
 *  the Equity section). A user account there would either duplicate a
 *  B/S row or hide a real account behind the synthetic label. */
function parseUpsertAccount(raw: unknown): Account {
  const parsed = parseAccountInput(raw);
  if (!parsed.ok) throw new AccountingError(400, parsed.message);
  if (parsed.account.code.startsWith("_")) {
    throw new AccountingError(
      400,
      `account code ${JSON.stringify(parsed.account.code)} is reserved (codes starting with _ are used for synthetic report rows)`,
    );
  }
  return parsed.account;
}

/** Insert or replace the account in the chart. The whitelist +
 *  active-flag policy lives in normalizeStoredAccount (see
 *  ./accountNormalize.ts) so it stays unit-testable in isolation.
 *  `previousType` is null for a new code — callers use it to decide
 *  whether aggregation across periods just changed meaning. */
function applyAccount(accounts: readonly Account[], account: Account): { next: Account[]; previousType: AccountType | null } {
  const existingIdx = accounts.findIndex((stored) => stored.code === account.code);
  const existing = existingIdx >= 0 ? accounts[existingIdx] : undefined;
  const stored = normalizeStoredAccount(account, existing);
  const next = [...accounts];
  if (existingIdx >= 0) next[existingIdx] = stored;
  else next.push(stored);
  // `existing ? … : null`, not `existing?.type ?? null`: a book written
  // before the account payload was parsed can hold a record whose `type`
  // is missing, and collapsing that into "no previous type" would skip
  // the invalidation below on the very upsert that repairs it.
  return { next, previousType: existing ? existing.type : null };
}

export async function upsertAccount(
  input: { bookId?: string | undefined; account: unknown },
  workspaceRoot?: string,
): Promise<{ bookId: string; account: Account; accounts: Account[] }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const account = parseUpsertAccount(input.account);
  const { next, previousType } = applyAccount(await readAccounts(bookId, workspaceRoot), account);
  const typeChanged = previousType !== null && previousType !== account.type;
  if (typeChanged) assertRecordable(bookId, [], workspaceRoot);
  await writeAccounts(bookId, next, workspaceRoot);
  // Type changes affect aggregation across periods — drop every
  // snapshot to be safe. Pure name / note changes don't, but
  // distinguishing isn't worth the complexity.
  if (typeChanged) {
    scheduleRebuild(bookId, "0000-00", workspaceRoot);
    await invalidateAllSnapshots(bookId, workspaceRoot);
  }
  publishBookChange(bookId, { kind: ACCOUNTING_BOOK_EVENT_KINDS.accounts }, workspaceRoot);
  return { bookId, account, accounts: next };
}

// ── journal entries ────────────────────────────────────────────────

interface BatchValidationFailure {
  index: number;
  errors: unknown;
}

interface BatchParseResult {
  failures: BatchValidationFailure[];
  items: ParsedEntry[];
}

// All-or-nothing parse: collect failures across every entry so the
// whole batch can be rejected before any write touches disk (a
// half-applied batch can never end up persisted). The parsed items
// ride along so the build step gets a shape something checked.
function parseBatchEntries(items: readonly unknown[], accounts: readonly Account[]): BatchParseResult {
  const failures: BatchValidationFailure[] = [];
  const parsed: ParsedEntry[] = [];
  items.forEach((item, index) => {
    const result = parseEntry(item, accounts);
    if (result.ok) parsed.push(result.entry);
    else failures.push({ index, errors: result.errors });
  });
  return { failures, items: parsed };
}

function buildBatchEntries(items: readonly ParsedEntry[]): JournalEntry[] {
  return items.map((item) => makeEntry({ date: item.date, lines: item.lines, memo: item.memo, kind: "normal", replacesEntryId: item.replacesEntryId }));
}

// Snapshot maintenance is driven from the earliest period in the
// batch — invalidating from that point covers every later month a
// single-entry call would have invalidated individually, while
// collapsing the rebuild + publish work into one round.
// Seedless `reduce` is safe here: the sole caller (addEntries) throws on an
// empty batch, and parseBatchEntries returns one item per input entry.
function earliestPeriodOf(entries: readonly JournalEntry[]): string {
  return entries.map((entry) => periodFromDate(entry.date)).reduce((min, period) => (period < min ? period : min));
}

export async function addEntries(
  input: { bookId?: string | undefined; entries: unknown },
  workspaceRoot?: string,
): Promise<{ bookId: string; entries: JournalEntry[] }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  if (!isUnknownArray(input.entries) || input.entries.length === 0) {
    throw new AccountingError(400, "addEntries: entries must be a non-empty array");
  }
  const accounts = await readAccounts(bookId, workspaceRoot);
  const { failures, items } = parseBatchEntries(input.entries, accounts);
  if (failures.length > 0) throw new AccountingError(400, "invalid journal entries", failures);
  const built = buildBatchEntries(items);
  assertRecordable(bookId, built, workspaceRoot);
  await appendJournalBatch(bookId, built, workspaceRoot);
  const earliestPeriod = earliestPeriodOf(built);
  // scheduleRebuild first (sync, sets pendingFromPeriod) so any
  // in-flight rebuild's `isInvalidatedDuringRebuild` check sees the
  // new pending mark before our invalidate races with its write.
  scheduleRebuild(bookId, earliestPeriod, workspaceRoot);
  await invalidateSnapshotsFrom(bookId, earliestPeriod, workspaceRoot);
  publishBookChange(bookId, { kind: ACCOUNTING_BOOK_EVENT_KINDS.journal, period: earliestPeriod }, workspaceRoot);
  return { bookId, entries: built };
}

async function findEntryById(bookId: string, entryId: string, workspaceRoot?: string): Promise<JournalEntry | null> {
  const periods = await listJournalPeriods(bookId, workspaceRoot);
  for (const monthKey of periods) {
    const { entries } = await readJournalMonth(bookId, monthKey, workspaceRoot);
    const hit = entries.find((entry) => entry.id === entryId);
    if (hit) return hit;
  }
  return null;
}

export async function voidEntry(
  input: { bookId?: string | undefined; entryId: string; reason?: string | undefined; voidDate?: string | undefined },
  workspaceRoot?: string,
): Promise<{ bookId: string; reverseEntry: JournalEntry; markerEntry: JournalEntry }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const target = await findEntryById(bookId, input.entryId, workspaceRoot);
  if (!target) {
    throw new AccountingError(404, `entry ${JSON.stringify(input.entryId)} not found`);
  }
  const voidDate = input.voidDate ?? localDateString();
  const { reverse, marker } = makeVoidEntries(target, input.reason, voidDate);
  assertRecordable(bookId, [reverse, marker], workspaceRoot);
  await appendJournal(bookId, reverse, workspaceRoot);
  await appendJournal(bookId, marker, workspaceRoot);
  // Period whose snapshot is now stale = the older of the
  // original entry's month and the void's month.
  const fromPeriod = target.date < voidDate ? periodFromDate(target.date) : periodFromDate(voidDate);
  scheduleRebuild(bookId, fromPeriod, workspaceRoot);
  await invalidateSnapshotsFrom(bookId, fromPeriod, workspaceRoot);
  publishBookChange(bookId, { kind: ACCOUNTING_BOOK_EVENT_KINDS.journal, period: fromPeriod }, workspaceRoot);
  return { bookId, reverseEntry: reverse, markerEntry: marker };
}

interface ListEntriesInput {
  bookId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  accountCode?: string | undefined;
}

function entryMatchesFilters(entry: JournalEntry, input: ListEntriesInput): boolean {
  if (input.from && entry.date < input.from) return false;
  if (input.to && entry.date > input.to) return false;
  if (input.accountCode && !entry.lines.some((line) => line.accountCode === input.accountCode)) return false;
  return true;
}

export async function listEntries(
  input: ListEntriesInput,
  workspaceRoot?: string,
): Promise<{ bookId: string; entries: JournalEntry[]; voidedEntryIds: string[] }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const periods = await listJournalPeriods(bookId, workspaceRoot);
  const entries: JournalEntry[] = [];
  // Collect voided ids from the *unfiltered* set across every month —
  // an account-filtered query drops void-marker rows (they have no
  // lines), so deriving voided ids from the filtered list misses
  // them and the View loses the strikeout on the cancelled original.
  const allVoidedIds = new Set<string>();
  for (const monthKey of periods) {
    const { entries: monthEntries } = await readJournalMonth(bookId, monthKey, workspaceRoot);
    for (const voidedId of voidedIdSet(monthEntries)) allVoidedIds.add(voidedId);
    if (input.from && monthKey < input.from.slice(0, 7)) continue;
    if (input.to && monthKey > input.to.slice(0, 7)) continue;
    for (const entry of monthEntries) {
      if (entryMatchesFilters(entry, input)) entries.push(entry);
    }
  }
  return { bookId, entries, voidedEntryIds: Array.from(allVoidedIds).sort() };
}

// ── opening balances ───────────────────────────────────────────────

export async function getOpeningBalances(
  input: { bookId?: string | undefined },
  workspaceRoot?: string,
): Promise<{ bookId: string; opening: JournalEntry | null }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const all = await readAllEntries(bookId, workspaceRoot);
  return { bookId, opening: findActiveOpening(all) };
}

export async function setOpeningBalances(
  input: { bookId?: string | undefined; asOfDate: string; lines: unknown; memo?: string | undefined },
  workspaceRoot?: string,
): Promise<{ bookId: string; openingEntry: JournalEntry; replacedExisting: boolean }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const accounts = await readAccounts(bookId, workspaceRoot);
  const all = await readAllEntries(bookId, workspaceRoot);
  const parsed = parseOpening({
    asOfDate: input.asOfDate,
    lines: input.lines,
    accounts,
    existingEntries: all,
  });
  if (!parsed.ok) {
    throw new AccountingError(400, "invalid opening balances", parsed.errors);
  }
  // Replace-mode: void any existing active opening so the new one
  // is unambiguous. The marker is dated today (when the void
  // happened), not the original opening date.
  const existing = findActiveOpening(all);
  const voided = existing ? makeVoidEntries(existing, "replaced via setOpeningBalances", localDateString()) : null;
  const opening = makeEntry({
    date: input.asOfDate,
    lines: parsed.lines,
    memo: input.memo ?? "Opening balances",
    kind: "opening",
  });
  const recorded = voided ? [voided.reverse, voided.marker, opening] : [opening];
  assertRecordable(bookId, recorded, workspaceRoot);
  for (const entry of recorded) await appendJournal(bookId, entry, workspaceRoot);
  scheduleRebuild(bookId, "0000-00", workspaceRoot);
  await invalidateAllSnapshots(bookId, workspaceRoot);
  publishBookChange(bookId, { kind: ACCOUNTING_BOOK_EVENT_KINDS.opening }, workspaceRoot);
  return { bookId, openingEntry: opening, replacedExisting: existing !== null };
}

// ── reports ────────────────────────────────────────────────────────

function endDateOfPeriod(period: ReportPeriod): string {
  if (period.kind === "month") {
    const [year = Number.NaN, month = Number.NaN] = period.period.split("-").map((segment) => parseInt(segment, 10));
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${period.period}-${String(last).padStart(2, "0")}`;
  }
  return period.to;
}

export async function getBalanceSheetReport(
  input: { bookId?: string | undefined; period: ReportPeriod },
  workspaceRoot?: string,
): Promise<{ bookId: string; balanceSheet: ReturnType<typeof buildBalanceSheet> }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const accounts = await readAccounts(bookId, workspaceRoot);
  const balances = await balancesAsOf(bookId, input.period, workspaceRoot);
  return {
    bookId,
    balanceSheet: buildBalanceSheet({
      accounts,
      balances,
      asOf: endDateOfPeriod(input.period),
    }),
  };
}

/** Resolve closing balances at the end of a `ReportPeriod`. Month
 *  periods hit the snapshot cache; range periods with a mid-month
 *  `to` date have to filter the journal directly because the
 *  end-of-month snapshot would include activity past `to`. */
async function balancesAsOf(bookId: string, period: ReportPeriod, workspaceRoot?: string): Promise<ReturnType<typeof aggregateBalances>> {
  if (period.kind === "month") {
    const snap = await getOrBuildSnapshot(bookId, period.period, workspaceRoot);
    return [...snap.balances];
  }
  const all = await readAllEntries(bookId, workspaceRoot);
  const filtered = all.filter((entry) => entry.date <= period.to);
  return aggregateBalances(filtered);
}

export async function getProfitLossReport(
  input: { bookId?: string | undefined; period: ReportPeriod },
  workspaceRoot?: string,
): Promise<{ bookId: string; profitLoss: ReturnType<typeof buildProfitLoss> }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const accounts = await readAccounts(bookId, workspaceRoot);
  const all = await readAllEntries(bookId, workspaceRoot);
  const fromDate = input.period.kind === "month" ? `${input.period.period}-01` : input.period.from;
  const toDate = endDateOfPeriod(input.period);
  return { bookId, profitLoss: buildProfitLoss({ accounts, entries: all, from: fromDate, to: toDate }) };
}

export async function getLedgerReport(
  input: { bookId?: string | undefined; accountCode: string; period?: ReportPeriod | undefined },
  workspaceRoot?: string,
): Promise<{ bookId: string; ledger: ReturnType<typeof buildLedger> }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const accounts = await readAccounts(bookId, workspaceRoot);
  const account = accounts.find((acct) => acct.code === input.accountCode);
  if (!account) {
    throw new AccountingError(404, `account ${JSON.stringify(input.accountCode)} not found`);
  }
  const all = await readAllEntries(bookId, workspaceRoot);
  const fromDate = input.period?.kind === "month" ? `${input.period.period}-01` : input.period?.from;
  const toDate = input.period ? endDateOfPeriod(input.period) : undefined;
  return { bookId, ledger: buildLedger({ account, entries: all, from: fromDate, to: toDate }) };
}

// ── time series ────────────────────────────────────────────────────

function ensureValidYmd(label: string, value: unknown): string {
  // Reuse the journal-side helper so impossible days (`2025-02-30`,
  // `2025-13-01`) AND silent year drift (`0099-01-01` → 1999 via
  // `Date.UTC` legacy two-digit handling) are both rejected — rolling
  // a separate regex+lastDay check here missed the latter.
  if (typeof value !== "string" || !isValidCalendarDate(value)) {
    throw new AccountingError(400, `getTimeSeries: ${label} must be a valid YYYY-MM-DD calendar date`);
  }
  return value;
}

function ensureMetric(value: unknown): TimeSeriesMetric {
  const metric = TIME_SERIES_METRICS.find((candidate) => candidate === value);
  if (metric === undefined) {
    throw new AccountingError(400, `getTimeSeries: metric must be one of ${TIME_SERIES_METRICS.join(", ")}`);
  }
  return metric;
}

function ensureGranularity(value: unknown): TimeSeriesGranularity {
  const granularity = TIME_SERIES_GRANULARITIES.find((candidate) => candidate === value);
  if (granularity === undefined) {
    throw new AccountingError(400, `getTimeSeries: granularity must be one of ${TIME_SERIES_GRANULARITIES.join(", ")}`);
  }
  return granularity;
}

function resolveAccountCode(metric: TimeSeriesMetric, raw: unknown): string | undefined {
  if (metric === "accountBalance") {
    if (typeof raw !== "string" || raw === "") {
      throw new AccountingError(400, "getTimeSeries: accountCode is required when metric is accountBalance");
    }
    return raw;
  }
  if (raw !== undefined && raw !== "") {
    throw new AccountingError(400, "getTimeSeries: accountCode is only allowed when metric is accountBalance");
  }
  return undefined;
}

export interface TimeSeriesReportInput {
  bookId?: string | undefined;
  metric: unknown;
  granularity: unknown;
  from: unknown;
  to: unknown;
  accountCode?: unknown;
}

export interface TimeSeriesReport {
  bookId: string;
  metric: TimeSeriesMetric;
  granularity: TimeSeriesGranularity;
  from: string;
  to: string;
  accountCode?: string;
  points: TimeSeriesPoint[];
}

interface ValidatedTimeSeriesInput {
  metric: TimeSeriesMetric;
  granularity: TimeSeriesGranularity;
  from: string;
  toDate: string;
  accountCode: string | undefined;
}

function validateTimeSeriesInput(input: TimeSeriesReportInput): ValidatedTimeSeriesInput {
  const metric = ensureMetric(input.metric);
  const granularity = ensureGranularity(input.granularity);
  const from = ensureValidYmd("from", input.from);
  const toDate = ensureValidYmd("to", input.to);
  if (from > toDate) throw new AccountingError(400, "getTimeSeries: from must be on or before to");
  const accountCode = resolveAccountCode(metric, input.accountCode);
  return { metric, granularity, from, toDate, accountCode };
}

interface TimeSeriesBookContext {
  bookId: string;
  fiscalYearEnd: FiscalYearEnd;
  accounts: Account[];
}

async function loadTimeSeriesBookContext(requestedBookId: string | undefined, workspaceRoot?: string): Promise<TimeSeriesBookContext> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, requestedBookId);
  const book = findBook(config, bookId);
  // resolveBookId guarantees the book exists; resolveFiscalYearEnd
  // covers both the type-checker fallback and any legacy token that
  // slipped past the read-side normalisation.
  const fiscalYearEnd: FiscalYearEnd = resolveFiscalYearEnd(book?.fiscalYearEnd);
  const accounts = await readAccounts(bookId, workspaceRoot);
  return { bookId, fiscalYearEnd, accounts };
}

export async function getTimeSeriesReport(input: TimeSeriesReportInput, workspaceRoot?: string): Promise<TimeSeriesReport> {
  const { metric, granularity, from, toDate, accountCode } = validateTimeSeriesInput(input);
  const { bookId, fiscalYearEnd, accounts } = await loadTimeSeriesBookContext(input.bookId, workspaceRoot);
  if (accountCode && !accounts.some((acct) => acct.code === accountCode)) {
    throw new AccountingError(404, `getTimeSeries: account ${JSON.stringify(accountCode)} not found`);
  }
  const entries = await readAllEntries(bookId, workspaceRoot);
  const buckets = bucketize({ from, to: toDate, granularity, fiscalYearEnd });
  const points = buildTimeSeries({ buckets, entries, accounts, metric, accountCode });
  const report: TimeSeriesReport = { bookId, metric, granularity, from, to: toDate, points };
  if (accountCode) report.accountCode = accountCode;
  return report;
}

// ── snapshot admin ─────────────────────────────────────────────────

export async function rebuildSnapshots(input: { bookId?: string | undefined }, workspaceRoot?: string): Promise<{ bookId: string; rebuilt: string[] }> {
  const config = await loadOrInitConfig(workspaceRoot);
  const bookId = resolveBookId(config, input.bookId);
  const result = await rebuildAllSnapshots(bookId, workspaceRoot);
  publishBookChange(bookId, { kind: ACCOUNTING_BOOK_EVENT_KINDS.snapshotsReady }, workspaceRoot);
  return { bookId, rebuilt: result.rebuilt };
}

// Direct access for tests / lazy paths that want to bypass the
// snapshot cache.
export { aggregateBalances, balancesAtEndOf };

// The journal is append-only and a retry appends again, so a book whose snapshots may not be removed must refuse the
// request before anything is recorded.
import { after, afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";
import { addEntries, createBook, deleteBook, setOpeningBalances, upsertAccount, voidEntry } from "../../src/server/service.js";
import { bookRoot } from "../../src/server/io.js";
import { _resetRebuildQueueForTesting, awaitRebuildIdle } from "../../src/server/snapshotCache.js";

const roots: string[] = [];
const makeRoot = (): string => {
  const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "acct-refused-")));
  roots.push(dir);
  return dir;
};
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const LINES = [
  { accountCode: "1000", debit: 100 },
  { accountCode: "4000", credit: 100 },
];

const filesUnder = (dir: string): [string, string][] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((found) => found.isFile())
    .map((found): [string, string] => [path.join(found.parentPath, found.name), readFileSync(path.join(found.parentPath, found.name), "utf-8")])
    .sort(([left], [right]) => left.localeCompare(right));

describe("a book whose snapshots folder leads outside the workspace", () => {
  const setup = { root: "", bookId: "", entryId: "" };

  beforeEach(async () => {
    await _resetRebuildQueueForTesting();
    setup.root = makeRoot();
    setup.bookId = (await createBook({ name: "Test" }, setup.root)).book.id;
    const { entries } = await addEntries({ bookId: setup.bookId, entries: [{ date: "2026-04-01", lines: LINES }] }, setup.root);
    setup.entryId = entries[0]?.id ?? "";
    await awaitRebuildIdle(setup.bookId, setup.root);
    const elsewhere = makeRoot();
    writeFileSync(path.join(elsewhere, "2026-04.json"), "{}");
    const snapshots = path.join(bookRoot(setup.bookId, setup.root), "snapshots");
    rmSync(snapshots, { recursive: true, force: true });
    symlinkSync(elsewhere, snapshots, "junction");
    configureWorkspaceBoundary({ root: setup.root, enforced: () => true });
  });
  afterEach(() => configureWorkspaceBoundary(null));

  const requests: [string, () => Promise<unknown>][] = [
    ["addEntries", () => addEntries({ bookId: setup.bookId, entries: [{ date: "2026-04-02", lines: LINES }] }, setup.root)],
    ["voidEntry", () => voidEntry({ bookId: setup.bookId, entryId: setup.entryId }, setup.root)],
    ["setOpeningBalances", () => setOpeningBalances({ bookId: setup.bookId, asOfDate: "2026-01-01", lines: [] }, setup.root)],
    ["upsertAccount", () => upsertAccount({ bookId: setup.bookId, account: { code: "1000", name: "Cash", type: "expense" } }, setup.root)],
  ];
  requests.forEach(([name, request]) => {
    it(`${name} refuses and records nothing`, async () => {
      const recorded = filesUnder(bookRoot(setup.bookId, setup.root));
      await assert.rejects(request(), { name: "WorkspaceEscapeError" });
      assert.deepEqual(filesUnder(bookRoot(setup.bookId, setup.root)), recorded);
    });
  });
});

describe("a book where one month's journal may not be appended to", () => {
  const setup = { root: "", bookId: "" };
  const journal = (): string => path.join(bookRoot(setup.bookId, setup.root), "journal");

  beforeEach(async () => {
    await _resetRebuildQueueForTesting();
    setup.root = makeRoot();
    setup.bookId = (await createBook({ name: "Test" }, setup.root)).book.id;
    await setOpeningBalances({ bookId: setup.bookId, asOfDate: "2026-01-01", lines: [] }, setup.root);
    await awaitRebuildIdle(setup.bookId, setup.root);
    symlinkSync(path.join(setup.root, "..", "acct-missing"), path.join(journal(), "2026-05.jsonl"), "junction");
    configureWorkspaceBoundary({ root: setup.root, enforced: () => true });
  });
  afterEach(() => configureWorkspaceBoundary(null));

  it("records none of a batch that also covers other months", async () => {
    const recorded = filesUnder(journal());
    const entries = ["2026-04-01", "2026-05-01"].map((date) => ({ date, lines: LINES }));
    await assert.rejects(addEntries({ bookId: setup.bookId, entries }, setup.root), { name: "WorkspaceEscapeError" });
    assert.deepEqual(filesUnder(journal()), recorded);
  });

  it("keeps the current opening balances when the new ones fall in that month", async () => {
    const recorded = filesUnder(journal());
    const request = { bookId: setup.bookId, asOfDate: "2026-05-01", lines: [] };
    await assert.rejects(setOpeningBalances(request, setup.root), { name: "WorkspaceEscapeError" });
    assert.deepEqual(filesUnder(journal()), recorded);
  });
});

describe("books whose config leads outside the workspace while the books folder leads back in", () => {
  const setup = { root: "", books: "", bookId: "" };

  beforeEach(async () => {
    await _resetRebuildQueueForTesting();
    setup.root = makeRoot();
    setup.bookId = (await createBook({ name: "Existing" }, setup.root)).book.id;
    const accounting = path.dirname(path.dirname(bookRoot(setup.bookId, setup.root)));
    const elsewhere = path.join(makeRoot(), "accounting");
    renameSync(accounting, elsewhere);
    symlinkSync(elsewhere, accounting, "junction");
    setup.books = path.join(setup.root, "books-inside");
    renameSync(path.join(elsewhere, "books"), setup.books);
    symlinkSync(setup.books, path.join(elsewhere, "books"), "junction");
    configureWorkspaceBoundary({ root: setup.root, enforced: () => true });
  });
  afterEach(() => configureWorkspaceBoundary(null));

  const requests: [string, () => Promise<unknown>][] = [
    ["createBook", () => createBook({ name: "New" }, setup.root)],
    ["deleteBook", () => deleteBook({ bookId: setup.bookId, confirm: true }, setup.root)],
  ];
  requests.forEach(([name, request]) => {
    it(`${name} refuses and changes no book`, async () => {
      const before = filesUnder(setup.books);
      await assert.rejects(request(), { name: "WorkspaceEscapeError" });
      assert.deepEqual(readdirSync(setup.books), [setup.bookId]);
      assert.deepEqual(filesUnder(setup.books), before);
    });
  });
});

// presentSpreadsheet's `data` calls against the host's real artifacts FileOps.

import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pluginCore, type SpreadsheetArgs } from "@gui-chat-plugin/spreadsheet";
import type { FileOps, ToolContext } from "gui-chat-protocol";
import { makeConfinedFileOps } from "../../../server/plugins/confined-file-ops.js";
import { reportingChanges } from "../../../server/plugins/spreadsheet-call.js";

const CSV = "region,amount\neast,10\nwest,20\n";
const UPLOAD = "artifacts/uploads/sales.csv";

let base = "";
let changed: string[] = [];
let artifacts: FileOps;

const callData = (data: SpreadsheetArgs["data"], files = artifacts) => {
  const context: ToolContext & { files: { artifacts: FileOps } } = { files: { artifacts: files } };
  return pluginCore.execute(context, { title: "Sales", data });
};

describe("presentSpreadsheet data.import", () => {
  beforeEach(() => {
    base = mkdtempSync(path.join(tmpdir(), "data-import-"));
    mkdirSync(path.join(base, "artifacts", "uploads"), { recursive: true });
    writeFileSync(path.join(base, UPLOAD), CSV);
    changed = [];
    artifacts = reportingChanges(makeConfinedFileOps({ root: path.join(base, "artifacts"), trustedRoot: base }), (rel) => changed.push(rel));
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it("copies the file beside its description, reports both, and shows the dataset as fresh", async () => {
    const result = await callData({ import: UPLOAD });
    const ref = result.dataRefs?.[0]?.ref;
    assert.equal(ref?.path, "artifacts/data/sales.csv");
    assert.equal(readFileSync(path.join(base, "artifacts/data/sales.csv"), "utf8"), CSV);
    assert.deepEqual(changed, ["data/sales.csv", "data/sales.csv.gcmeta.json"]);
    const shown = await callData({ show: { id: ref.id, path: ref.path } });
    assert.match(shown.message ?? "", /fresh/);
  });

  it("keeps both datasets when the same name is imported twice at once", async () => {
    const results = await Promise.all([callData({ import: UPLOAD }), callData({ import: UPLOAD })]);
    assert.deepEqual(results.map((result) => result.dataRefs?.[0]?.ref.path).sort(), ["artifacts/data/sales (2).csv", "artifacts/data/sales.csv"]);
    assert.equal(readdirSync(path.join(base, "artifacts/data")).length, 4);
  });

  it("reports the copied file when its description cannot be stored", async () => {
    const { writeIf } = artifacts;
    assert.ok(writeIf);
    const failing: FileOps = {
      ...artifacts,
      writeIf: async (rel, content, expect) => {
        if (rel.endsWith(".gcmeta.json")) throw new Error("disk full");
        return writeIf(rel, content, expect);
      },
    };
    await assert.rejects(callData({ import: UPLOAD }, failing), /could not create its description/);
    assert.deepEqual(changed, ["data/sales.csv"]);
  });
});

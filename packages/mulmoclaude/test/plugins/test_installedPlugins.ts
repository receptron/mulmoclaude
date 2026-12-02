// Tests for the pure parts of Settings → Installed plugins (#3703): the request bodies, the ledger
// lock, the listed rows, and the plan comparison the install step is refused on.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import type { InstallPlan, LedgerEntry } from "@mulmoclaude/core/runtime-plugins";
import { isInstallPlanView, samePlanView, type InstallPlanView } from "../../src/config/installedPlugins.js";
import { createLedgerLock, FILE_SOURCE_REFUSED, installRequest, planRequest, uninstallRequest } from "../../server/plugins/installedPluginRequests.js";
import { installedPluginRows, planView } from "../../server/plugins/installedPluginRows.js";

const entry: LedgerEntry = {
  name: "x-plugin",
  version: "1.0.0",
  tgz: "x-plugin-1.0.0-abc.tgz",
  installedAt: "2026-12-02T00:00:00.000Z",
  source: "npm:x-plugin@1.0.0",
};

const replaced = { version: "1.0.0", source: "npm:x-plugin@1.0.0", tgz: "x-plugin-1.0.0-abc.tgz", installedAt: "2026-12-02T00:00:00.000Z" };

const view: InstallPlanView = { name: "x-plugin", version: "2.0.0", source: "npm:x-plugin@2.0.0", tgz: "x-plugin-2.0.0-def.tgz", replaces: replaced };

const errorOf = <T>(parsed: { ok: true; value: T } | { ok: false; error: string }): string | null => (parsed.ok ? null : parsed.error);

describe("request bodies", () => {
  it("takes a trimmed source, and refuses a missing, blank or over-long one", () => {
    assert.deepEqual(planRequest({ source: "  x-plugin@2.0.0 " }), { ok: true, value: { source: "x-plugin@2.0.0" } });
    for (const body of [null, {}, { source: 3 }, { source: "   " }]) assert.equal(errorOf(planRequest(body)), "source is required", JSON.stringify(body));
    assert.match(errorOf(planRequest({ source: "x".repeat(301) })) ?? "", /longer than 300/);
  });

  it("refuses a file: source in any case, pointing at the command instead", () => {
    for (const source of ["file:/etc/passwd", "FILE:/tmp/x.tgz", " File:x.tgz"]) {
      assert.equal(errorOf(planRequest({ source })), FILE_SOURCE_REFUSED, source);
      assert.equal(errorOf(installRequest({ source, plan: view })), FILE_SOURCE_REFUSED, source);
    }
  });

  it("needs the whole plan Check returned to install", () => {
    assert.deepEqual(installRequest({ source: "x-plugin", plan: view }), { ok: true, value: { source: "x-plugin", plan: view } });
    for (const plan of [undefined, null, {}, { ...view, tgz: 1 }, { ...view, replaces: { version: "1.0.0" } }]) {
      assert.match(errorOf(installRequest({ source: "x-plugin", plan })) ?? "", /plan is required/, JSON.stringify(plan));
    }
  });

  it("takes a name to remove", () => {
    assert.deepEqual(uninstallRequest({ name: " x-plugin " }), { ok: true, value: { name: "x-plugin" } });
    assert.equal(errorOf(uninstallRequest({ name: "" })), "name is required");
  });
});

describe("createLedgerLock", () => {
  it("lets one holder in at a time, and the next after release", () => {
    const lock = createLedgerLock();
    assert.equal(lock.acquire(), true);
    assert.equal(lock.acquire(), false);
    lock.release();
    assert.equal(lock.acquire(), true);
  });
});

describe("installedPluginRows", () => {
  it("names the tool only when the loaded plugin is the same name AND version", () => {
    const loaded = [{ name: "x-plugin", version: "1.0.0", toolName: "doX" }];
    assert.equal(installedPluginRows([entry], loaded)[0]?.toolName, "doX");
    assert.equal(installedPluginRows([{ ...entry, version: "2.0.0" }], loaded)[0]?.toolName, null);
    assert.equal(installedPluginRows([entry], [])[0]?.toolName, null);
  });

  it("shows a missing source as null", () => {
    const { source: __omitted, ...handWritten } = entry;
    assert.equal(installedPluginRows([handWritten], [])[0]?.source, null);
  });
});

describe("planView and samePlanView", () => {
  const plan: InstallPlan = { name: view.name, version: view.version, source: view.source, tgz: view.tgz, replaces: entry };

  it("cuts the replaced entry down to what the page shows, and passes its own guard", () => {
    assert.deepEqual(planView(plan), view);
    assert.equal(isInstallPlanView(planView(plan)), true);
    assert.equal(planView({ ...plan, replaces: null }).replaces, null);
  });

  it("is equal only when every field is", () => {
    assert.equal(samePlanView(view, { ...view }), true);
    const changes: InstallPlanView[] = [
      { ...view, name: "y" },
      { ...view, version: "2.0.1" },
      { ...view, source: "github:o/r#v2" },
      { ...view, tgz: "other.tgz" },
      { ...view, replaces: null },
      ...(["version", "source", "tgz", "installedAt"] as const).map((field) => ({ ...view, replaces: { ...replaced, [field]: "changed" } })),
    ];
    for (const changed of changes) assert.equal(samePlanView(view, changed), false, JSON.stringify(changed));
    assert.equal(samePlanView({ ...view, replaces: null }, { ...view, replaces: null }), true);
  });
});

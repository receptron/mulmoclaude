// The ledger and package.json rules every host reading the same workspace relies on, over generated
// inputs: which ledger entries count, and which file a plugin's package.json names as its entry.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isLedgerEntry, parseLedger } from "../../src/runtime-plugins/ledger.ts";
import { resolveEntrySpecifier, toPackageJson } from "../../src/runtime-plugins/packageJson.ts";

const SEED = Number(process.env.RUNTIME_PLUGINS_SEED ?? 20261130);
const CASES = 2000;

function makeRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

function pickFrom<T>(random: () => number, values: readonly T[]): T {
  const value = values[Math.floor(random() * values.length)];
  if (value === undefined) throw new Error("pickFrom: nothing to pick");
  return value;
}

const LEDGER_FIELDS = ["name", "version", "tgz", "installedAt"] as const;
const FIELD_VALUES: readonly unknown[] = ["s", "s", "s", "", 0, 1, null, false, ["a"], { a: 1 }];

function generateEntry(random: () => number): unknown {
  const pick = <T>(values: readonly T[]): T => pickFrom(random, values);
  const shape = pick(["record", "record", "record", "proto", "jsonProto", "null", "array", "string"]);
  if (shape === "proto") return Object.create({ name: "a", version: "1", tgz: "a.tgz", installedAt: "t" });
  if (shape === "jsonProto") return JSON.parse('{"__proto__":{"name":"a"},"version":"1","tgz":"a.tgz","installedAt":"t"}');
  if (shape === "null") return null;
  if (shape === "array") return ["name", "version"];
  if (shape === "string") return "entry";
  const fields = [...LEDGER_FIELDS, "source", "extra"].filter(() => random() < 0.85);
  return Object.fromEntries(fields.map((field) => [field, pick(FIELD_VALUES)]));
}

function generateExports(random: () => number, depth = 0): unknown {
  const pick = <T>(values: readonly T[]): T => pickFrom(random, values);
  if (depth > 2) return pick(["./a.js", 3, null]);
  const shape = pick(["string", "array", "condition", "subpath", "null", "number"]);
  if (shape === "string") return pick(["./a.js", "./b.js", ""]);
  if (shape === "array") return Array.from({ length: Math.floor(random() * 3) }, () => generateExports(random, depth + 1));
  if (shape === "condition") {
    return Object.fromEntries(["import", "default", "require"].filter(() => random() < 0.5).map((key) => [key, generateExports(random, depth + 1)]));
  }
  if (shape === "subpath") return { ".": generateExports(random, depth + 1), "./util": "./util.js" };
  return shape === "null" ? null : 4;
}

// Every string anywhere in a value, so an entry can be checked to come from the package.json.
function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(stringsIn);
  return [];
}

describe("parseLedger", () => {
  it(`keeps exactly the well-formed entries, as the same objects in the same order (seed ${SEED})`, () => {
    const random = makeRandom(SEED);
    for (let index = 0; index < CASES; index++) {
      const raw = Array.from({ length: Math.floor(random() * 5) }, () => generateEntry(random));
      assert.deepEqual(
        parseLedger(raw).map((entry) => raw.indexOf(entry)),
        raw.flatMap((entry, position) => (isLedgerEntry(entry) ? [position] : [])),
      );
    }
  });

  it("counts an entry whose four fields are strings, extra fields and all", () => {
    const entry = { name: "@x/p", version: "1.0.0", tgz: "x-p-1.0.0.tgz", installedAt: "2026-01-01T00:00:00.000Z", source: "npm:@x/p@1.0.0" };
    assert.deepEqual(parseLedger([entry]), [entry]);
  });

  it("drops an entry missing any one field, or carrying it as a non-string", () => {
    const complete = { name: "n", version: "1", tgz: "t.tgz", installedAt: "t" };
    for (const field of LEDGER_FIELDS) {
      const missing = Object.fromEntries(Object.entries(complete).filter(([key]) => key !== field));
      assert.deepEqual(parseLedger([missing]), [], `missing ${field}`);
      assert.deepEqual(parseLedger([{ ...complete, [field]: 1 }]), [], `numeric ${field}`);
    }
  });

  it("reads anything that is not an array as an empty ledger", () => {
    for (const raw of [null, undefined, {}, "[]", 3, { 0: { name: "n" }, length: 1 }]) {
      assert.deepEqual(parseLedger(raw), []);
    }
  });
});

describe("resolveEntrySpecifier", () => {
  it(`returns null or a string taken from the package.json itself (seed ${SEED})`, () => {
    const random = makeRandom(SEED + 1);
    for (let index = 0; index < CASES; index++) {
      const raw = { exports: generateExports(random), module: random() < 0.3 ? "./m.js" : undefined, main: random() < 0.3 ? "./main.js" : 5 };
      const pkg = toPackageJson(raw);
      assert.ok(pkg);
      const entry = resolveEntrySpecifier(pkg);
      assert.ok(entry === null || (entry !== "" && stringsIn(raw).includes(entry)), JSON.stringify({ raw, entry }));
    }
  });

  it("reads each legal exports form", () => {
    const cases: [unknown, string][] = [
      ["./sugar.js", "./sugar.js"],
      [["./first.js", "./second.js"], "./first.js"],
      [{ import: "./esm.js", require: "./cjs.js" }, "./esm.js"],
      [{ ".": "./root.js", "./util": "./util.js" }, "./root.js"],
      [{ ".": { import: "./esm.js", require: "./cjs.js" } }, "./esm.js"],
    ];
    for (const [exportsField, expected] of cases) {
      assert.equal(resolveEntrySpecifier({ exports: exportsField }), expected, JSON.stringify(exportsField));
    }
  });

  it("prefers import over default, and default when import resolves to nothing", () => {
    assert.equal(resolveEntrySpecifier({ exports: { default: "./d.js", import: "./i.js" } }), "./i.js");
    assert.equal(resolveEntrySpecifier({ exports: { import: [null, 3], default: "./d.js" } }), "./d.js");
  });

  it("falls back to module, then main, only when exports names nothing", () => {
    assert.equal(resolveEntrySpecifier({ exports: { require: "./c.js" }, module: "./m.js", main: "./main.js" }), "./m.js");
    assert.equal(resolveEntrySpecifier({ main: "./main.js" }), "./main.js");
    assert.equal(resolveEntrySpecifier({ exports: "./e.js", module: "./m.js" }), "./e.js");
    assert.equal(resolveEntrySpecifier({}), null);
  });
});

describe("toPackageJson", () => {
  it("keeps only string fields, and refuses a non-object", () => {
    assert.deepEqual(toPackageJson({ name: 3, version: "1", main: ["x"], module: "./m.js", exports: { ".": "./e.js" } }), {
      name: undefined,
      version: "1",
      exports: { ".": "./e.js" },
      main: undefined,
      module: "./m.js",
    });
    for (const raw of [null, "pkg", 3, []]) assert.equal(toPackageJson(raw), null, JSON.stringify(raw));
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { boundedJson } from "../../src/scheduler/bounded-json.ts";

// JSON.stringify is the oracle: every generated value must come out as its prefix.
const GENERATED_VALUES = 3000;
const MAX_DEPTH = 4;
const MAX_WIDTH = 5;
const BUDGETS = [0, 1, 2, 7, 40, 200, 100_000];
const SEED = Number(process.env.BOUNDED_JSON_SEED ?? Date.now() % 1_000_000);

function prng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}

const STRING_PIECES = ["a", "codex", '"', "\\", "\n", "\u0001", "é", "😀", "\ud83d", "\u2028", " ", "</"];
const LEAVES: unknown[] = [null, true, false, 0, -0, 1.5, -42, NaN, Infinity, 1e21, undefined, () => 1, Symbol("s"), new Date(0)];

function generate(random: () => number, depth: number): unknown {
  const pickIndex = (length: number): number => Math.floor(random() * length);
  const piece = (): string => STRING_PIECES[pickIndex(STRING_PIECES.length)] ?? "";
  const roll = random();
  if (depth >= MAX_DEPTH || roll < 0.35) return LEAVES[pickIndex(LEAVES.length)];
  if (roll < 0.6) return Array.from({ length: Math.floor(random() * MAX_WIDTH) }, piece).join("");
  const width = Math.floor(random() * MAX_WIDTH);
  if (roll < 0.8) {
    const items = Array.from({ length: width }, () => generate(random, depth + 1));
    if (width > 1 && random() < 0.2) delete items[1];
    return items;
  }
  return Object.fromEntries(Array.from({ length: width }, (_unused, index) => [`${piece()}${index}`, generate(random, depth + 1)]));
}

test(`boundedJson matches JSON.stringify(value).slice(0, n) on generated values (seed ${SEED})`, () => {
  const random = prng(SEED);
  const values = Array.from({ length: GENERATED_VALUES }, () => generate(random, 0));
  const mismatches = values.flatMap((value) =>
    BUDGETS.filter((budget) => boundedJson(value, budget) !== JSON.stringify(value)?.slice(0, budget)).map((budget) => ({ value, budget })),
  );
  assert.deepEqual(mismatches, [], `seed ${SEED}`);
});

test("boundedJson: the values a SKILL.md agent: line can produce", () => {
  assert.equal(boundedJson(["codex"], 200), '["codex"]');
  assert.equal(boundedJson({ name: "codex" }, 200), '{"name":"codex"}');
  assert.equal(boundedJson("x".repeat(500), 10), `"${"x".repeat(9)}`);
  assert.equal(boundedJson(undefined, 200), undefined);
  assert.equal(
    boundedJson(() => 1, 200),
    undefined,
  );
});

test("boundedJson: a cycle reached within the budget throws, as JSON.stringify does", () => {
  const list: unknown[] = [];
  list.push(list);
  assert.throws(() => boundedJson(list, 200), TypeError);
  const record: Record<string, unknown> = { a: 1 };
  record.self = record;
  assert.throws(() => boundedJson(record, 200), TypeError);
});

test("boundedJson: one object reached twice side by side is not a cycle", () => {
  const shared = ["x"];
  assert.equal(boundedJson([shared, shared], 200), '[["x"],["x"]]');
});

// 2^40 leaves when expanded; JSON.stringify would never finish.
const ALIAS_LEVELS = 40;

test("boundedJson: an alias tree is written only up to the budget", () => {
  const tree = Array.from({ length: ALIAS_LEVELS }).reduce<unknown[]>((child) => [child, child], ["leaf"]);
  const text = boundedJson(tree, 200);
  assert.equal(text?.length, 200);
  assert.ok(text?.startsWith("[[[["));
});

const WIDE = 1000;
const SMALL_BUDGET = 5;

function countingReads<T extends object>(target: T): { proxy: T; reads: () => number } {
  let count = 0;
  const proxy = new Proxy(target, {
    get: (object, key, receiver) => {
      if (typeof key === "string" && /^\d+$/.test(key)) count += 1;
      return Reflect.get(object, key, receiver);
    },
  });
  return { proxy, reads: () => count };
}

test("boundedJson: a wide list or map is read only as far as the budget", () => {
  const list = countingReads(Array.from({ length: WIDE }, () => 1));
  assert.equal(boundedJson(list.proxy, SMALL_BUDGET), "[1,1,");
  assert.ok(list.reads() <= SMALL_BUDGET, `list reads: ${list.reads()}`);
  const map = countingReads(Object.fromEntries(Array.from({ length: WIDE }, (_unused, index) => [String(index), 1])));
  assert.equal(boundedJson(map.proxy, SMALL_BUDGET), '{"0":');
  assert.ok(map.reads() <= SMALL_BUDGET, `map reads: ${map.reads()}`);
});

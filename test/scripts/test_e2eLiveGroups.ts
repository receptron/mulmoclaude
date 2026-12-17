import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// A spec left out when the groups are rebalanced stops running in CI while every job stays green.
const ROOT = path.resolve(import.meta.dirname, "..", "..");
const WORKFLOW = readFileSync(path.join(ROOT, ".github", "workflows", "e2e_live_no_llm.yaml"), "utf8");
const SPEC_SUFFIX = ".spec.ts";

// Specs the no-LLM workflow deliberately does not run; a new spec must join a group or this list.
const NOT_IN_NO_LLM_WORKFLOW = ["calendar-push", "docker", "fresh-boot", "journey-llm", "plugin-dispatch", "settings"];

const SPECS_KEY = "specs: ";

const groupedSpecs = (): string[] =>
  WORKFLOW.split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith(SPECS_KEY))
    .flatMap((line) => line.slice(SPECS_KEY.length).split(" ").filter(Boolean));

const specFiles = (): string[] =>
  readdirSync(path.join(ROOT, "e2e-live", "tests"))
    .filter((name) => name.endsWith(SPEC_SUFFIX))
    .map((name) => name.slice(0, -SPEC_SUFFIX.length));

describe("e2e-live no-LLM spec groups", () => {
  it("finds the groups", () => {
    assert.ok(groupedSpecs().length > 0, "no `specs:` lines in the matrix — the workflow changed shape");
  });

  it("runs each spec in exactly one group", () => {
    const specs = groupedSpecs();
    assert.deepEqual(
      specs.filter((spec, index) => specs.indexOf(spec) !== index),
      [],
    );
  });

  it("runs every spec except the listed ones, and names only specs that exist", () => {
    const expected = specFiles()
      .filter((spec) => !NOT_IN_NO_LLM_WORKFLOW.includes(spec))
      .sort();
    assert.deepEqual([...groupedSpecs()].sort(), expected);
  });

  it("lists only exclusions that exist", () => {
    const files = specFiles();
    assert.deepEqual(
      NOT_IN_NO_LLM_WORKFLOW.filter((spec) => !files.includes(spec)),
      [],
    );
  });
});

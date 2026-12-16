import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// A shard dropped from a matrix leaves every remaining job green while its slice of the suite runs nowhere.
const ROOT = path.resolve(import.meta.dirname, "..", "..");
const readRepoFile = (relativePath: string): string => readFileSync(path.join(ROOT, relativePath), "utf8");
const PR_WORKFLOW = readRepoFile(".github/workflows/pull_request.yaml");
const WINDOWS_PR_WORKFLOW = readRepoFile(".github/workflows/test_windows_pr.yaml");
const SCRIPTS: Record<string, string> = JSON.parse(readRepoFile("package.json")).scripts;

interface ShardCell {
  os: string;
  "node-version": string;
  shard: number;
  shards: number;
}

const isShardCell = (value: unknown): value is ShardCell =>
  typeof value === "object" &&
  value !== null &&
  "os" in value &&
  typeof value.os === "string" &&
  "node-version" in value &&
  typeof value["node-version"] === "string" &&
  "shard" in value &&
  typeof value.shard === "number" &&
  "shards" in value &&
  typeof value.shards === "number";

// The `test` job's include lists are JSON literals inside a fromJSON(...) expression.
const includeLists = (workflow: string): unknown[][] =>
  [...workflow.matchAll(/'(\[\{.*?\}\])'/g)].map((match) => {
    const parsed: unknown = JSON.parse(match[1] ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  });

const oneTo = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

// Every cell must hold shards 1..M exactly once, all agreeing on M.
const partitionProblems = (cells: readonly ShardCell[]): string[] => {
  const groups = new Map<string, ShardCell[]>();
  cells.forEach((cell) => {
    const key = `${cell.os} / ${cell["node-version"]}`;
    groups.set(key, [...(groups.get(key) ?? []), cell]);
  });
  return [...groups.entries()]
    .filter(([, group]) => {
      const totals = new Set(group.map((cell) => cell.shards));
      const shardNumbers = group.map((cell) => cell.shard).sort((left, right) => left - right);
      return totals.size !== 1 || JSON.stringify(shardNumbers) !== JSON.stringify(oneTo(group[0]?.shards ?? 0));
    })
    .map(([key]) => key);
};

const fixedShardMatrix = (workflow: string, jobName: string): { shards: number[]; total: number } => {
  const jobStart = workflow.indexOf(`\n  ${jobName}:\n`);
  assert.ok(jobStart >= 0, `job \`${jobName}\` not found`);
  const match = /shard: \[([\d,\s]+)\]\s+shards: \[(\d+)\]/.exec(workflow.slice(jobStart));
  assert.ok(match, `no shard / shards matrix in \`${jobName}\``);
  return { shards: (match[1] ?? "").split(",").map(Number), total: Number(match[2]) };
};

const SHARDED_ROOT_STEP = /run: yarn run test:coverage:root\s+env:\s+NODE_OPTIONS: --test-shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ matrix\.shards \}\}/;
const shardOneOnly = (script: string): RegExp => new RegExp(`if: matrix\\.shard == 1\\s+run: yarn run ${script}\\n`);

describe("CI test shards", () => {
  it("finds both include lists of the `test` job", () => {
    assert.equal(includeLists(PR_WORKFLOW).length, 2, "the fromJSON include lists changed shape");
  });

  it("splits every unit-test cell into a complete 1..M partition", () => {
    includeLists(PR_WORKFLOW).forEach((list) => {
      assert.ok(list.every(isShardCell), "an include entry lacks os / node-version / shard / shards");
      assert.deepEqual(partitionProblems(list.filter(isShardCell)), []);
    });
  });

  it("gives the Windows PR job and e2e a complete 1..M shard list", () => {
    [fixedShardMatrix(WINDOWS_PR_WORKFLOW, "test_windows"), fixedShardMatrix(PR_WORKFLOW, "e2e")].forEach(({ shards, total }) => {
      assert.deepEqual(shards, oneTo(total));
    });
  });

  it("shards only the root suite, and runs the tails on shard 1", () => {
    [PR_WORKFLOW, WINDOWS_PR_WORKFLOW].forEach((workflow) => {
      assert.match(workflow, SHARDED_ROOT_STEP);
      assert.match(workflow, shardOneOnly("test:workspaces"));
      assert.match(workflow, shardOneOnly("test:csrf-wiring"));
    });
    assert.match(PR_WORKFLOW, /yarn test:e2e --shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ matrix\.shards \}\}/);
  });

  it("keeps `test:coverage` as the root suite followed by the workspace tests", () => {
    assert.equal(SCRIPTS["test:coverage"], "yarn test:coverage:root && yarn test:workspaces");
  });
});

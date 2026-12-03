// Tests for the template content + placeholder substitution.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { applyPlaceholders, PLUGIN_NAME_PLACEHOLDER, TEMPLATE_FILES } from "../src/template.js";

describe("TEMPLATE_FILES — shape", () => {
  it("includes every file the plugin layout needs", () => {
    const paths = TEMPLATE_FILES.map((entry) => entry.path).sort();
    assert.deepEqual(
      paths,
      [
        ".github/workflows/release.yml",
        ".gitignore",
        "README.md",
        "eslint.config.mjs",
        "package.json",
        "src/View.vue",
        "src/definition.ts",
        "src/index.ts",
        "src/lang/en.ts",
        "src/lang/index.ts",
        "src/lang/ja.ts",
        "src/shims-vue.d.ts",
        "src/vue.ts",
        "tsconfig.json",
        "vite.config.ts",
      ].sort(),
    );
  });

  it("every entry has non-empty content", () => {
    for (const entry of TEMPLATE_FILES) {
      assert.ok(entry.content.length > 0, `empty content: ${entry.path}`);
    }
  });

  it("uses POSIX path separators only", () => {
    for (const entry of TEMPLATE_FILES) {
      assert.equal(entry.path.includes("\\"), false, `Windows separator in ${entry.path}`);
    }
  });
});

describe("applyPlaceholders", () => {
  it("substitutes {{PLUGIN_NAME}} verbatim — package.json", () => {
    const pkg = TEMPLATE_FILES.find((entry) => entry.path === "package.json");
    assert.ok(pkg);
    assert.match(pkg.content, /"name": "\{\{PLUGIN_NAME\}\}"/);
    const result = applyPlaceholders(pkg.content, "my-plugin");
    assert.match(result, /"name": "my-plugin"/);
    assert.doesNotMatch(result, /\{\{PLUGIN_NAME\}\}/);
  });

  it("substitutes scoped names too", () => {
    const pkg = TEMPLATE_FILES.find((entry) => entry.path === "package.json");
    assert.ok(pkg);
    const result = applyPlaceholders(pkg.content, "@example/cool-plugin");
    assert.match(result, /"name": "@example\/cool-plugin"/);
  });

  it("substitutes README's {{PLUGIN_NAME}} mentions in every place", () => {
    const readme = TEMPLATE_FILES.find((entry) => entry.path === "README.md");
    assert.ok(readme);
    const occurrences = readme.content.split(PLUGIN_NAME_PLACEHOLDER).length - 1;
    assert.ok(occurrences >= 2, `README should reference plugin name multiple times; got ${occurrences}`);
    const result = applyPlaceholders(readme.content, "my-plugin");
    assert.doesNotMatch(result, /\{\{PLUGIN_NAME\}\}/);
  });

  it("leaves files without placeholders unchanged", () => {
    const tsconfig = TEMPLATE_FILES.find((entry) => entry.path === "tsconfig.json");
    assert.ok(tsconfig);
    const result = applyPlaceholders(tsconfig.content, "my-plugin");
    assert.equal(result, tsconfig.content);
  });
});

describe("template — server / browser entry shape", () => {
  it("server entry references definePlugin", () => {
    const indexTs = TEMPLATE_FILES.find((entry) => entry.path === "src/index.ts");
    assert.ok(indexTs);
    assert.match(indexTs.content, /definePlugin/);
    assert.match(indexTs.content, /TOOL_DEFINITION/);
    assert.match(indexTs.content, /pubsub\.publish/);
    assert.match(indexTs.content, /files\.data/);
  });

  it("browser entry exports the plugin shape the host expects", () => {
    const vueTs = TEMPLATE_FILES.find((entry) => entry.path === "src/vue.ts");
    assert.ok(vueTs);
    assert.match(vueTs.content, /toolDefinition/);
    assert.match(vueTs.content, /viewComponent/);
  });

  it("every answer carries `data`, which is what a host draws — without it no card appears", () => {
    const indexTs = TEMPLATE_FILES.find((entry) => entry.path === "src/index.ts");
    assert.ok(indexTs);
    assert.match(indexTs.content, /data: \{ counter \}/);
    assert.equal(indexTs.content.match(/return answer\(/g)?.length, 3, "increment, reset and get all answer through answer()");
    assert.doesNotMatch(indexTs.content, /return \{ ok: true, counter/);
  });

  it("View reads the counter from the result's `data`, where the host puts the payload", () => {
    const view = TEMPLATE_FILES.find((entry) => entry.path === "src/View.vue");
    assert.ok(view);
    assert.match(view.content, /props\.selectedResult\.data\?\.counter/);
    assert.doesNotMatch(view.content, /props\.selectedResult\.counter/);
    assert.doesNotMatch(view.content, /result\.counter\b/);
  });

  it("View uses the runtime composable", () => {
    const view = TEMPLATE_FILES.find((entry) => entry.path === "src/View.vue");
    assert.ok(view);
    assert.match(view.content, /useRuntime/);
    assert.match(view.content, /pubsub\.subscribe/);
  });

  it("emits a strict tsconfig — `strict` alone leaves both of these off", () => {
    const tsconfig = TEMPLATE_FILES.find((entry) => entry.path === "tsconfig.json");
    assert.ok(tsconfig);
    assert.doesNotThrow(() => JSON.parse(tsconfig.content));
    assert.match(tsconfig.content, /"exactOptionalPropertyTypes": true/);
    assert.match(tsconfig.content, /"noUncheckedIndexedAccess": true/);
  });

  it("typechecks with vue-tsc, because the template ships an SFC", () => {
    // `tsc` parses no `.vue` file at all, so the scaffolded View would reach
    // the user checked by nothing — the shape #2772 fixed in-tree and #2778
    // found still live here.
    assert.ok(TEMPLATE_FILES.some((entry) => entry.path.endsWith(".vue")));
    const pkg = TEMPLATE_FILES.find((entry) => entry.path === "package.json");
    assert.ok(pkg);
    assert.match(pkg.content, /"typecheck": "vue-tsc --noEmit"/);
    assert.match(pkg.content, /"vue-tsc": "\^/);
  });

  it("i18n locale guard is own-property, not a prototype-chain `in` lookup", () => {
    // The seed is copied into every scaffolded plugin. A `value in MESSAGES`
    // check treats a host locale of `constructor` / `toString` as supported,
    // then indexes MESSAGES to an inherited function and blanks every label.
    const lang = TEMPLATE_FILES.find((entry) => entry.path === "src/lang/index.ts");
    assert.ok(lang);
    assert.match(lang.content, /Object\.hasOwn\(MESSAGES, value\)/);
    assert.doesNotMatch(lang.content, /return value in MESSAGES/);
  });
});

describe("template — release workflow", () => {
  const workflow = TEMPLATE_FILES.find((entry) => entry.path === ".github/workflows/release.yml");

  it("runs on a version tag", () => {
    assert.ok(workflow);
    assert.match(workflow.content, /tags: \["v\*"\]/);
  });

  it("refuses a tag that is not v + package.json's version", () => {
    assert.ok(workflow);
    assert.match(workflow.content, /version="v\$\(node -p "require\('\.\/package\.json'\)\.version"\)"/);
    assert.match(workflow.content, /"\$version" != "\$GITHUB_REF_NAME"/);
  });

  it("attaches exactly the one file npm pack makes, to the tag's release", () => {
    assert.ok(workflow);
    assert.match(workflow.content, /tgz="\$\(npm pack --silent\)"/);
    assert.match(workflow.content, /gh release upload "\$GITHUB_REF_NAME" "\$tgz" --clobber/);
    assert.match(workflow.content, /gh release create "\$GITHUB_REF_NAME" "\$tgz"/);
  });

  it("installs from the committed lockfile and stops when there is none", () => {
    assert.ok(workflow);
    assert.match(workflow.content, /if \[ -f package-lock\.json \]; then\n\s+npm ci\n/);
    assert.match(workflow.content, /elif \[ -f yarn\.lock \]; then\n\s+yarn install --frozen-lockfile\n/);
    assert.match(workflow.content, /else\n\s+echo "commit yarn\.lock[^"]*" >&2\n\s+exit 1\n/);
    assert.doesNotMatch(workflow.content, /run: yarn install/, "an unconditional install re-resolves when no lockfile is committed");
  });

  it("refuses a release that already holds a different .tgz, since a host installs from exactly one", () => {
    assert.ok(workflow);
    // The listing is its own assignment: piped into \`|| true\`, a failed listing would read as "no other assets".
    const listing = workflow.content.split("\n").find((line) => line.includes("gh release view") && line.includes("--json assets"));
    assert.equal(listing?.trim(), `tgzs="$(gh release view "$GITHUB_REF_NAME" --json assets --jq '.assets[].name | select(endswith(".tgz"))')"`);
    assert.match(workflow.content, /others="\$\(printf '%s\\n' "\$tgzs" \| grep -vxF "\$tgz" \|\| true\)"/);
    assert.doesNotMatch(workflow.content, /gh release view[^\n]*\|\| true/);
    assert.match(workflow.content, /if \[ -n "\$others" \]; then\n[^\n]*\n\s+exit 1\n\s+fi\n\s+gh release upload/);
  });

  it("reads by default and writes contents only in the job, without persisted credentials", () => {
    assert.ok(workflow);
    assert.match(workflow.content, /^permissions:\n {2}contents: read$/m);
    assert.match(workflow.content, /^ {4}permissions:\n {6}contents: write$/m);
    assert.match(workflow.content, /persist-credentials: false/);
  });

  it("keeps the GitHub expression literal (not a template-string interpolation)", () => {
    assert.ok(workflow);
    assert.match(workflow.content, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  });

  it("publishes nothing to npm — no token lives in the plugin's repository", () => {
    assert.ok(workflow);
    assert.doesNotMatch(workflow.content, /npm publish|NPM_TOKEN|NODE_AUTH_TOKEN/);
  });
});

describe("View.vue — gui-chat-protocol 2.x dispatch", () => {
  const viewContent = (): string => {
    const view = TEMPLATE_FILES.find((entry) => entry.path === "src/View.vue");
    assert.ok(view);
    return view.content;
  };

  it("never uses the 1.x type-argument form", () => {
    assert.doesNotMatch(viewContent(), /dispatch</);
  });

  it("passes a reader to every dispatch call", () => {
    const calls = viewContent().match(/dispatch\([^;]*\);/g) ?? [];
    assert.ok(calls.length > 0, "no dispatch call found");
    const withoutReader = calls.filter((call) => !call.endsWith(", readCounterResult);"));
    assert.deepEqual(withoutReader, []);
  });
});

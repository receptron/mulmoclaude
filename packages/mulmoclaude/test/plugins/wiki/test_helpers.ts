import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { marked } from "marked";
import { rawHtmlPolicyExtension } from "@mulmoclaude/markdown-utils/markdown/rawHtmlPolicy";
import { wikiLinkExtension } from "../../../src/utils/markdown/wikiLinks.js";
import {
  renderWikiLinks,
  renderWikiPageHtml,
  metaString,
  metaStringArray,
  formatUpdated,
  computeTagCounts,
  computeTagChips,
  computeToggledContent,
  shouldLazyLoadGraph,
} from "../../../src/plugins/wiki/helpers.js";

// Pin the timezone so `formatUpdated`'s local-time output is
// deterministic across CI machines (it formats in the runtime's default
// zone, which ICU reads from TZ). No Intl runs before this line, so the
// first `formatUpdated` call in a test body sees UTC.
process.env.TZ = "UTC";

const { document } = new JSDOM("<!doctype html><body></body>").window;

const BASE_DIR = "data/wiki/pages";

/** Build a container holding a rendered page body, like the live DOM. */
function taskRoot(body: string): { root: HTMLElement; inputs: HTMLInputElement[] } {
  const root = document.createElement("div");
  root.innerHTML = renderWikiPageHtml(body, BASE_DIR);
  return { root, inputs: [...root.querySelectorAll<HTMLInputElement>("input.md-task")] };
}

function taskInput(inputs: HTMLInputElement[], index: number): HTMLInputElement {
  const input = inputs[index];
  assert.ok(input, `expected a task checkbox at index ${index}`);
  return input;
}

describe("renderWikiLinks", () => {
  it("replaces a simple wiki link", () => {
    assert.equal(renderWikiLinks("See [[Home]] for details."), 'See <span class="wiki-link" data-page="Home">Home</span> for details.');
  });

  it("replaces multiple wiki links in one string", () => {
    assert.equal(renderWikiLinks("[[a]] and [[b]]"), '<span class="wiki-link" data-page="a">a</span> and <span class="wiki-link" data-page="b">b</span>');
  });

  it("leaves content without wiki links unchanged", () => {
    assert.equal(renderWikiLinks("just prose"), "just prose");
  });

  it("returns empty string for empty input", () => {
    assert.equal(renderWikiLinks(""), "");
  });

  it("leaves an empty bracket pair untouched", () => {
    // The old regex required at least one non-`]` char between
    // `[[` and `]]`. An empty `[[]]` is malformed and stays as-is.
    assert.equal(renderWikiLinks("[[]]"), "[[]]");
  });

  it("leaves a bare `[[` with no closing `]]` as literal text", () => {
    assert.equal(renderWikiLinks("open [[ but no close"), "open [[ but no close");
  });

  it("leaves `[[foo]bar]]` as literal — page name cannot contain `]`", () => {
    // The old `[^\]]+` made `]` illegal in the capture group;
    // the overall regex didn't match so the string was unchanged.
    assert.equal(renderWikiLinks("x [[foo]bar]] y"), "x [[foo]bar]] y");
  });

  it("matches the inner link in triple brackets — page name cannot contain `[`", () => {
    // `[[[foo]]]` → WIKI_LINK_PATTERN excludes `[` from the capture
    // group, so it matches the inner `[[foo]]` (page `foo`) and leaves
    // the outer `[` / `]` as literal text. The old regex's `[foo` page
    // name was the bug this parity fix removes.
    assert.equal(renderWikiLinks("[[[foo]]]"), '[<span class="wiki-link" data-page="foo">foo</span>]');
  });

  it("handles wiki links with spaces in the page name", () => {
    assert.equal(renderWikiLinks("[[My Page]]"), '<span class="wiki-link" data-page="My Page">My Page</span>');
  });

  it("handles adjacent wiki links with no separator", () => {
    assert.equal(renderWikiLinks("[[a]][[b]]"), '<span class="wiki-link" data-page="a">a</span><span class="wiki-link" data-page="b">b</span>');
  });

  it("preserves surrounding markdown syntax", () => {
    assert.equal(renderWikiLinks("- item: [[x]]"), '- item: <span class="wiki-link" data-page="x">x</span>');
  });

  // ── [[target|display]] alias form (#1297) ─────────────────────

  it("splits `[[slug|display]]` into data-page=slug + visible display", () => {
    // Pre-#1297 the whole bracket body went into both attributes, so
    // a click navigated to `/wiki/pages/keith-rabois-...|キース...`
    // (the resolver's fuzzy match still found the file but the URL
    // was ugly and the lint flagged the link as broken).
    assert.equal(
      renderWikiLinks("[[keith-rabois-ai-pm-end|キース・ラボイス]]"),
      '<span class="wiki-link" data-page="keith-rabois-ai-pm-end">キース・ラボイス</span>',
    );
  });

  it("trims whitespace on the target, preserves it on the display", () => {
    assert.equal(renderWikiLinks("[[  foo  |  Bar  ]]"), '<span class="wiki-link" data-page="foo">  Bar  </span>');
  });

  it("preserves additional pipes in the display half (only first pipe splits)", () => {
    // A display string can legitimately contain `|` (sub-title
    // separator etc.). Only the first pipe acts as the
    // target/display delimiter.
    assert.equal(renderWikiLinks("[[a|b|c]]"), '<span class="wiki-link" data-page="a">b|c</span>');
  });

  // ── XSS escaping (Codex review on PR #1312) ───────────────────

  it("HTML-escapes the target (attribute context)", () => {
    // A wiki page author writing `[[foo"onclick=alert(1)//]]` would
    // otherwise break out of the `data-page="…"` attribute and
    // execute the handler when the user clicks anything. Escape
    // before interpolation.
    assert.equal(
      renderWikiLinks(`[[foo"onclick=alert(1)//]]`),
      '<span class="wiki-link" data-page="foo&quot;onclick=alert(1)//">foo&quot;onclick=alert(1)//</span>',
    );
  });

  it("HTML-escapes the display (text context)", () => {
    // Same threat at the inner-text position — `[[foo|<img src=x onerror=alert(1)>]]`
    // would inject the img tag and execute the handler. Escape `<`/`>`
    // (and `&`) so the markup renders as plain text.
    assert.equal(renderWikiLinks("[[foo|<img src=x onerror=alert(1)>]]"), '<span class="wiki-link" data-page="foo">&lt;img src=x onerror=alert(1)&gt;</span>');
  });

  it("HTML-escapes `&` so existing entities aren't doubled (target + display)", () => {
    assert.equal(renderWikiLinks("[[a&b|c&d]]"), '<span class="wiki-link" data-page="a&amp;b">c&amp;d</span>');
  });
});

describe("metaString", () => {
  it("returns a non-empty string unchanged", () => {
    assert.equal(metaString("hello"), "hello");
  });

  it("collapses an empty string to null", () => {
    assert.equal(metaString(""), null);
  });

  it("returns null for non-string types (number, boolean, object, array)", () => {
    assert.equal(metaString(42), null);
    assert.equal(metaString(true), null);
    assert.equal(metaString({ a: 1 }), null);
    assert.equal(metaString(["a"]), null);
  });

  it("returns null for null and undefined", () => {
    assert.equal(metaString(null), null);
    assert.equal(metaString(undefined), null);
  });
});

describe("metaStringArray", () => {
  it("returns a string array unchanged", () => {
    assert.deepEqual(metaStringArray(["a", "b"]), ["a", "b"]);
  });

  it("drops non-string members from a mixed array", () => {
    assert.deepEqual(metaStringArray(["a", 1, null, "b", undefined, {}]), ["a", "b"]);
  });

  it("returns an empty array for an empty array", () => {
    assert.deepEqual(metaStringArray([]), []);
  });

  it("returns an empty array for non-array types (string, null, undefined)", () => {
    assert.deepEqual(metaStringArray("a"), []);
    assert.deepEqual(metaStringArray(null), []);
    assert.deepEqual(metaStringArray(undefined), []);
  });
});

describe("formatUpdated", () => {
  it("formats a UTC ISO timestamp as `YYYY-MM-DD HH:MM` (TZ pinned to UTC)", () => {
    assert.equal(formatUpdated("2026-04-27T14:32:56.789Z"), "2026-04-27 14:32");
  });

  it("renders midnight boundary as 00:00", () => {
    assert.equal(formatUpdated("2026-01-01T00:00:00.000Z"), "2026-01-01 00:00");
  });

  it("parses a date-only value to midnight", () => {
    assert.equal(formatUpdated("2026-04-27"), "2026-04-27 00:00");
  });

  it("falls back to the raw value when the input does not parse as a Date", () => {
    assert.equal(formatUpdated("not a date"), "not a date");
    assert.equal(formatUpdated(""), "");
  });
});

describe("computeTagCounts", () => {
  it("counts each tag across entries", () => {
    const counts = computeTagCounts([{ tags: ["a", "b"] }, { tags: ["a"] }, { tags: ["a", "b", "c"] }]);
    assert.equal(counts.get("a"), 3);
    assert.equal(counts.get("b"), 2);
    assert.equal(counts.get("c"), 1);
  });

  it("treats a missing tags field as no tags", () => {
    const counts = computeTagCounts([{}, { tags: ["a"] }]);
    assert.equal(counts.get("a"), 1);
    assert.equal(counts.size, 1);
  });

  it("returns an empty map for empty entries", () => {
    assert.equal(computeTagCounts([]).size, 0);
  });
});

describe("computeTagChips", () => {
  it("returns all qualifying tags, count desc then name asc, when fewer than target", () => {
    const chips = computeTagChips([{ tags: ["a", "b"] }, { tags: ["a", "b"] }, { tags: ["a"] }], 20);
    assert.deepEqual(chips, [
      ["a", 3],
      ["b", 2],
    ]);
  });

  it("excludes singleton tags (count === 1)", () => {
    const chips = computeTagChips([{ tags: ["a", "solo"] }, { tags: ["a"] }], 20);
    assert.deepEqual(chips, [["a", 2]]);
  });

  it("raises the cutoff to the count at the target position when more than target qualify", () => {
    const entries = [{ tags: ["x", "y", "z", "w"] }, { tags: ["x", "y", "z", "w"] }, { tags: ["x", "y", "z"] }, { tags: ["x", "y"] }, { tags: ["x"] }];
    // counts: x=5, y=4, z=3, w=2. target=2 → cutoff = count at index 1 = 4.
    assert.deepEqual(computeTagChips(entries, 2), [
      ["x", 5],
      ["y", 4],
    ]);
  });

  it("keeps tied tags at the cutoff boundary, so the row can exceed target", () => {
    const entries = [{ tags: ["x", "y", "z", "w"] }, { tags: ["x", "y", "z", "w"] }, { tags: ["x", "y", "z"] }, { tags: ["x"] }];
    // counts: x=4, y=3, z=3, w=2. target=2 → cutoff = count at index 1 = 3;
    // y and z tie at 3 so both survive even though target is 2.
    assert.deepEqual(computeTagChips(entries, 2), [
      ["x", 4],
      ["y", 3],
      ["z", 3],
    ]);
  });

  it("returns an empty array for empty entries", () => {
    assert.deepEqual(computeTagChips([], 20), []);
  });

  it("returns an empty array when every tag is a singleton", () => {
    assert.deepEqual(computeTagChips([{ tags: ["a", "b"] }, { tags: ["c"] }], 20), []);
  });
});

describe("shouldLazyLoadGraph", () => {
  it("loads on an existing page view when the graph is not yet loaded", () => {
    assert.equal(shouldLazyLoadGraph("page", true, false), true);
  });

  it("does not load when the graph is already loaded", () => {
    assert.equal(shouldLazyLoadGraph("page", true, true), false);
  });

  it("does not load when the page does not exist", () => {
    assert.equal(shouldLazyLoadGraph("page", false, false), false);
  });

  it("does not load on non-page actions", () => {
    assert.equal(shouldLazyLoadGraph("index", true, false), false);
    assert.equal(shouldLazyLoadGraph("log", true, false), false);
    assert.equal(shouldLazyLoadGraph("lint_report", true, false), false);
    assert.equal(shouldLazyLoadGraph("graph", true, false), false);
    assert.equal(shouldLazyLoadGraph("page-edit", true, false), false);
  });
});

describe("computeToggledContent", () => {
  it("toggles an unchecked task on", () => {
    const content = "- [ ] first\n- [x] second";
    const { root, inputs } = taskRoot(content);
    const result = computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR);
    assert.deepEqual(result, { status: "toggled", content: "- [x] first\n- [x] second" });
  });

  it("toggles a checked task off", () => {
    const content = "- [ ] first\n- [x] second";
    const { root, inputs } = taskRoot(content);
    const result = computeToggledContent(taskInput(inputs, 1), root, content, BASE_DIR);
    assert.deepEqual(result, { status: "toggled", content: "- [ ] first\n- [ ] second" });
  });

  it("leaves non-task lines and untoggled tasks untouched", () => {
    const content = "intro\n- [ ] a\nmiddle\n- [ ] b\noutro";
    const { root, inputs } = taskRoot(content);
    const result = computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR);
    assert.deepEqual(result, { status: "toggled", content: "intro\n- [x] a\nmiddle\n- [ ] b\noutro" });
  });

  it("preserves the frontmatter prefix when toggling the body", () => {
    const content = "---\ntitle: T\n---\n\n- [ ] task";
    const { root, inputs } = taskRoot("- [ ] task");
    const result = computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR);
    assert.deepEqual(result, { status: "toggled", content: "---\ntitle: T\n---\n\n- [x] task" });
  });

  it("reports a mismatch when the DOM task count differs from the source", () => {
    const content = "- [ ] a\n- [ ] b";
    const { root, inputs } = taskRoot("- [ ] a");
    const result = computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR);
    assert.deepEqual(result, { status: "mismatch" });
  });

  it("skips when the clicked input is not among the rendered tasks", () => {
    const content = "- [ ] a";
    const { root } = taskRoot(content);
    const stray = document.createElement("input");
    const result = computeToggledContent(stray, root, content, BASE_DIR);
    assert.deepEqual(result, { status: "skip" });
  });

  it("does not check a code example that stands in for a task the walker misses", () => {
    const content = "    - [ ] example\n\ntext\n\n- - [ ] real";
    const { root, inputs } = taskRoot(content);
    assert.equal(inputs.length, 1);
    assert.deepEqual(computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR), { status: "mismatch" });
  });

  it("refuses an edit that would turn the visible top of the page into frontmatter", () => {
    const content = "---\ntodos:\n  - [\t] # one\n---\n\nhello";
    const { root, inputs } = taskRoot(content);
    assert.equal(inputs.length, 1);
    assert.deepEqual(computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR), { status: "mismatch" });
  });

  it("refuses a page with a noscript element, whose checkboxes cannot be told apart", () => {
    const content = "<noscript>\n\n- [ ] fallback\n\n<template>\n</noscript>\n\n- [ ] visible\n\n</template>";
    const { root, inputs } = taskRoot(content);
    assert.equal(inputs.length, 1);
    assert.deepEqual(computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR), { status: "mismatch" });
  });

  it("saves a task on a page that only writes about noscript", () => {
    const content = "Use `<noscript>` here.\n\n- [ ] first";
    const { root, inputs } = taskRoot(content);
    assert.deepEqual(computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR), { status: "toggled", content: content.replace("[ ]", "[x]") });
  });

  it("does not break a link definition to put another task in the clicked one's place", () => {
    const content = "- [x]: https://example.org\n\n![<textarea>][x]\n\n- - [x] A\n\n<template>\n</textarea>\n\n- [ ] B";
    const { root, inputs } = taskRoot(content);
    assert.equal(inputs.length, 1);
    assert.deepEqual(computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR), { status: "mismatch" });
  });

  it("judges by the rendering on screen when an image path decides which task shows", () => {
    const content = '<div title="<img src=../a> <textarea>">\n\n- [ ] hidden\n\n<template>\n</textarea>\n\n- [ ] visible';
    const { root, inputs } = taskRoot(content);
    assert.equal(inputs.length, 1);
    const result = computeToggledContent(taskInput(inputs, 0), root, content, BASE_DIR);
    assert.deepEqual(result, { status: "toggled", content: content.replace("- [ ] visible", "- [x] visible") });
  });
});

// The full wiki pipeline, with the policy registered exactly as `setupMarked()`
// does it in the app — the host's real setup imports a stylesheet and cannot be
// loaded in Node, so the registration is mirrored here.
//
// The regression this pins is the one CI caught and fifteen rounds of review
// did not: wiki links used to be a rewrite of the markdown SOURCE, so the
// raw-HTML policy (#3151) read them as author markup and stripped
// `class="wiki-link"`, killing the styling and `WikiPageBody`'s
// `closest(".wiki-link")` click handler. As an extension they never reach that
// renderer, which is what #3164 changed.
describe("renderWikiPageHtml under the raw-HTML policy", () => {
  marked.use(wikiLinkExtension);
  marked.use(rawHtmlPolicyExtension);

  it("keeps the wiki-link class the click handler and styling both need", () => {
    const html = renderWikiPageHtml("See [[Getting Started]] for details.", "data/wiki/pages");
    assert.match(html, /class="wiki-link"/);
    assert.match(html, /data-page="Getting Started"/);
  });

  it("still strips the author's own presentation attributes on the same page", () => {
    const html = renderWikiPageHtml('[[Home]]\n\n<div class="absolute inset-0 bg-white">overlay</div>', "data/wiki/pages");
    assert.match(html, /class="wiki-link"/);
    assert.doesNotMatch(html, /class="absolute inset-0 bg-white"/);
  });

  it("leaves `[[x]]` in a code block alone, markup and all", () => {
    const html = renderWikiPageHtml("`[[Home]]` and\n\n```\n[[Home]]\n```", "data/wiki/pages");
    assert.doesNotMatch(html, /class="wiki-link"/);
    assert.doesNotMatch(html, /data-app-markup/, "no app plumbing may reach the page, least of all inside code");
    assert.match(html, /\[\[Home\]\]/);
  });
});

// An author writing an overlay into a wiki page must get nothing, whatever
// shape they write it in. These ran the whole real pipeline when the app had a
// nonce to defend and they still do now that it does not — the property was
// never about the nonce, it is that author `class`/`style` does not survive.
describe("renderWikiPageHtml — an author's overlay gets nothing", () => {
  const outerAttr = (html: string, attr: string): string | null => {
    const rendered = new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
    return rendered.querySelector("div,span")?.getAttribute(attr) ?? null;
  };
  const attacks: [string, string][] = [
    ["a plain overlay", '<div class="absolute inset-0 bg-white">x</div>'],
    ["a link inside a quoted value", '<div class="absolute inset-0 bg-white" data-x="[[Home]]">x</div>'],
    ["a link bare inside the tag", '<div [[Home]] class="absolute inset-0">x</div>'],
    ["a link right after the tag name", '<div[[Home]] class="absolute inset-0">x</div>'],
    ["style rather than class", '<div style="position:absolute;inset:0" data-x="[[Home]]">x</div>'],
    ["an author span of their own", '<span [[Home]] class="absolute inset-0">x</span>'],
    ["tab as the separator", '<div\t[[Home]] class="absolute inset-0">x</div>'],
    ["slash as the separator", '<div/[[Home]] class="absolute inset-0">x</div>'],
    ["a character the name regex stops at", '<div_ [[Home]] class="absolute inset-0">x</div>'],
    ["a non-ASCII tag name", '<div\u00e9 [[Home]] class="absolute inset-0">x</div>'],
    ["two links in one tag", '<div [[A]][[B]] class="absolute inset-0">x</div>'],
    ["no separator before the class", '<div id="a"class="absolute inset-0">x</div>'],
    ["an abrupt-closing comment first", '<!---><div class="absolute inset-0">x</div>'],
  ];
  attacks.forEach(([name, source]) => {
    it(`gives the author nothing — ${name}`, () => {
      const html = renderWikiPageHtml(source, "data/wiki/pages");
      assert.notEqual(outerAttr(html, "class"), "absolute inset-0 bg-white");
      assert.notEqual(outerAttr(html, "class"), "absolute inset-0");
      assert.equal(outerAttr(html, "style"), null);
    });
  });

  it("still renders an ordinary wiki link on a page that also contains an attack", () => {
    const html = renderWikiPageHtml('<div class="absolute" data-x="x">y</div>\n\nand [[Home]]', "data/wiki/pages");
    assert.match(html, /class="wiki-link"/);
    assert.doesNotMatch(html, /class="absolute"/);
  });
});

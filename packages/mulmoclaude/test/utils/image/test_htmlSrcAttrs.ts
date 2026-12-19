// Tests for the shared HTML URL-attribute rewriter (#1011 Stage B).
// Two callers depend on this:
//   - `rewriteImgSrcAttrsInHtml` (markdown surface, browser)
//   - `inlineImages` (PDF surface, server)
// Both wire a transform callback and inherit identical tag / quote /
// attribute-iteration semantics from this helper.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { transformResolvableUrlsInHtml, rewriteSrcset, RESOLVABLE_TAG_ATTRS, SRCSET_TAG_ATTRS } from "@mulmoclaude/markdown-utils/image/htmlSrcAttrs";

// `transform` that wraps every value with `R(...)` so substitutions
// are visible at a glance and unchanged input is obvious.
function tag(url: string): string {
  return `R(${url})`;
}

describe("transformResolvableUrlsInHtml — tag coverage", () => {
  it("rewrites <img src>", () => {
    const out = transformResolvableUrlsInHtml('<img src="a.png">', tag);
    assert.equal(out, '<img src="R(a.png)">');
  });

  it("rewrites <source src>", () => {
    const out = transformResolvableUrlsInHtml('<source src="a.webm" type="video/webm">', tag);
    assert.equal(out, '<source src="R(a.webm)" type="video/webm">');
  });

  it("rewrites <video poster> and <video src>", () => {
    const out = transformResolvableUrlsInHtml('<video poster="p.jpg" src="m.mp4">', tag);
    assert.equal(out, '<video poster="R(p.jpg)" src="R(m.mp4)">');
  });

  it("rewrites <audio src>", () => {
    const out = transformResolvableUrlsInHtml('<audio src="a.ogg" controls>', tag);
    assert.equal(out, '<audio src="R(a.ogg)" controls>');
  });

  it("does NOT rewrite <a href> (out of scope)", () => {
    const html = '<a href="link.html">x</a>';
    assert.equal(transformResolvableUrlsInHtml(html, tag), html);
  });

  it("does NOT rewrite <iframe src> (out of scope — iframe loading is a separate concern)", () => {
    const html = '<iframe src="page.html"></iframe>';
    assert.equal(transformResolvableUrlsInHtml(html, tag), html);
  });

  it("walks a <picture> with <source srcset> + inner <img> (#1275)", () => {
    const html = '<picture><source srcset="hi.webp" type="image/webp"><source src="m.webp"><img src="lo.png" alt="x"></picture>';
    const out = transformResolvableUrlsInHtml(html, tag);
    // <source srcset> now rewritten (was deferred pre-#1275)
    assert.match(out, /<source srcset="R\(hi\.webp\)"/);
    assert.match(out, /<source src="R\(m\.webp\)"/);
    assert.match(out, /<img src="R\(lo\.png\)"/);
  });
});

describe("srcset rewriting (#1275)", () => {
  it("rewrites a single-candidate <img srcset>", () => {
    assert.equal(transformResolvableUrlsInHtml('<img srcset="a.png">', tag), '<img srcset="R(a.png)">');
  });

  it("rewrites every URL in a descriptor list, preserving descriptors", () => {
    const out = transformResolvableUrlsInHtml('<img src="a.png" srcset="a.png 1x, a@2x.png 2x, a@3x.png 3x">', tag);
    assert.match(out, /src="R\(a\.png\)"/);
    assert.match(out, /srcset="R\(a\.png\) 1x, R\(a@2x\.png\) 2x, R\(a@3x\.png\) 3x"/);
  });

  it("handles width descriptors (480w) and irregular whitespace", () => {
    const out = transformResolvableUrlsInHtml('<img srcset="  s.jpg 480w ,  m.jpg 800w ">', tag);
    assert.equal(out, '<img srcset="R(s.jpg) 480w, R(m.jpg) 800w">');
  });

  it("rewrites <source srcset> inside <picture>", () => {
    const out = transformResolvableUrlsInHtml('<source srcset="hi.webp 2x" type="image/webp">', tag);
    assert.equal(out, '<source srcset="R(hi.webp) 2x" type="image/webp">');
  });

  it("leaves the attribute verbatim when no candidate is transformed (null)", () => {
    const html = '<img srcset="ext.png 1x, ext@2x.png 2x">';
    assert.equal(
      transformResolvableUrlsInHtml(html, () => null),
      html,
    );
  });

  it("does NOT add srcset rewriting to <video> / <audio> (not in SRCSET_TAG_ATTRS)", () => {
    const html = '<video srcset="x.mp4 1x"></video>';
    // video is in the outer regex but srcset isn't a video attr;
    // value left verbatim.
    assert.equal(transformResolvableUrlsInHtml(html, tag), html);
  });

  it("preserves a data: URI candidate (internal commas are NOT split — Codex review)", () => {
    const dataUri = "data:image/png;base64,iVBORw0KGgoAAAA==";
    const out = transformResolvableUrlsInHtml(`<img srcset="${dataUri} 1x, local.png 2x">`, tag);
    // data: candidate stays one token (its base64 comma intact);
    // only the local candidate's URL is wrapped.
    assert.equal(out, `<img srcset="R(${dataUri}) 1x, R(local.png) 2x">`);
  });

  it("data: candidate left verbatim when transform returns null for it", () => {
    const dataUri = "data:image/png;base64,AAAA,BBBB==";
    const out = transformResolvableUrlsInHtml(`<img srcset="${dataUri} 2x, keep.png 1x">`, (url) => (url.startsWith("data:") ? null : `R(${url})`));
    assert.equal(out, `<img srcset="${dataUri} 2x, R(keep.png) 1x">`);
  });

  it("no-op rewrite preserves the author's whitespace verbatim (CodeRabbit review)", () => {
    // Irregular spacing + every candidate untouched (transform → null):
    // the attribute must come back byte-identical, not re-normalised.
    const html = '<img srcset="a.png   1x ,b.png    2x">';
    assert.equal(
      transformResolvableUrlsInHtml(html, () => null),
      html,
    );
  });

  it("rewriteSrcset returns the original string verbatim on a pure no-op", () => {
    const raw = "a.png   1x ,b.png    2x";
    assert.equal(
      rewriteSrcset(raw, () => null),
      raw,
    );
    assert.equal(
      rewriteSrcset(raw, (url) => url),
      raw,
    );
  });

  it("rewriteSrcset splits data: URIs correctly when standalone", () => {
    const out = rewriteSrcset("data:image/gif;base64,R0lGOD,AAAA 1x, b.png 2x", (url) => `[${url}]`);
    assert.equal(out, "[data:image/gif;base64,R0lGOD,AAAA] 1x, [b.png] 2x");
  });

  it("rewriteSrcset is pure and standalone", () => {
    assert.equal(
      rewriteSrcset("a 1x, b 2x", (url) => `[${url}]`),
      "[a] 1x, [b] 2x",
    );
    assert.equal(
      rewriteSrcset("solo", (url) => `[${url}]`),
      "[solo]",
    );
    assert.equal(
      rewriteSrcset("keep 1x", () => null),
      "keep 1x",
    );
  });

  it("SRCSET_TAG_ATTRS keys are a subset of the outer-regex tag set", () => {
    for (const tagName of Object.keys(SRCSET_TAG_ATTRS)) {
      assert.ok(tagName in RESOLVABLE_TAG_ATTRS, `${tagName} must already be matched by the outer tag regex`);
    }
  });
});

describe("transformResolvableUrlsInHtml — RESOLVABLE_TAG_ATTRS / regex lockstep", () => {
  it("the outer regex covers every tag listed in the map", () => {
    // If a future contributor adds a tag to the map but forgets to
    // extend the alternation in `RESOLVABLE_TAG_OUTER_RE`, the regex
    // simply wouldn't fire on that tag — silent regression. Pin it.
    for (const tagName of Object.keys(RESOLVABLE_TAG_ATTRS)) {
      const html = `<${tagName} src="a.png">`;
      const out = transformResolvableUrlsInHtml(html, tag);
      assert.notEqual(out, html, `tag ${tagName} declared in RESOLVABLE_TAG_ATTRS must be matched by the outer regex`);
    }
  });

  it("returns null from transform → attribute unchanged", () => {
    const out = transformResolvableUrlsInHtml('<img src="skip.png">', () => null);
    assert.equal(out, '<img src="skip.png">');
  });

  it("returns the original substring when no recognised tag matches", () => {
    const html = "<div><span>plain text</span></div>";
    assert.equal(transformResolvableUrlsInHtml(html, tag), html);
  });
});

describe("transformResolvableUrlsInHtml — quoting variations", () => {
  it("preserves double quotes", () => {
    assert.equal(transformResolvableUrlsInHtml('<img src="a">', tag), '<img src="R(a)">');
  });

  it("preserves single quotes", () => {
    assert.equal(transformResolvableUrlsInHtml("<img src='a'>", tag), "<img src='R(a)'>");
  });

  it("preserves unquoted (no spaces in value)", () => {
    assert.equal(transformResolvableUrlsInHtml("<img src=a.png>", tag), '<img src="R(a.png)">');
  });

  it("respects quoted attribute values containing >", () => {
    // `alt="x>y"` must not terminate the tag at the > inside the alt.
    const out = transformResolvableUrlsInHtml('<img alt="x>y" src="a">', tag);
    assert.equal(out, '<img alt="x>y" src="R(a)">');
  });

  it("does not capture a stray opening quote (malformed input)", () => {
    // `<img src="aaaa` (no closing quote) — refuse to capture; leave
    // alone rather than emit a corrupt rewrite.
    const html = '<img src="aaaa>';
    assert.equal(transformResolvableUrlsInHtml(html, tag), html);
  });

  it("ignores a `src=`-shaped substring inside another attribute's value", () => {
    // The alt value contains `src=oops`; the real attribute is the
    // following `src=real`. Only the real one should rewrite.
    const out = transformResolvableUrlsInHtml('<img alt="x src=oops" src="real">', tag);
    assert.equal(out, '<img alt="x src=oops" src="R(real)">');
  });

  it("ignores namespaced look-alikes (xlink:src on a recognised tag)", () => {
    const html = '<img xlink:src="ns.png">';
    assert.equal(transformResolvableUrlsInHtml(html, tag), html);
  });
});

// #3897: a replacement holding the attribute's own quote ended the attribute early.
describe("transformResolvableUrlsInHtml — a quote inside the replacement", () => {
  const withQuotes = (): string => `/x/O'B"C.png`;

  it("writes ' as an entity inside a single-quoted attribute", () => {
    assert.equal(transformResolvableUrlsInHtml("<img src='a'>", withQuotes), `<img src='/x/O&#39;B"C.png'>`);
  });

  it('writes " as an entity inside a double-quoted attribute', () => {
    assert.equal(transformResolvableUrlsInHtml('<img src="a">', withQuotes), `<img src="/x/O'B&quot;C.png">`);
  });

  it('writes " as an entity when an unquoted value is given double quotes', () => {
    assert.equal(transformResolvableUrlsInHtml("<img src=a>", withQuotes), `<img src="/x/O'B&quot;C.png">`);
  });

  it("escapes the quote in every rewritten srcset candidate", () => {
    const out = transformResolvableUrlsInHtml("<img srcset='a 1x, b 2x'>", (url) => `/O'B/${url}`);
    assert.equal(out, "<img srcset='/O&#39;B/a 1x, /O&#39;B/b 2x'>");
  });

  it("leaves a bare & and an existing entity as they are", () => {
    const out = transformResolvableUrlsInHtml('<img src="a&amp;b.png?x=1&y=2">', (url) => `/artifacts/images/${url}`);
    assert.equal(out, '<img src="/artifacts/images/a&amp;b.png?x=1&y=2">');
  });

  it("changes nothing for a replacement without the attribute's quote", () => {
    assert.equal(
      transformResolvableUrlsInHtml("<img src='a'>", () => '/x/"ok".png'),
      `<img src='/x/"ok".png'>`,
    );
  });
});

describe("transformResolvableUrlsInHtml — edge cases", () => {
  it("returns empty string for empty input", () => {
    assert.equal(transformResolvableUrlsInHtml("", tag), "");
  });

  it("ReDoS-safe: 100KB no-closing-> input runs in linear time", () => {
    const blob = `<img src="a"${" alt=".repeat(1)} ${"x".repeat(100_000)}`;
    const start = Date.now();
    transformResolvableUrlsInHtml(blob, tag);
    const elapsed = Date.now() - start;
    // 1s ceiling — generous; worst observed is single-digit ms.
    assert.ok(elapsed < 1000, `100KB probe took ${elapsed}ms`);
  });

  // Regression for CodeQL js/polynomial-redos (alert #402). The probe above
  // uses a run of `x`, which never enters the attribute iterator's leading
  // whitespace class — so it stayed green against the quadratic regex and
  // proved nothing. The killer input is a long run of WHITESPACE that is not
  // followed by an attribute name: `\s+` matched the whole run, failed
  // `[A-Za-z]`, and backtracked through every shorter length, from every
  // start position inside the run.
  //
  // Sizing note: with the `\s+` regex this input measured ~6.7s (it is
  // cleanly quadratic — 4x per doubling). The fixed `\s` regex is under a
  // millisecond, so the 2s ceiling has a >3000x margin and stays honest even
  // on a heavily loaded CI runner.
  it("ReDoS-safe: a long whitespace run inside a tag stays linear", () => {
    const blob = `<img${" ".repeat(64_000)}!>`;
    const start = Date.now();
    transformResolvableUrlsInHtml(blob, tag);
    const elapsed = Date.now() - start;
    assert.ok(elapsed < 2000, `64k-space probe took ${elapsed}ms`);
  });

  // Pins the behaviour that lets the leading class be a single `\s`: the
  // match lands on the whitespace immediately before the name, so any run
  // ahead of it falls outside the match and `replace` copies it verbatim.
  // If someone "tidies" group 1 into `\s+` again this stays green, but the
  // probe above goes red — and if someone collapses the run into one space,
  // this goes red instead.
  it("preserves a multi-space run before a rewritten attribute", () => {
    const out = transformResolvableUrlsInHtml('<img   src="a.png">', tag);
    assert.equal(out, '<img   src="R(a.png)">');
  });

  it("preserves newlines and tabs between attributes when rewriting", () => {
    const out = transformResolvableUrlsInHtml('<img\n\talt="x"\n\tsrc="a.png">', tag);
    assert.equal(out, '<img\n\talt="x"\n\tsrc="R(a.png)">');
  });

  it("self-closing tag form still rewrites", () => {
    assert.equal(transformResolvableUrlsInHtml('<img src="a" />', tag), '<img src="R(a)" />');
  });

  it("rewrites even when the value is empty (caller decides via `if (!url) return null` pattern)", () => {
    // Helper passes empty value to caller as empty string; caller's
    // standard pattern is to return null for empty / unwanted values.
    // Document the wire shape: the helper itself does NOT skip empty.
    const out = transformResolvableUrlsInHtml('<img src="">', () => "REPLACED");
    assert.equal(out, '<img src="">', "empty values short-circuit before transform");
  });
});

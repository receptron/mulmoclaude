# fix: escape the attribute's own quote in a rewritten image URL (#3897)

## Problem

`transformResolvableUrlsInHtml` writes a rewritten URL back between the attribute's original quotes without escaping them. `encodeURIComponent` leaves `'` alone, and `artifacts/images/` paths are not encoded at all, so a path holding the attribute's quote ends the attribute early and the image URL is cut short (`src`, `srcset`, unquoted values written with `"`).

## Change

- `htmlSrcAttrs.ts`: `replaceAttrIfResolvable` writes the value through `quoteAttrValue`, which replaces the chosen quote character with its entity (`&#39;` / `&quot;`). Only the quote: an entity still present in the replacement (the static mount passes the author's text through) already decodes as meant, and escaping `&` would double-escape it.
- One place covers single URLs, `srcset` and the static mount, and both callers (the Markdown rewriter and the PDF route, whose `data:` URIs contain no quotes and are unchanged).
- Correct the comment in `rewriteMarkdownImageRefs.ts` that claimed `'` becomes `%27`, and drop the stale "srcset is deferred" limitation it sat beside.

## Tests

- `test_htmlSrcAttrs.ts`: each quote style, unquoted values, srcset, a bare `&` and `&amp;` left alone, the other quote left alone.
- `test_rewriteMarkdownImageRefs.ts`: the two reported shapes end to end.
- The new failure-case tests fail on the old code; the "unchanged" cases pass on both.

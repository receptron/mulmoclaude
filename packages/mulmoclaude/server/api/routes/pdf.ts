import path from "path";
import { Router, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { marked } from "marked";
import { rawHtmlPolicyExtension } from "@mulmoclaude/markdown-utils/markdown/rawHtmlPolicy";
import { renderMarpDeck } from "@mulmoclaude/markdown-plugin";
import { listMarpThemes } from "../../workspace/marp-themes.js";
import puppeteer from "puppeteer";
import { errorMessage } from "../../utils/errors.js";
import { badRequest, serverError } from "../../utils/httpError.js";
import { WORKSPACE_DIRS } from "../../workspace/paths.js";
import type { VerifiedScope } from "@mulmoclaude/core/files";
import { artifactScope, readArtifactFile } from "../../utils/files/artifactMount.js";
import { resolveWorkspacePath } from "../../utils/files/workspace-io.js";
import { parseFrontmatter } from "@mulmoclaude/markdown-utils/markdown/frontmatter";
import { log } from "../../system/logger/index.js";
import { API_ROUTES } from "../../../src/config/apiRoutes.js";
import { transformResolvableUrlsInHtml } from "@mulmoclaude/markdown-utils/image/htmlSrcAttrs";

const router = Router();

// This process never runs the SPA's `setupMarked()`, so the policy has to be
// registered here too: `presentDocument` renders any `.md` on disk, and author
// `style` positions content in the PDF exactly as it would on screen (#3151).
marked.use(rawHtmlPolicyExtension);

const MARKDOWN_CSS = `
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial,
                 "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo,
                 "Noto Sans CJK JP", "Noto Sans JP", sans-serif;
    font-size: 13px;
    line-height: 1.6;
    color: #1f2937;
    max-width: 800px;
    margin: 0 auto;
    padding: 32px 48px;
  }
  h1 { font-size: 1.75rem; font-weight: 700; margin: 0 0 0.75rem; color: #111827; }
  h2 { font-size: 1.25rem; font-weight: 600; margin: 1.5rem 0 0.5rem; color: #1f2937; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.25rem; }
  h3 { font-size: 1rem; font-weight: 600; margin: 1rem 0 0.4rem; color: #374151; }
  p { margin: 0 0 0.75rem; }
  ul, ol { margin: 0 0 0.75rem 1.5rem; }
  li { margin-bottom: 0.2rem; }
  ul { list-style-type: disc; }
  ol { list-style-type: decimal; }
  code { background: #f3f4f6; padding: 0.1rem 0.3rem; border-radius: 0.25rem; font-size: 0.85em; font-family: monospace; }
  pre { background: #f3f4f6; padding: 0.75rem; border-radius: 0.375rem; overflow-x: auto; margin: 0 0 0.75rem; }
  pre code { background: none; padding: 0; }
  blockquote { border-left: 3px solid #d1d5db; padding-left: 1rem; color: #6b7280; margin: 0.75rem 0; }
  hr { border: none; border-top: 1px solid #e5e7eb; margin: 1.25rem 0; }
  table { border-collapse: collapse; width: 100%; margin: 0 0 0.75rem; font-size: 0.875rem; }
  th, td { border: 1px solid #e5e7eb; padding: 0.5rem 0.75rem; text-align: left; }
  th { background: #f9fafb; font-weight: 600; }
  strong { font-weight: 600; }
  a { color: #2563eb; }
  img { max-width: 100%; height: auto; }
`;

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

export interface InlineImagesOptions {
  /** Workspace root absolute path. Defaults to the configured workspace. */
  workspaceRoot?: string;
  /** Workspace-relative directory the markdown source lives in,
   *  used to resolve `../foo.png`-style references. e.g.
   *  `"data/wiki/pages"` for Wiki page PDFs. Defaults to
   *  `WORKSPACE_DIRS.markdowns` for legacy callers. Inputs are
   *  rejected if they're absolute or contain `..` segments — the
   *  workspace boundary is enforced anyway by the verified read,
   *  but rejecting up-front gives a clearer log line than a
   *  silently-broken image. */
  sourceDir?: string | undefined;
}

// Tag scanning + attribute iteration live in the shared helper
// (`src/utils/image/htmlSrcAttrs.ts`) so the Markdown surface
// (`rewriteImgSrcAttrsInHtml`) and this PDF surface stay in lockstep.
// Adding a tag / attribute (Stage B's `<source>` / `<video poster>`
// / `<audio src>`) updates both surfaces with one diff (#1011 Stage B).

function isSafeSourceDir(dir: string): boolean {
  if (!dir) return true;
  if (path.isAbsolute(dir)) return false;
  return !dir.split(/[/\\]/).some((segment) => segment === "..");
}

// Resolve a workspace-rooted-or-relative `src` value to a path relative
// to the workspace root, lexically inside it. Returns null (and logs) on
// an escape attempt; whether the file exists and stays inside after links
// is decided by the verified read in `loadImageAsDataUri`.
function imageWorkspaceRelPath(src: string, workspaceRoot: string, baseDir: string | null): string | null {
  // Strip query / fragment before any filesystem-level resolution —
  // a `<img src="foo.png?v=123">` cache-bust must still find the
  // file at `foo.png` on disk (codex review iter-2 #1028).
  const pathPart = urlPathname(src);
  // LLM-generated HTML often emits leading-slash workspace-rooted
  // paths like "/artifacts/images/2026/04/foo.png" (web convention).
  // Treat those as workspace-relative; otherwise path.resolve below
  // sees the slash as host-absolute and the check rejects it.
  const workspaceRooted = pathPart.startsWith("/");
  const resolveBase = workspaceRooted ? workspaceRoot : baseDir;
  if (resolveBase === null) return null;
  const relSrc = workspaceRooted ? pathPart.slice(1) : pathPart;
  const relToWorkspace = path.relative(workspaceRoot, path.resolve(resolveBase, relSrc));
  if (relToWorkspace.startsWith("..") || path.isAbsolute(relToWorkspace)) {
    log.warn("pdf", "image path escapes workspace", { src });
    return null;
  }
  return relToWorkspace;
}

// Read through the verified handle (#3573), so a path swapped mid-call cannot reach outside the workspace.
async function loadImageAsDataUri(scope: VerifiedScope, relPath: string): Promise<string | null> {
  const buf = await readArtifactFile(scope, relPath);
  if (!buf) {
    log.warn("pdf", "could not read image", { relPath });
    return null;
  }
  const ext = path.extname(relPath).toLowerCase();
  const mime = MIME_BY_EXT[ext] ?? "application/octet-stream";
  return `data:${mime};base64,${buf.toString("base64")}`;
}

// Video / audio extensions Stage B (#1011) added to the rewriter.
// In PDF rendering puppeteer can't play them, so inlining a large
// `.mp4` as base64 just blows up the HTML and times out the page
// load (`Navigation timeout of 30000 ms exceeded`). The `<video
// poster>` attribute IS an image and stays inlined — that's the
// only thing the user actually sees in a PDF anyway. The `<video
// src>` / `<source src>` (in a `<video>`) / `<audio src>` URL is
// left as the original relative path; puppeteer's fetch will fail
// quickly and the page's `load` event still fires.
//
// Anchored at end-of-pathname (callers strip query / fragment first
// via `urlPathname` below) so a query-string-only mention of the
// extension doesn't false-positive — e.g. `foo.png?clip.mp4` must
// inline the PNG, not be treated as an mp4 (codex review iter-1).
const PDF_SKIP_MEDIA_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|mp3|ogg|oga|wav|m4a|aac)$/i;

function urlPathname(url: string): string {
  const queryStart = url.indexOf("?");
  const fragStart = url.indexOf("#");
  const limit = [queryStart, fragStart].filter((idx) => idx >= 0).reduce((min, idx) => Math.min(min, idx), url.length);
  return url.slice(0, limit);
}

/** Whether a URL points at a video / audio file that should NOT be
 *  base64-inlined into a PDF. Exported for direct unit testing —
 *  filesystem-level resolver checks (`imageWorkspaceRelPath`) can mask
 *  the regex's behaviour because a missing file also returns null,
 *  so the in-line callback's output looks identical for "skip" vs
 *  "resolve-failed". */
export function shouldSkipMediaForPdf(url: string): boolean {
  return PDF_SKIP_MEDIA_EXT_RE.test(urlPathname(url));
}

/**
 * Inline local images as base64 data URIs so Puppeteer can render
 * them. Resolves URL-bearing attributes (currently `<img src>`,
 * `<source src>`, `<video poster|src>`, `<audio src>`) against
 * `sourceDir` (workspace-relative); for example, a Wiki page
 * (`data/wiki/pages/X.md`) referencing
 * `../../../artifacts/images/foo.png` resolves to
 * `artifacts/images/foo.png`.
 *
 * A refused `sourceDir` (absolute, or with a `..` segment) names no folder
 * this can read, so relative values are left alone rather than resolved
 * against some other folder; `/`-rooted values still resolve.
 *
 * Handles double-quoted, single-quoted, and unquoted values. Skips
 * `data:` URIs and `http(s)` URLs. Refuses values that escape the
 * workspace root, regardless of `sourceDir`, and reads every image
 * through the verified handle.
 *
 * Tag + attribute coverage is shared with the browser markdown
 * surface (`rewriteImgSrcAttrsInHtml`) via `RESOLVABLE_TAG_ATTRS` in
 * `src/utils/image/htmlSrcAttrs.ts`.
 */
export async function inlineImages(html: string, options: InlineImagesOptions = {}): Promise<string> {
  const workspaceRoot = options.workspaceRoot ?? resolveWorkspacePath("");
  const sourceDir = inlineSourceDir(options.sourceDir);
  const baseDir = sourceDir === null ? null : path.join(workspaceRoot, sourceDir);
  const urls = collectInlinableUrls(html);
  const scope = urls.size === 0 ? null : await artifactScope(workspaceRoot, "").catch(() => null);
  const dataUris = new Map<string, string>();
  if (scope !== null) {
    await Promise.all(
      [...urls].map(async (url) => {
        const relPath = imageWorkspaceRelPath(url, workspaceRoot, baseDir);
        const dataUri = relPath === null ? null : await loadImageAsDataUri(scope, relPath);
        if (dataUri !== null) dataUris.set(url, dataUri);
      }),
    );
  }
  return transformResolvableUrlsInHtml(html, (url) => dataUris.get(url) ?? null);
}

// The URL transform is synchronous and a verified read is not, so the URLs are gathered first.
function collectInlinableUrls(html: string): Set<string> {
  const urls = new Set<string>();
  transformResolvableUrlsInHtml(html, (url) => {
    if (isInlinableUrl(url)) urls.add(url);
    return null;
  });
  return urls;
}

function isInlinableUrl(url: string): boolean {
  // Narrow to exact `http://` / `https://` prefixes so a relative
  // path like `http-assets/logo.png` isn't misclassified as
  // external (CR follow-up on #1023).
  if (url.startsWith("data:") || url.startsWith("http://") || url.startsWith("https://")) return false;
  // Skip media (mp4 / mp3 / webm / ...) — see PDF_SKIP_MEDIA_EXT_RE.
  // `<video poster="x.png">` still inlines because the poster value's
  // pathname ends in an image extension (codex iter-1).
  return !shouldSkipMediaForPdf(url);
}

function inlineSourceDir(sourceDirOption: unknown): string | null {
  // Defensive type guard: a malformed request body could send
  // `baseDir: null` / `baseDir: 42` / etc. Coerce anything non-
  // string to undefined so the legacy default kicks in instead of
  // `path.join` throwing on a non-string.
  const requestedDir = typeof sourceDirOption === "string" ? sourceDirOption : undefined;
  // Distinguish "explicitly empty" (= workspace root, e.g. a top-
  // level `README.md`) from "absent" (= legacy `markdowns/` default
  // for chat callers). Without this, the `||` collapse would route
  // every workspace-root file through the legacy default.
  if (requestedDir === undefined) return WORKSPACE_DIRS.markdowns;
  if (isSafeSourceDir(requestedDir)) return requestedDir;
  log.warn("pdf", "rejecting unsafe sourceDir, leaving relative image paths unresolved", { sourceDir: requestedDir });
  return null;
}

// This document is `marked.parse` output with NO sanitiser — unlike every
// view surface, which runs `sanitizeMarkdownHtml`. So a `<script>` in a
// rendered `.md` reaches `page.setContent()` and Chromium executes it,
// letting author markdown rewrite the PDF it is being exported into
// (codex round 9). The renderer needs no script of its own here, so the
// policy is: none may run.
//
// `frame-src`/`child-src` are not belt-and-braces: measured in Chromium,
// without them a `<iframe src="data:text/html,…">` LOADS and paints
// attacker content into the exported PDF. With them it is blocked. (A
// `srcdoc` frame was already covered — it inherits this policy.)
//
// Marp's document is built separately and deliberately does NOT carry
// this, because it ships its own custom-elements polyfill and would
// break. What makes that safe is narrower than it first looks, so state
// it exactly: Marp escapes `<script>`, and every tag outside
// `MARP_HTML_ALLOWLIST`. It does NOT escape raw HTML in general — the
// allowlist deliberately passes `div`/`span`/`img`/`sub`/`sup`/`small`
// with `id`/`class`/`style`, because authoring slides needs layout.
// `test_pdfCsp.ts` pins the script claim and the allowlist's shape; an
// entry gaining `iframe`, a form control, or an event-handler attribute
// turns it red.
const NO_SCRIPT_CSP = "script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; child-src 'none'";

// Author `<style>` is the same spoof by another door, and the attribute
// policy cannot stop it: a stylesheet is raw-text content, which the
// scanner copies verbatim by design. Measured in Chromium —
// `<style>pre::before{content:"npm install";position:absolute;inset:0;
// background:white}</style>` renders that text over the code block in the
// exported document.
//
// So `style-src` names a per-render nonce and the route's own stylesheet
// carries it. A FRESH nonce each time, for the reason the copy button
// learned the hard way: a constant in the source is one an attacker reads
// off GitHub. Measured: author `::before` goes from `"npm install"` to
// `none` while the route's own CSS still applies.
function wrapHtml(body: string, css: string): string {
  const nonce = randomUUID();
  const policy = `${NO_SCRIPT_CSP}; style-src 'nonce-${nonce}'`;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<style nonce="${nonce}">${css}</style>
</head>
<body>${body}</body>
</html>`;
}

async function renderPdf(fullHtml: string, format: "Letter" | "A4" = "Letter"): Promise<Buffer> {
  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(fullHtml, { waitUntil: "load" });
    const pdfBuffer = await page.pdf({
      format,
      margin: { top: "16mm", bottom: "16mm", left: "16mm", right: "16mm" },
      printBackground: true,
    });
    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}

async function renderMarpHtml(markdown: string, baseDir?: string): Promise<{ fullHtml: string; slideWidth: number; slideHeight: number }> {
  // Shared render core (@mulmoclaude/markdown-plugin) — the MarpView
  // preview and every host's PDF export use the same Marp config + theme
  // registration + custom-size bridging, so they can't drift. Twemoji
  // stays disabled (emoji unicode/shortcode false) so the PDF is self-
  // contained (no network fetch for emoji during print). `inlineSVG:
  // true` keeps this route's SVG `viewBox` page sizing.
  const { html, css, slideWidth, slideHeight } = await renderMarpDeck(markdown, {
    themes: listMarpThemes(),
    inlineSVG: true,
  });
  const inlinedHtml = await inlineImages(html, { sourceDir: baseDir });
  const fullHtml = `<!doctype html>
<html><head><meta charset="utf-8"><style>
html,body { margin:0; padding:0; background:white; }
${css}
/* Match MarpView's preview rule. Cap inline images at 60cqh (60% of
   the section's container-query height) so an image-plus-text slide
   doesn't push the text past the section's overflow:hidden boundary.
   Marp background-image render paths are unaffected (different DOM).
   Authors who want different sizing should use Marp directives
   (![w:N h:N], ![fit], ![bg]). */
div.marpit > svg > foreignObject > section img:not([data-marp-twemoji]) {
  max-width: 100%;
  max-height: 60cqh;
  object-fit: contain;
}
/* CJK font fallback for headless-Chromium PDF render (#1821). The Marp
   default theme's font-family is Latin-only, so puppeteer renders
   Japanese / Chinese / Korean glyphs as tofu on hosts without a CJK
   font. Append a CJK stack on the section root — macOS / Windows hit
   Hiragino / Yu Gothic / Meiryo, Linux hits Noto Sans CJK (must be
   installed on the host). Scoped to the section selector only (no
   descendant combinator) so the cascade still lets the theme's
   per-element fonts win — code and pre keep their monospace stack
   and are not silently replaced with this sans-serif chain. Code
   blocks containing CJK still fall through to the OS's monospace
   CJK substitution (e.g. macOS Osaka / Linux Noto Sans Mono CJK). */
div.marpit > svg > foreignObject > section {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial,
               "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo,
               "Noto Sans CJK JP", "Noto Sans JP", sans-serif;
}
</style></head><body>${inlinedHtml}</body></html>`;
  return { fullHtml, slideWidth, slideHeight };
}

async function renderMarpPdf(markdown: string, baseDir?: string): Promise<Buffer> {
  const { fullHtml, slideWidth, slideHeight } = await renderMarpHtml(markdown, baseDir);
  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: slideWidth, height: slideHeight });
    await page.setContent(fullHtml, { waitUntil: "load" });
    const pdfBuffer = await page.pdf({
      width: `${slideWidth}px`,
      height: `${slideHeight}px`,
      margin: { top: "0", bottom: "0", left: "0", right: "0" },
      printBackground: true,
    });
    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}

export interface RenderMarkdownPdfOptions {
  markdown: string;
  /** Render via Marp (one page per slide) instead of the `marked`
   *  pipeline. `format` / `stripFrontmatter` are ignored in Marp mode. */
  marp?: boolean | undefined;
  /** Workspace-relative source dir for resolving relative `<img>` refs. */
  baseDir?: string | undefined;
  format?: "Letter" | "A4" | undefined;
  stripFrontmatter?: boolean | undefined;
}

export interface RenderMarkdownHtmlOptions {
  markdown: string;
  /** Render via Marp (slide deck) instead of the `marked` pipeline. */
  marp?: boolean | undefined;
  /** Workspace-relative source dir for resolving relative `<img>` refs. */
  baseDir?: string | undefined;
  stripFrontmatter?: boolean | undefined;
}

/** Markdown (or a Marp deck) → a self-contained HTML string: CSS inlined
 *  and local images embedded as data URIs. Shared by the PDF render
 *  (`renderMarkdownPdf`) and the zip share (`packMarkdownZip`) so the two
 *  can never drift. */
export async function renderMarkdownHtml(options: RenderMarkdownHtmlOptions): Promise<string> {
  const { markdown, marp = false, baseDir, stripFrontmatter = false } = options;
  if (marp) return (await renderMarpHtml(markdown, baseDir)).fullHtml;
  const source = stripFrontmatter ? parseFrontmatter(markdown).body : markdown;
  return wrapHtml(await inlineImages(await marked.parse(source), { sourceDir: baseDir }), MARKDOWN_CSS);
}

/** Render markdown (or a Marp deck) to a PDF buffer. The single code
 *  path behind both `POST /api/pdf/markdown` and the markdown plugin's
 *  `exportPdf` host capability (`server/plugins/markdown-builtin.ts`),
 *  so the HTTP route and the plugin dispatch can never drift. */
export async function renderMarkdownPdf(options: RenderMarkdownPdfOptions): Promise<Buffer> {
  const { markdown, marp = false, baseDir, format = "Letter" } = options;
  if (marp) return renderMarpPdf(markdown, baseDir);
  return renderPdf(await renderMarkdownHtml(options), format);
}

function sendPdf(res: Response, buffer: Buffer, filename: string): void {
  const safeFilename = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(safeFilename)}`);
  res.send(buffer);
}

interface PdfMarkdownBody {
  markdown: string;
  filename?: string;
  format?: "Letter" | "A4";
  /** Workspace-relative source directory of the markdown (e.g.
   *  `"data/wiki/pages"` for Wiki pages). Used to resolve relative
   *  `<img>` references against the right base. Omit for the legacy
   *  `markdowns/` default. Validated server-side; absolute paths
   *  and `..` segments are rejected. */
  baseDir?: string;
  /** When true, strip a leading YAML frontmatter envelope before
   *  rendering so `title:` / `tags:` etc don't appear as plain text
   *  on page 1 of the PDF. Wiki pages use this. Markdown / Text
   *  Response callers omit (default false) so a chat-generated
   *  document that *literally* starts with `---\n…\n---\n` is
   *  preserved verbatim. */
  stripFrontmatter?: boolean;
  /** When true, render via Marp (`@marp-team/marp-core`) instead of
   *  the default `marked` pipeline — one PDF page per `---`-separated
   *  slide, 16:9, Marp's theme CSS. `baseDir` is still honoured for
   *  resolving workspace-relative `<img src>` references; `format`
   *  and `stripFrontmatter` are ignored (Marp owns paging + already
   *  consumes its own frontmatter directives). */
  marp?: boolean | undefined;
}

router.post(API_ROUTES.pdf.markdown, async (req: Request<object, unknown, PdfMarkdownBody>, res: Response) => {
  const { body } = req;
  // Express only sets `req.body` after `express.json()` parses a JSON
  // payload. A client that sends raw JSON `null`, an array, or omits
  // the body entirely would land here with body = null / [] / undefined,
  // and the per-field guards below would throw on the first property
  // dereference. Bail out cleanly with a 400 instead.
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    badRequest(res, "request body must be a JSON object");
    return;
  }
  // Defensive type guards: a malformed JSON body could send
  // `baseDir: null` / `stripFrontmatter: "yes"` / etc. Coerce
  // anything off-shape to its safe default rather than letting a
  // downstream `path.join` / boolean check throw.
  const markdown = typeof body.markdown === "string" ? body.markdown : "";
  const filename = typeof body.filename === "string" ? body.filename : "document.pdf";
  const format: "Letter" | "A4" = body.format === "A4" ? "A4" : "Letter";
  const baseDir = typeof body.baseDir === "string" ? body.baseDir : undefined;
  const stripFrontmatter = body.stripFrontmatter === true;
  const marpMode = body.marp === true;

  if (!markdown) {
    badRequest(res, "markdown is required");
    return;
  }

  try {
    log.info("pdf", marpMode ? "marp" : "markdown", { filename, length: markdown.length, baseDir, stripFrontmatter });
    const buffer = await renderMarkdownPdf({ markdown, marp: marpMode, baseDir, format, stripFrontmatter });
    sendPdf(res, buffer, filename);
  } catch (err) {
    log.error("pdf", "generation failed", { error: String(err) });
    serverError(res, `PDF generation failed: ${errorMessage(err)}`);
  }
});

export default router;

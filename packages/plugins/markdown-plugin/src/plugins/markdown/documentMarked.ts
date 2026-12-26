// The `marked` instance presented documents render through. The package is
// external to this bundle, so its global instance belongs to the host: extending
// that one changes every other Markdown view of the host.
import { Marked, type MarkedExtension, type Token } from "marked";
import { codeCopyExtension } from "@mulmoclaude/markdown-utils/markdown/codeCopyExtension";
import { mathExtension } from "@mulmoclaude/markdown-utils/markdown/mathExtension";
import { mermaidExtension } from "@mulmoclaude/markdown-utils/markdown/mermaidExtension";
import { rawHtmlPolicyExtension } from "@mulmoclaude/markdown-utils/markdown/rawHtmlPolicy";

function createDocumentMarked(hostExtensions: readonly MarkedExtension[]): Marked {
  // The latest registered renderer is asked first, so a host `renderer` cannot replace the plugin's.
  const instance = new Marked(...hostExtensions);
  // Author raw HTML may carry neither `class` nor `style` — see #3151.
  instance.use(rawHtmlPolicyExtension);
  // Before mermaid: its fence must reach the placeholder without a copy button.
  instance.use(codeCopyExtension);
  instance.use(mermaidExtension);
  instance.use(mathExtension);
  return instance;
}

let documentMarked = createDocumentMarked([]);

/** Have presented documents render with the host's own `marked` extensions too
 *  (syntax colours, link rules). Replaces what an earlier call set. */
export function setDocumentMarkdownExtensions(extensions: readonly MarkedExtension[]): void {
  documentMarked = createDocumentMarked(extensions);
}

/** The tokens `parseDocumentMarkdown` renders, for a pass that edits the source first. */
export function lexDocumentMarkdown(markdown: string): Token[] {
  return documentMarked.lexer(markdown);
}

/** Unsanitised HTML: the caller passes it through `sanitizeMarkdownHtml`. */
export function parseDocumentMarkdown(markdown: string): string {
  const html = documentMarked.parse(markdown, { async: false });
  if (typeof html !== "string") throw new Error("a presented document was given an asynchronous marked extension");
  return html;
}

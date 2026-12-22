import { documentDirOf } from "@mulmoclaude/markdown-utils/files/documentDir";
import type { ExportPdfOptions } from "./contract";
import { documentPathOf, type MarkdownToolData } from "./definition";

/** The folder a file-backed document's relative images resolve against; undefined for inline content. */
export function documentBaseDirOf(data: MarkdownToolData | undefined): string | undefined {
  const filePath = documentPathOf(data);
  return filePath === null ? undefined : documentDirOf(filePath);
}

/** The PDF export request for the document, resolving its images where the preview does. */
export function documentPdfOptions(data: MarkdownToolData | undefined, markdown: string, filename: string): ExportPdfOptions {
  return { markdown, filename, baseDir: documentBaseDirOf(data) };
}

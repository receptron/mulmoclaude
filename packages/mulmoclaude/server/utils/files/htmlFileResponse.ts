// Answers a `/htmlfile` request from the file that was opened for it.

import type { Request, Response } from "express";
import { readAndInjectHtmlHandle } from "../html/htmlArtifactSplicer.js";
import type { OpenedHtmlFile } from "./htmlFileTarget.js";
import { sendFileHandle } from "./sendFileHandle.js";

export const HTML_DOCUMENT_EXT_RE = /\.html?$/i;

/** Sends `page` and closes it. The file's own name decides whether it is a document: a page reached
 *  under an image's name must not go out as HTML without the CSP. */
export async function sendHtmlFile(req: Request, res: Response, page: OpenedHtmlFile, contentSecurityPolicy: () => string): Promise<void> {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!HTML_DOCUMENT_EXT_RE.test(page.target)) {
    await sendFileHandle(req, res, page.handle, page.target);
    return;
  }
  const spliced = await readAndInjectHtmlHandle(page.handle);
  if (spliced === null) {
    res.status(404).end();
    return;
  }
  res.setHeader("Content-Security-Policy", contentSecurityPolicy());
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(spliced);
}

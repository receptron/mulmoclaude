// The `/htmlfile` mount, bound to this host's workspace and its rule about private files.

import type { Request, RequestHandler } from "express";
import { resolveHtmlFileRequestPath } from "@mulmoclaude/core/files";
import { workspacePath } from "../../workspace/workspace.js";
import { refusesTarget } from "./by-path.js";
import { sendHtmlFile } from "./htmlFileResponse.js";
import { openHtmlFile } from "./htmlFileTarget.js";
import { makeCachedRealpath } from "./safe.js";

const getWorkspaceDirReal = makeCachedRealpath(workspacePath);

export function htmlFileMount(extension: RegExp, contentSecurityPolicy: (req: Request) => string): RequestHandler {
  const rules = { workspaceRoot: workspacePath, extension, refusesTarget };
  return async (req, res) => {
    const workspaceReal = extension.test(req.path) ? await getWorkspaceDirReal() : null;
    const absPath = workspaceReal === null ? null : resolveHtmlFileRequestPath(workspaceReal, req.path);
    const page = absPath === null ? null : await openHtmlFile(absPath, rules);
    if (page === null) {
      res.status(404).end();
      return;
    }
    await sendHtmlFile(req, res, page, () => contentSecurityPolicy(req));
  };
}

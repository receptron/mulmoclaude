// GET /api/preflight (#1037 A-6): what is not set up yet, for the top bar's status indicator.
import { Router, type Request, type Response } from "express";
import { access, constants } from "node:fs/promises";
import { API_ROUTES } from "../../../src/config/apiRoutes.js";
import type { PreflightCheck } from "../../../src/config/preflight.js";
import { buildPreflight } from "../../system/preflight.js";
import { log } from "../../system/logger/index.js";
import { errorMessage } from "../../utils/errors.js";

export interface PreflightRouteDeps {
  workspacePath: string;
  /** The user's MCP servers left out for a missing required setting; throws when mcp.json cannot be read. */
  skippedMcpServers: () => string[];
  geminiAvailable: () => boolean;
}

async function isWritable(dir: string): Promise<boolean> {
  try {
    await access(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function skippedOrNull(deps: PreflightRouteDeps): string[] | null {
  try {
    return deps.skippedMcpServers();
  } catch (err) {
    log.warn("preflight", "mcp.json could not be read", { error: errorMessage(err) });
    return null;
  }
}

export function createPreflightRouter(deps: PreflightRouteDeps): Router {
  const router = Router();
  router.get(API_ROUTES.preflight, async (_req: Request, res: Response<{ checks: PreflightCheck[] }>) => {
    const checks = buildPreflight({
      workspaceWritable: await isWritable(deps.workspacePath),
      mcpSkipped: skippedOrNull(deps),
      geminiAvailable: deps.geminiAvailable(),
    });
    res.json({ checks });
  });
  return router;
}

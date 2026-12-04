// POST /api/welcome/demo (#1037 A-5): add the welcome's demo files to the workspace. Files already there
// are left as they are.
import { Router, type Request, type Response } from "express";
import { API_ROUTES } from "../../../src/config/apiRoutes.js";
import { demoFiles } from "../../workspace/demo/demoFiles.js";
import { seedDemoFiles, type DemoSeedResult } from "../../utils/files/demo-io.js";
import { log } from "../../system/logger/index.js";
import { errorMessage } from "../../utils/errors.js";
import { serverError } from "../../utils/httpError.js";

export function createWelcomeRouter(deps: { workspacePath: string }): Router {
  const router = Router();
  router.post(API_ROUTES.welcome.demo, async (_req: Request, res: Response<DemoSeedResult | { error: string }>) => {
    try {
      const result = await seedDemoFiles(deps.workspacePath, demoFiles(new Date().toISOString().slice(0, "YYYY-MM-DD".length)));
      log.info("welcome", "demo data added", { created: result.created.length, skipped: result.skipped.length });
      res.json(result);
    } catch (err) {
      log.error("welcome", "demo data could not be added", { error: errorMessage(err) });
      serverError(res, `demo data could not be added: ${errorMessage(err)}`);
    }
  });
  return router;
}

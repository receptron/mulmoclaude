// Settings → Installed plugins (#3703): list the workspace ledger, install a plugin in two steps,
// remove one. Installing is @mulmoclaude/core's, as in `mulmoclaude plugin add` and MulmoTerminal,
// so every host writes the shared ledger the same way. Same paths and shapes as MulmoTerminal.
//
// Two steps because the page must show what it is about to install before it does: `plan` downloads
// and checks the package and declines at core's confirm, so nothing is written; `install` downloads it
// again and accepts only when the plan core computes now, under the lock, equals the one the page
// showed in every field (`samePlanView`). New bytes, another tab's change, or another source label in
// between are refused with 409, not installed.
//
// Nothing here loads plugins: the running server reads the ledger again after the change
// (installedPluginWatcher.ts) and offers it from the next message.
import { Router, type Request, type Response } from "express";
import {
  installRuntimePlugin,
  parseLedger,
  readLedgerForWrite,
  uninstallRuntimePlugin,
  type InstallPlan,
  type RuntimePluginInstallPaths,
} from "@mulmoclaude/core/runtime-plugins";
import { API_ROUTES } from "../../../src/config/apiRoutes.js";
import { samePlanView } from "../../../src/config/installedPlugins.js";
import { installedPluginRows, planView, type LoadedPluginRef } from "../../plugins/installedPluginRows.js";
import {
  createLedgerLock,
  installRequest,
  planRequest,
  uninstallRequest,
  type InstallRequest,
  type LedgerLock,
  type Parsed,
} from "../../plugins/installedPluginRequests.js";
import { privateRepositoryHint } from "../../utils/github-token.mjs";

export interface InstalledPluginRouteDeps {
  paths: RuntimePluginInstallPaths;
  /** The runtime plugins this server offers, read on each request. */
  loaded: () => LoadedPluginRef[];
  fetch: typeof fetch;
  /** Sent to GitHub's API by core: reaches a private repository's release. Read from the environment at start. */
  githubToken: string | undefined;
}

const BUSY = "Another plugin is being installed or removed; try again when it finishes.";
const CHANGED = "What would be installed changed since it was checked; check it again before installing.";

interface RouteContext extends InstalledPluginRouteDeps {
  lock: LedgerLock;
}

/** Runs `work` holding the ledger lock, or answers 409 when another change holds it. */
async function withLock(ctx: RouteContext, res: Response, work: () => Promise<void>): Promise<void> {
  if (!ctx.lock.acquire()) {
    res.status(409).json({ error: BUSY });
    return;
  }
  try {
    await work();
  } finally {
    ctx.lock.release();
  }
}

// The server reads GITHUB_TOKEN once, at start, so that is where it has to be set.
const failedInstall = (ctx: RouteContext, source: string, error: string): string => {
  const hint = privateRepositoryHint(source, error, ctx.githubToken !== undefined, "before starting MulmoClaude");
  return hint === null ? error : `${error}. ${hint}`;
};

async function listLedger(ctx: RouteContext, res: Response): Promise<void> {
  const read = await readLedgerForWrite(ctx.paths.ledgerPath);
  if (!read.ok) {
    res.status(422).json({ error: read.error });
    return;
  }
  res.json({ ledgerPath: ctx.paths.ledgerPath, plugins: installedPluginRows(parseLedger(read.raw), ctx.loaded()) });
}

// Declines at confirm, so core stops before writing a package file or a ledger entry.
async function checkSource(ctx: RouteContext, source: string, res: Response): Promise<void> {
  const seen: InstallPlan[] = [];
  const confirm = (plan: InstallPlan): Promise<boolean> => {
    seen.push(plan);
    return Promise.resolve(false);
  };
  const result = await installRuntimePlugin(source, { paths: ctx.paths, fetch: ctx.fetch, githubToken: ctx.githubToken, confirm });
  const [plan] = seen;
  if (result.status === "failed") res.status(422).json({ error: failedInstall(ctx, source, result.error) });
  else if (plan === undefined) res.status(500).json({ error: "the install did not stop to be confirmed" });
  else res.json({ plan: planView(plan) });
}

async function installChecked(ctx: RouteContext, request: InstallRequest, res: Response): Promise<void> {
  const confirm = (plan: InstallPlan): Promise<boolean> => Promise.resolve(samePlanView(planView(plan), request.plan));
  const result = await installRuntimePlugin(request.source, { paths: ctx.paths, fetch: ctx.fetch, githubToken: ctx.githubToken, confirm });
  if (result.status === "failed") res.status(422).json({ error: failedInstall(ctx, request.source, result.error) });
  else if (result.status === "cancelled") res.status(409).json({ error: CHANGED, plan: planView(result.plan) });
  else res.json({ entry: result.entry, replaced: result.replaced });
}

async function removeNamed(ctx: RouteContext, name: string, res: Response): Promise<void> {
  const result = await uninstallRuntimePlugin(name, ctx.paths);
  if (result.status === "failed") res.status(422).json({ error: result.error });
  else if (result.status === "not-installed") res.status(404).json({ error: `${name} is not in the ledger` });
  else res.json({ removed: name });
}

/** A POST that parses its body, then runs `work` under the ledger lock. */
function lockedPost<T>(
  router: Router,
  ctx: RouteContext,
  route: string,
  parse: (body: unknown) => Parsed<T>,
  work: (value: T, res: Response) => Promise<void>,
): void {
  router.post(route, async (req: Request, res: Response) => {
    const parsed = parse(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    await withLock(ctx, res, () => work(parsed.value, res));
  });
}

export function createRuntimePluginInstallRouter(deps: InstalledPluginRouteDeps): Router {
  const router = Router();
  const ctx: RouteContext = { ...deps, lock: createLedgerLock() };
  const routes = API_ROUTES.plugins;
  router.get(routes.runtimeLedger, (_req: Request, res: Response) => listLedger(ctx, res));
  lockedPost(router, ctx, routes.runtimeInstallPlan, planRequest, ({ source }, res) => checkSource(ctx, source, res));
  lockedPost(router, ctx, routes.runtimeInstall, installRequest, (request, res) => installChecked(ctx, request, res));
  lockedPost(router, ctx, routes.runtimeUninstall, uninstallRequest, ({ name }, res) => removeNamed(ctx, name, res));
  return router;
}

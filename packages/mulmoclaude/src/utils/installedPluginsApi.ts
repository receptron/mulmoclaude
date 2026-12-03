// Settings → Installed plugins: the calls to server/api/routes/runtime-plugin-install.ts (#3703).
// Every call answers a value or an error sentence, never throws.
import { apiGet, apiPost } from "./api";
import { API_ROUTES } from "../config/apiRoutes";
import { isRecord } from "./types";
import { isInstalledPluginRow, isInstallPlanView, PLUGIN_CREATE_SKILL, type InstalledPluginList, type InstallPlanView } from "../config/installedPlugins";

export type Answer<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * How long the page waits for a Check or an Install. The server keeps going after the page gives up,
 * so a shorter wait would report a failure for an install that then completes. It must outlast core's
 * metadata download and package download back to back, plus the unpack.
 */
export const INSTALL_REQUEST_TIMEOUT_MS = 240_000;

const routes = API_ROUTES.plugins;
const malformed = (what: string): Answer<never> => ({ ok: false, error: `unexpected answer from ${what}` });
const waitForInstall = () => ({ signal: AbortSignal.timeout(INSTALL_REQUEST_TIMEOUT_MS) });

export async function listInstalledPlugins(): Promise<Answer<InstalledPluginList>> {
  const answer = await apiGet<unknown>(routes.runtimeLedger);
  if (!answer.ok) return { ok: false, error: answer.error };
  const body = answer.data;
  if (!isRecord(body) || typeof body.ledgerPath !== "string" || !Array.isArray(body.plugins)) return malformed(routes.runtimeLedger);
  return { ok: true, value: { ledgerPath: body.ledgerPath, plugins: body.plugins.filter(isInstalledPluginRow) } };
}

export async function checkPlugin(source: string): Promise<Answer<InstallPlanView>> {
  const answer = await apiPost<unknown>(routes.runtimeInstallPlan, { source }, waitForInstall());
  if (!answer.ok) return { ok: false, error: answer.error };
  return isRecord(answer.data) && isInstallPlanView(answer.data.plan) ? { ok: true, value: answer.data.plan } : malformed(routes.runtimeInstallPlan);
}

/** Installs `source` only if the server still computes exactly `plan` for it. */
export async function installPlugin(source: string, plan: InstallPlanView): Promise<Answer<true>> {
  const answer = await apiPost<unknown>(routes.runtimeInstall, { source, plan }, waitForInstall());
  return answer.ok ? { ok: true, value: true } : { ok: false, error: answer.error };
}

export async function removePlugin(name: string): Promise<Answer<true>> {
  const answer = await apiPost<unknown>(routes.runtimeUninstall, { name });
  return answer.ok ? { ok: true, value: true } : { ok: false, error: answer.error };
}

// The skills catalog answers 409 when the skill is already active, which is what this asks for.
const ALREADY_ACTIVE = 409;

/** Makes the plugin-create skill active in this workspace (the skills catalog's Star), so a new chat has it. */
export async function activatePluginCreateSkill(): Promise<Answer<true>> {
  const answer = await apiPost<unknown>(API_ROUTES.skills.catalogStar.url, { source: "preset", slug: PLUGIN_CREATE_SKILL });
  if (answer.ok || answer.status === ALREADY_ACTIVE) return { ok: true, value: true };
  return { ok: false, error: answer.error };
}

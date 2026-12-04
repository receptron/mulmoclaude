// The first-run welcome (#1037 A-1): shown once per workspace — `welcomeShown` in config/settings.json —
// and again whenever the user asks for it from the ? menu.
import { ref, type Ref } from "vue";
import { API_ROUTES } from "../config/apiRoutes";
import { apiGet, apiPut } from "../utils/api";
import { isRecord } from "../utils/types";

/** Whether a `/api/config` answer says the welcome is still to be shown. An unreadable answer says no:
 *  better to skip the welcome once than to show it on every start. A browser driven by automation
 *  (`navigator.webdriver`, set by Playwright) is not shown it on its own: it would cover the page
 *  for every test of a fresh workspace. The ? menu still opens it. */
export const welcomeIsDue = (config: unknown, automated: boolean): boolean =>
  !automated && isRecord(config) && isRecord(config.settings) && config.settings.welcomeShown !== true;

export function useWelcome(): { open: Ref<boolean>; showIfDue: () => Promise<void>; show: () => void; finish: () => Promise<void> } {
  const open = ref(false);
  // Set once the user opens or closes the welcome themselves: a first-run read that answers after that
  // must not open it again.
  const decided = { byUser: false };
  async function showIfDue(): Promise<void> {
    const answer = await apiGet<unknown>(API_ROUTES.config.base);
    if (decided.byUser) return;
    if (answer.ok && welcomeIsDue(answer.data, navigator.webdriver === true)) open.value = true;
  }
  const show = (): void => {
    decided.byUser = true;
    open.value = true;
  };
  // Closes at once; the flag is saved in the background, and a failed save only means it shows again.
  async function finish(): Promise<void> {
    decided.byUser = true;
    open.value = false;
    const saved = await apiPut<unknown>(API_ROUTES.config.settings, { welcomeShown: true });
    if (!saved.ok) console.warn("[welcome] could not save welcomeShown:", saved.error);
  }
  return { open, showIfDue, show, finish };
}

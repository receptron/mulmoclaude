// The top bar's status indicator reads GET /api/preflight (#1037 A-6). A failed read hides the
// indicator rather than reporting a problem the server never claimed.
import { computed, ref, type ComputedRef, type Ref } from "vue";
import { API_ROUTES } from "../config/apiRoutes";
import { isPreflightCheck, worstPreflightLevel, type PreflightCheck, type PreflightLevel } from "../config/preflight";
import { apiGet } from "../utils/api";
import { isRecord } from "../utils/types";

export function usePreflight(): { checks: Ref<PreflightCheck[]>; loaded: Ref<boolean>; level: ComputedRef<PreflightLevel>; refresh: () => Promise<void> } {
  const checks = ref<PreflightCheck[]>([]);
  const loaded = ref(false);
  async function refresh(): Promise<void> {
    const answer = await apiGet<unknown>(API_ROUTES.preflight);
    if (!answer.ok || !isRecord(answer.data) || !Array.isArray(answer.data.checks)) {
      loaded.value = false;
      return;
    }
    checks.value = answer.data.checks.filter(isPreflightCheck);
    loaded.value = true;
  }
  return { checks, loaded, level: computed(() => worstPreflightLevel(checks.value)), refresh };
}

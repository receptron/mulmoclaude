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
  // Counts reads, so a read that answers after a newer one changes nothing.
  const reads = { count: 0 };
  async function refresh(): Promise<void> {
    const read = ++reads.count;
    const answer = await apiGet<unknown>(API_ROUTES.preflight);
    if (read !== reads.count) return;
    // One malformed entry and the whole answer is not trusted: dropping it could leave a green mark.
    const listed = answer.ok && isRecord(answer.data) && Array.isArray(answer.data.checks) ? answer.data.checks : null;
    if (listed === null || !listed.every(isPreflightCheck)) {
      loaded.value = false;
      return;
    }
    checks.value = listed.filter(isPreflightCheck);
    loaded.value = true;
  }
  return { checks, loaded, level: computed(() => worstPreflightLevel(checks.value)), refresh };
}

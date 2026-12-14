// One run per window for a host's own scheduled task (a `tasks.json` entry), across
// every host that registers it: the same window rule and claim file the skill
// scheduler uses, so two hosts ticking together agree on which run is whose.

import { latestWindowAtOrBefore } from "./schedule-window.js";
import { claimScheduledWindow, pruneClaimsOccasionally } from "./skill-claim.js";
import type { SchedulerLogger, TaskSchedule } from "./task-manager.js";

export interface WindowClaimer {
  /** True when this process now owns the window `now` falls in, and so should run the task;
   *  false when the schedule has no such window or another run already claimed it. Throws as
   *  `claimScheduledWindow` does. */
  claim: (root: string, taskId: string, schedule: TaskSchedule, now: Date) => Promise<boolean>;
}

export function createWindowClaimer(log: SchedulerLogger): WindowClaimer {
  const lastPruneMs = new Map<string, number>();
  return {
    claim: async (root, taskId, schedule, now) => {
      const windowMs = latestWindowAtOrBefore(schedule, now.getTime());
      if (windowMs === null) return false;
      if (!(await claimScheduledWindow(root, taskId, windowMs))) {
        log.info("window already claimed, not running", { taskId, windowMs });
        return false;
      }
      await pruneClaimsOccasionally(lastPruneMs, root, taskId, windowMs).catch((err: unknown) =>
        log.warn("claim prune failed", { taskId, error: String(err) }),
      );
      return true;
    },
  };
}

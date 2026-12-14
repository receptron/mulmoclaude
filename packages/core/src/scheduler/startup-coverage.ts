// Which windows the first scheduled tick after start-up must leave alone (#3842). Pure.

/** True when `window` is one start-up already covered: it began before this process started (the
 *  task did not exist here then, and a missed window is the catch-up plan's to owe), or it is at or
 *  before the window start-up ran or skipped. Only what this process knows counts — another host's
 *  cursor is not consulted, since it may be that host's starting point rather than a run. Unparsable
 *  times never count, so a run is only held back on a comparison that is sure. */
export function isCoveredByStartup(window: string, startedAt: string, handledThrough: string | null): boolean {
  const windowMs = Date.parse(window);
  if (!Number.isFinite(windowMs)) return false;
  const startedMs = Date.parse(startedAt);
  if (Number.isFinite(startedMs) && windowMs < startedMs) return true;
  const handledMs = handledThrough === null ? Number.NaN : Date.parse(handledThrough);
  return Number.isFinite(handledMs) && windowMs <= handledMs;
}

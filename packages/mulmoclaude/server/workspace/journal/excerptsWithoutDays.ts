// Session excerpts are kept per session and per day; this drops the days given, and any session left with none.
export function excerptsWithoutDays<Excerpt>(
  perSession: ReadonlyMap<string, ReadonlyMap<string, Excerpt>>,
  days: ReadonlySet<string>,
): Map<string, Map<string, Excerpt>> {
  const kept = [...perSession].map(([sessionId, byDate]): [string, Map<string, Excerpt>] => [
    sessionId,
    new Map([...byDate].filter(([date]) => !days.has(date))),
  ]);
  return new Map(kept.filter(([, byDate]) => byDate.size > 0));
}

// Queue async work per key: each run starts after the previous one on its key settles.

/** Serialise `run` against whatever is already running for `key`.
 *
 *  `locks` is passed in so the queuing rule is testable without module state;
 *  the key is dropped once nothing is queued behind it, so the map cannot grow
 *  an entry per key forever. A failed predecessor still releases the
 *  queue — `then(run, run)`. */
export async function withKeyedLock<T>(locks: Map<string, Promise<unknown>>, key: string, run: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  const result = previous.then(run, run);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  locks.set(key, tail);
  try {
    return await result;
  } finally {
    if (locks.get(key) === tail) locks.delete(key);
  }
}

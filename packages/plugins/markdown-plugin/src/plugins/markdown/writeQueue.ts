// One FIFO for every write of the presentDocument buffer (Apply, Cmd+S, auto
// save). Two overlapping writes of one document can land out of order and leave
// the older text on disk, and a write requested while another is in flight must
// wait rather than be dropped.

export interface WriteQueue {
  /** Run `write` after every write queued before it. `isStillWanted` is asked
   *  when its turn comes, not when it is queued: the user may have selected
   *  another document while it waited. A skipped or failed write resolves
   *  false/rejects for its caller only — the queue carries on. */
  enqueue: (write: () => Promise<boolean>, isStillWanted: () => boolean) => Promise<boolean>;
}

export function createWriteQueue(): WriteQueue {
  let chain: Promise<unknown> = Promise.resolve();
  return {
    enqueue(write, isStillWanted) {
      const run = async (): Promise<boolean> => (isStillWanted() ? write() : false);
      // `run` is also the rejection handler, so a failed write never stops the next.
      const result = chain.then(run, run);
      chain = result;
      return result;
    },
  };
}

/** Which document a write belongs to. The path alone cannot tell two inline
 *  documents apart — both have none — so the tool result's uuid is part of it. */
export function documentKeyOf(resultUuid: string | undefined, documentPath: string | null): string {
  return JSON.stringify([resultUuid ?? null, documentPath]);
}

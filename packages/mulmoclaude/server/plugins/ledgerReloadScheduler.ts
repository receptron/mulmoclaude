// When to read the installed-plugin ledger again (#3703). A change to `plugins/` arrives as a burst of
// file events — an install writes the package file, then the ledger through a temporary file and a
// rename — so reloading on every event would read a half-done install and repeat the work. Events are
// gathered for a quiet moment, and one reload runs at a time: an event during a reload asks for one
// more afterwards rather than a second reload at once. No timers or files here; they are injected.
// The same rules as MulmoTerminal's, which reads the same ledger.

/** A file inside `plugins/` whose change can change what is offered: the ledger, or a package file. */
export function isLedgerRelevant(fileName: string | null): boolean {
  if (fileName === null) return true;
  return fileName === "plugins.json" || fileName.endsWith(".tgz");
}

export interface ReloadSchedulerDeps<Timer> {
  reload: () => Promise<void>;
  setTimer: (run: () => void, delayMs: number) => Timer;
  clearTimer: (timer: Timer) => void;
  quietMs: number;
  onError: (err: unknown) => void;
}

export interface ReloadScheduler {
  /** Called for each file event; `fileName` is what `fs.watch` reports, or null when it reports none. */
  notice: (fileName: string | null) => void;
  /** Resolves once no reload is waiting or running. */
  settled: () => Promise<void>;
}

export function createReloadScheduler<Timer>(deps: ReloadSchedulerDeps<Timer>): ReloadScheduler {
  const state: { timer: Timer | null; running: Promise<void> | null; again: boolean } = { timer: null, running: null, again: false };

  const schedule = (): void => {
    if (state.timer !== null) deps.clearTimer(state.timer);
    state.timer = deps.setTimer(run, deps.quietMs);
  };

  function run(): void {
    state.timer = null;
    if (state.running !== null) {
      state.again = true;
      return;
    }
    state.running = deps
      .reload()
      .catch(deps.onError)
      .finally(() => {
        state.running = null;
        if (!state.again) return;
        state.again = false;
        schedule();
      });
  }

  const settled = async (): Promise<void> => {
    while (state.timer !== null || state.running !== null) {
      await (state.running ?? new Promise<void>((resolve) => deps.setTimer(resolve, deps.quietMs)));
    }
  };

  return {
    notice: (fileName) => {
      if (isLedgerRelevant(fileName)) schedule();
    },
    settled,
  };
}

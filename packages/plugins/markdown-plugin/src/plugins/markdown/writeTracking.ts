// Which document a write or a read belongs to, and what a read of the file
// means once it comes back. A write or read started before a document switch
// belongs to the old document and must not move the new one's state.

import type { OwnWrites } from "./ownWrites";

/** The number of our writes still on their way. A Vue ref fits. */
export interface InFlightCount {
  value: number;
}

/** Taken as a read of the file starts. */
export interface ReadStart {
  generation: number;
  settled: number;
}

/**
 * - `superseded`: the document changed while reading; drop the result.
 * - `unreadable`: the read failed.
 * - `own`: the text on disk is one we wrote.
 * - `awaitWrites`: not ours, but a write of ours may still land after it.
 * - `reread`: one of our writes landed during the read, so the text predates it.
 * - `remote`: someone else wrote the file.
 */
export type ReadVerdict = "superseded" | "unreadable" | "own" | "awaitWrites" | "reread" | "remote";

export interface WriteTracking {
  /** Count a write as in flight. Call the result once it has finished, landed or failed. */
  beginWrite: () => () => void;
  beginRead: () => ReadStart;
  /** Classify a finished read. `awaitWrites` arms a recheck. */
  judgeRead: (start: ReadStart, text: string | null) => ReadVerdict;
  /** Whether an armed recheck is due now that no write is in flight. Disarms it. */
  takeRecheck: () => boolean;
  /** Another document: everything in flight belongs to the old one. */
  switchDocument: () => void;
}

interface TrackingState {
  generation: number;
  /** Bumped as each write lands, so a read that overlapped one can tell. */
  settled: number;
  /** A remote verdict is waiting for the writes in flight to land. */
  recheck: boolean;
}

function finishWrite(state: TrackingState, inFlight: InFlightCount, generation: number): void {
  if (generation !== state.generation) return;
  state.settled += 1;
  inFlight.value -= 1;
}

function judge(state: TrackingState, inFlight: InFlightCount, ownWrites: OwnWrites, start: ReadStart, text: string | null): ReadVerdict {
  if (start.generation !== state.generation) return "superseded";
  if (text === null) return "unreadable";
  if (ownWrites.claim(text)) return "own";
  if (inFlight.value > 0) {
    state.recheck = true;
    return "awaitWrites";
  }
  if (state.settled !== start.settled) return "reread";
  return "remote";
}

export function createWriteTracking(ownWrites: OwnWrites, inFlight: InFlightCount): WriteTracking {
  const state: TrackingState = { generation: 0, settled: 0, recheck: false };
  return {
    beginWrite: () => {
      const { generation } = state;
      inFlight.value += 1;
      return () => finishWrite(state, inFlight, generation);
    },
    beginRead: () => ({ generation: state.generation, settled: state.settled }),
    judgeRead: (start, text) => judge(state, inFlight, ownWrites, start, text),
    takeRecheck: () => {
      if (inFlight.value > 0 || !state.recheck) return false;
      state.recheck = false;
      return true;
    },
    switchDocument: () => {
      state.generation += 1;
      state.recheck = false;
      inFlight.value = 0;
      ownWrites.clear();
    },
  };
}

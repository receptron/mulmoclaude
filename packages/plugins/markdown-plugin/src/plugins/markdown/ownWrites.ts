// The texts this View wrote to its document. A file-change event only says the
// file changed, and the socket carrying it has no replay buffer, so an event can
// be lost: counting events against saves then drifts for good. Instead the View
// reads the file and asks whether the text on disk is one it wrote.

import { toLf } from "./lineEndings";

// Settled writes are dropped once the file is seen past them, so this only
// fills up when many writes land with no event read back between them.
export const MAX_REMEMBERED_WRITES = 16;

/** One write, from before it is sent until its outcome is known. */
export interface OwnWrite {
  /** The write landed. Until then it is kept even once the file moves past it,
   *  since a write still on its way can land after a newer one. */
  settle: () => void;
  /** The write failed: it never reached the file. */
  forget: () => void;
}

export interface OwnWrites {
  /** Remember `text` as written by us. Call before the write is sent — its
   *  event can arrive before the response. */
  record: (text: string) => OwnWrite;
  /** Whether `text` (read from disk) is one we wrote. A match also forgets the
   *  settled writes older than it: the file has moved past them. */
  claim: (text: string) => boolean;
  /** Forget everything: another document, or a remote write adopted. */
  clear: () => void;
}

interface RememberedWrite {
  text: string;
  pending: boolean;
}

interface WriteList {
  entries: RememberedWrite[];
}

function recordWrite(list: WriteList, text: string): OwnWrite {
  const entry: RememberedWrite = { text: toLf(text), pending: true };
  list.entries = [...list.entries, entry].slice(-MAX_REMEMBERED_WRITES);
  return {
    settle: () => {
      entry.pending = false;
    },
    forget: () => {
      list.entries = list.entries.filter((write) => write !== entry);
    },
  };
}

function claimWrite(list: WriteList, text: string): boolean {
  const index = list.entries.map((write) => write.text).lastIndexOf(toLf(text));
  if (index < 0) return false;
  list.entries = list.entries.filter((write, position) => position >= index || write.pending);
  return true;
}

export function createOwnWrites(): OwnWrites {
  const list: WriteList = { entries: [] };
  return {
    record: (text) => recordWrite(list, text),
    claim: (text) => claimWrite(list, text),
    clear: () => {
      list.entries = [];
    },
  };
}

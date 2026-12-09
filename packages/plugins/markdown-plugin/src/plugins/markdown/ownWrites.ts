// The texts this View wrote to its document. A file-change event only says the
// file changed, and the socket carrying it has no replay buffer, so an event can
// be lost: counting events against saves then drifts for good. Instead the View
// reads the file and asks whether the text on disk is one it wrote.

import { toLf } from "./lineEndings";

// Writes are dropped once the file is seen past them, so this only fills up
// when many writes land with no event read back between them.
export const MAX_REMEMBERED_WRITES = 16;

export interface OwnWrites {
  /** Remember `text` as written by us. Call before the write is sent — its
   *  event can arrive before the response. Returns a function that forgets it,
   *  for a write that failed. */
  record: (text: string) => () => void;
  /** Whether `text` (read from disk) is one we wrote. A match also forgets
   *  every write older than it: the file has moved past them. */
  claim: (text: string) => boolean;
  /** Forget everything, for a switch to another document. */
  clear: () => void;
}

interface RememberedWrite {
  text: string;
}

export function createOwnWrites(): OwnWrites {
  let writes: RememberedWrite[] = [];
  return {
    record(text) {
      const entry: RememberedWrite = { text: toLf(text) };
      writes = [...writes, entry].slice(-MAX_REMEMBERED_WRITES);
      return () => {
        writes = writes.filter((write) => write !== entry);
      };
    },
    claim(text) {
      const index = writes.map((write) => write.text).lastIndexOf(toLf(text));
      if (index < 0) return false;
      writes = writes.slice(index);
      return true;
    },
    clear() {
      writes = [];
    },
  };
}

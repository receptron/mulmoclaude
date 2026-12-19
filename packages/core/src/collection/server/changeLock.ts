import path from "node:path";
import { withKeyedLock } from "../../utils/keyedLock.js";

const changing = new Map<string, Promise<unknown>>();

/** One at a time per workspace for whatever installs, replaces or removes a whole collection: an import that picked a slug,
 *  or a delete that archives one, must not see the other's half-written folders. */
export function withCollectionChange<T>(workspaceRoot: string, run: () => Promise<T>): Promise<T> {
  return withKeyedLock(changing, path.resolve(workspaceRoot), run);
}

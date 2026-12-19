import path from "node:path";
import { withKeyedLock } from "../../utils/keyedLock.js";

const changing = new Map<string, Promise<unknown>>();

/** One at a time per workspace for whatever installs, exports or removes a whole collection: an import that picked a slug, an
 *  export reading one, or a delete that archives one, must not see another's half-written folders. */
export function withCollectionChange<T>(workspaceRoot: string, run: () => Promise<T>): Promise<T> {
  return withKeyedLock(changing, path.resolve(workspaceRoot), run);
}

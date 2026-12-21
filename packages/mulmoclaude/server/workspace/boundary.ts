import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";
import { agentRunsOnHost } from "../system/docker.js";
import { workspacePath } from "./paths.js";

/** While the agent is sandboxed, whatever this server writes or removes in the workspace has to stay inside it. Without a
 *  sandbox the agent reaches the same files itself, and a folder the user linked elsewhere keeps working. */
export function configureHostWorkspaceBoundary(): void {
  configureWorkspaceBoundary({ root: workspacePath, enforced: () => !agentRunsOnHost() });
}

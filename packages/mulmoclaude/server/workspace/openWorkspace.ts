import { isDockerAvailable } from "../system/docker.js";
import { configureHostWorkspaceBoundary } from "./boundary.js";
import { initWorkspace } from "./workspace.js";

/** Binds the workspace boundary and only then sets the workspace up. The boundary holds for a sandboxed agent only, so
 *  whether there is a sandbox has to be known before the first write; the answer is cached for `setupSandbox`. */
export async function openWorkspace(probeSandbox: () => Promise<unknown> = isDockerAvailable): Promise<void> {
  configureHostWorkspaceBoundary();
  await probeSandbox();
  initWorkspace();
}

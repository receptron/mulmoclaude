// Installs a plugin the agent built in this workspace (the plugin-create skill's install step). The
// agent's shell has no token for the server's API, and `npx mulmoclaude plugin add` in the sandbox
// downloads the whole launcher again every turn, so the install runs here, in the server, through the
// same core function the CLI and Settings use: the ledger lock and the same-entry checks apply.
import { installRuntimePlugin, resolvesInside, type InstallResult, type RuntimePluginInstallPaths } from "@mulmoclaude/core/runtime-plugins";
import { WORKSPACE_PATHS, workspacePath } from "../../workspace/paths.js";
import { CONTAINER_WORKSPACE_PATH } from "../containerPaths.js";
import { TOOL_NAMES } from "../../../src/config/toolNames.js";
import { workspacePackageFile, type WorkspaceRoots } from "../../plugins/workspacePackageFile.js";

export interface InstallWorkspacePluginDeps {
  roots: WorkspaceRoots;
  /** core's install, with confirmation already given: the user approved the plugin before it was built. */
  install: (source: string) => Promise<InstallResult>;
  /** Whether `file`, with every link followed, is inside `root`. */
  resolvesInside: (file: string, root: string) => boolean;
}

const TOOL_NAME = TOOL_NAMES.installWorkspacePlugin;

function answer(result: InstallResult): string {
  if (result.status === "failed") return `${TOOL_NAME}: not installed: ${result.error}`;
  if (result.status === "cancelled") return `${TOOL_NAME}: not installed: the install was not confirmed`;
  const { entry, replaced } = result;
  const was = (() => {
    if (replaced === null) return "";
    if (replaced.tgz === entry.tgz) return " (these exact contents were already installed; nothing changed)";
    return ` (replaced ${replaced.version}, ${replaced.tgz})`;
  })();
  return [
    `Installed ${entry.name}@${entry.version} as plugins/${entry.tgz}${was}.`,
    "The server reads the plugin list again in a moment; its tool is offered from the user's next message, not in this one.",
  ].join("\n");
}

export function makeInstallWorkspacePluginTool(deps: InstallWorkspacePluginDeps) {
  return {
    definition: {
      name: TOOL_NAME,
      description:
        "Install a plugin package file (.tgz, from `npm pack`) that is inside this workspace, so MulmoClaude offers its tool. Use while building a plugin with the user (the mc-mulmoclaude-plugin-create skill); installing the same version again with new contents replaces it.",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "The .tgz inside the workspace: relative to the workspace (plugins/src/my-plugin/my-plugin-0.1.0.tgz) or absolute.",
          },
        },
        required: ["path"],
      },
    },
    alwaysActive: true,

    async handler(args: Record<string, unknown>): Promise<string> {
      const named = workspacePackageFile(args.path, deps.roots);
      if (!named.ok) return `${TOOL_NAME}: ${named.error}`;
      if (!deps.resolvesInside(named.absolute, deps.roots.host)) return `${TOOL_NAME}: no such file inside the workspace: ${String(args.path)}`;
      return answer(await deps.install(`file:${named.absolute}`));
    },
  };
}

const paths: RuntimePluginInstallPaths = {
  pluginsDir: WORKSPACE_PATHS.plugins,
  ledgerPath: WORKSPACE_PATHS.pluginsLedger,
  cacheDir: WORKSPACE_PATHS.pluginCache,
};

export const installWorkspacePlugin = makeInstallWorkspacePluginTool({
  roots: { host: workspacePath, container: CONTAINER_WORKSPACE_PATH },
  install: (source) => installRuntimePlugin(source, { paths, fetch: globalThis.fetch, confirm: () => Promise.resolve(true) }),
  resolvesInside,
});

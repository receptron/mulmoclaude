// Installs a plugin the agent built in this workspace (the plugin-create skill's install step), through
// the same core function the CLI and Settings use: the ledger lock and the same-entry checks apply. The
// plugin then runs in this server, so the tool is for an agent outside the Docker sandbox only
// (`runsHostCode`); one inside it hands the install to the user.
import { installRuntimePlugin, resolvesInside, type InstallResult, type RuntimePluginInstallPaths } from "@mulmoclaude/core/runtime-plugins";
import { WORKSPACE_PATHS, workspacePath } from "../../workspace/paths.js";
import { TOOL_NAMES } from "../../../src/config/toolNames.js";
import { workspacePackageFile } from "../../plugins/workspacePackageFile.js";

export interface InstallWorkspacePluginDeps {
  /** The workspace, as this server sees it. */
  workspace: string;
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
            description: "The .tgz inside the workspace: relative to it (plugins/src/my-plugin/my-plugin-0.1.0.tgz) or absolute.",
          },
        },
        required: ["path"],
      },
    },
    alwaysActive: true,
    // The installed plugin runs in this server: from the sandbox, this would be a way out of it.
    runsHostCode: true,

    async handler(args: Record<string, unknown>): Promise<string> {
      const named = workspacePackageFile(args.path, deps.workspace);
      if (!named.ok) return `${TOOL_NAME}: ${named.error}`;
      if (!deps.resolvesInside(named.absolute, deps.workspace)) return `${TOOL_NAME}: no such file inside the workspace: ${String(args.path)}`;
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
  workspace: workspacePath,
  install: (source) => installRuntimePlugin(source, { paths, fetch: globalThis.fetch, confirm: () => Promise.resolve(true) }),
  resolvesInside,
});

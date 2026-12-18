// Points HOME / USERPROFILE at a test's temp folder so `workspacePath` resolves under it. A set
// MULMOCLAUDE_WORKSPACE_PATH wins over HOME, which would aim the test's writes and deletes at a real
// workspace, so it is cleared too, as are the settings that decide which host files are private. Call
// before importing anything from `server/`; the returned function puts them all back.
const HOST_SETTINGS = ["MULMOCLAUDE_WORKSPACE_PATH", "DISABLE_SANDBOX", "CLAUDE_CONFIG_DIR", "CLAUDE_CONFIG_JSON"] as const;
const ISOLATED_VARIABLES = ["HOME", "USERPROFILE", ...HOST_SETTINGS] as const;

export function isolateHome(tmpRoot: string): () => void {
  const saved = ISOLATED_VARIABLES.map((name) => [name, process.env[name]] as const);
  process.env.HOME = tmpRoot;
  process.env.USERPROFILE = tmpRoot;
  HOST_SETTINGS.forEach((name) => Reflect.deleteProperty(process.env, name));
  return () =>
    saved.forEach(([name, value]) => {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    });
}

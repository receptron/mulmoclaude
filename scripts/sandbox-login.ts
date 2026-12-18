// `yarn sandbox:login`: export the Claude Code login from the macOS Keychain to
// the Claude config dir's .credentials.json with the same item selection the server uses.

import { homedir } from "node:os";
// First, as in the server: `.env` can set CLAUDE_CONFIG_DIR, and the imports below read it as they load.
import "../packages/mulmoclaude/server/system/loadEnv.js";
import { profileKeychainServices, readFromKeychain, writeCredentialsFile } from "../packages/mulmoclaude/server/system/credentials.js";
import { classifyCredentials } from "../packages/mulmoclaude/server/system/credentialsState.js";
import { shortenHome } from "../packages/mulmoclaude/server/utils/diagnostics/report.js";
import { claudeCredentialsPath } from "../packages/mulmoclaude/server/utils/claudeConfigPath.js";

async function main(): Promise<number> {
  const credentials = await readFromKeychain();
  if (credentials === null) {
    const items = profileKeychainServices()
      .map((service) => `'${service}'`)
      .join(" or ");
    console.error(`No login in the macOS Keychain item ${items} for this Claude profile. Run \`claude /login\` with the same CLAUDE_CONFIG_DIR first.`);
    return 1;
  }
  const verdict = classifyCredentials(credentials, Date.now());
  if (verdict.kind === "unusable") {
    console.error(`The Keychain login cannot be used (${verdict.reason}). Run \`claude /login\` with the same CLAUDE_CONFIG_DIR first.`);
    return 1;
  }
  await writeCredentialsFile(credentials);
  console.log(`Credentials exported to ${shortenHome(claudeCredentialsPath(), homedir())} (token ${verdict.kind}).`);
  return 0;
}

process.exitCode = await main();

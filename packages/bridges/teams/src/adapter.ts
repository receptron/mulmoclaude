// The SDK adapter with the bridge's credentials and its answer to a failed turn.

import { CloudAdapter } from "@microsoft/agents-hosting";
import { asOnlyConnection, type TeamsAuth } from "./auth.js";

export function createTeamsAdapter(auth: TeamsAuth): CloudAdapter {
  const adapter = new CloudAdapter(asOnlyConnection(auth));
  adapter.onTurnError = async (context, err) => {
    console.error(`[teams] turn error: ${err instanceof Error ? err.message : String(err)}`);
    try {
      await context.sendActivity("Error: bridge encountered an internal error.");
    } catch {
      /* swallow — secondary failures shouldn't crash the process */
    }
  };
  return adapter;
}

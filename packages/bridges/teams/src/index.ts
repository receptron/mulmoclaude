#!/usr/bin/env node
// @mulmobridge/teams — Microsoft Teams bridge for MulmoClaude.
//
// Uses the Microsoft 365 Agents SDK (`@microsoft/agents-hosting`): Teams posts
// activities to /api/messages, app.ts checks the JWT, and we reply via the turn
// context. Teams is the only bridge in this repo that *requires* a public
// URL (webhook). Pair it with a tunnel / reverse proxy / public IP — or use
// the MulmoBridge relay once a Teams relay plugin is added.
//
// Required env vars:
//   MICROSOFT_APP_ID       — App ID (aka "MicrosoftAppId") from Azure Bot registration
//   MICROSOFT_APP_PASSWORD — App password (client secret); leave unset for UserAssignedMSI
//
// Optional:
//   MICROSOFT_APP_TYPE     — "MultiTenant" (default) | "SingleTenant" | "UserAssignedMSI"
//   MICROSOFT_APP_TENANT_ID — required for SingleTenant and UserAssignedMSI
//   TEAMS_BRIDGE_PORT      — HTTP port to listen on (default 3006)
//   TEAMS_ALLOWED_USERS    — CSV of AAD user object IDs (empty = all)

import "dotenv/config";
import { CloudAdapter } from "@microsoft/agents-hosting";
import { createBridgeClient, installProcessGuards } from "@mulmobridge/client";
import { listenWebhook } from "@mulmobridge/webhook-runtime";
import { parseCsvSet } from "@mulmoclaude/common";
import { createTeamsApp } from "./app.js";
import { asOnlyConnection, readTeamsAuth, type TeamsAuth } from "./auth.js";
import { createTeamsBot } from "./bot.js";

const TRANSPORT_ID = "teams";

installProcessGuards({ name: TRANSPORT_ID });

function readAuthOrExit(): TeamsAuth {
  const result = readTeamsAuth(process.env);
  if (!result.ok) {
    console.error(`${result.error}\nSee README for Azure Bot registration instructions.`);
    process.exit(1);
  }
  return result.auth;
}
const auth = readAuthOrExit();

const allowedUsers = parseCsvSet(process.env.TEAMS_ALLOWED_USERS);

const adapter = new CloudAdapter(asOnlyConnection(auth));

adapter.onTurnError = async (context, err) => {
  console.error(`[teams] turn error: ${err instanceof Error ? err.message : String(err)}`);
  try {
    await context.sendActivity("Error: bridge encountered an internal error.");
  } catch {
    /* swallow — secondary failures shouldn't crash the process */
  }
};

const mulmo = createBridgeClient({ transportId: TRANSPORT_ID });

const bot = createTeamsBot({
  adapter,
  clientId: auth.clientId,
  allowedUsers,
  send: (chatId, text) => mulmo.send(chatId, text),
});

mulmo.onPush((pushEvent) => {
  bot.onPush(pushEvent).catch((err) => console.error(`[teams] push send failed: ${err}`));
});

const app = createTeamsApp({ adapter, transportId: TRANSPORT_ID, onTurn: bot.onTurn });

listenWebhook(app, { envVar: "TEAMS_BRIDGE_PORT", fallback: 3006 }, (port) => {
  console.log("MulmoClaude Teams bridge");
  console.log(`Webhook listening on http://localhost:${port}/api/messages`);
  console.log(`App ID: ${auth.clientId}`);
  console.log(`Allowlist: ${allowedUsers.size === 0 ? "(all)" : [...allowedUsers].join(", ")}`);
});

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
import { CloudAdapter, type TurnContext } from "@microsoft/agents-hosting";
import type { ConversationReference } from "@microsoft/agents-activity";
import { createBridgeClient, chunkText, formatAckReply, installProcessGuards } from "@mulmobridge/client";
import { listenWebhook } from "@mulmobridge/webhook-runtime";
import { parseCsvSet } from "@mulmoclaude/common";
import { createTeamsApp } from "./app.js";
import { readTeamsAuth, type TeamsAuth } from "./auth.js";
import { extractIncomingMessage } from "./parse.js";

const TRANSPORT_ID = "teams";

installProcessGuards({ name: TRANSPORT_ID });
const MAX_TEAMS_TEXT = 28_000; // Teams message limit is 40k; leave headroom for formatting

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
const allowAll = allowedUsers.size === 0;

const adapter = new CloudAdapter(auth);

adapter.onTurnError = async (context, err) => {
  console.error(`[teams] turn error: ${err instanceof Error ? err.message : String(err)}`);
  try {
    await context.sendActivity("Error: bridge encountered an internal error.");
  } catch {
    /* swallow — secondary failures shouldn't crash the process */
  }
};

const mulmo = createBridgeClient({ transportId: TRANSPORT_ID });

// References to each conversation so the push handler can post back.
const conversationRefs = new Map<string, ConversationReference>();

mulmo.onPush((pushEvent) => {
  const ref = conversationRefs.get(pushEvent.chatId);
  if (!ref) {
    console.warn(`[teams] push dropped — no conversation reference for chatId=${pushEvent.chatId}`);
    return;
  }
  adapter
    .continueConversation(auth.clientId, ref, async (context) => {
      await sendChunked(context, pushEvent.message);
    })
    .catch((err) => console.error(`[teams] push send failed: ${err}`));
});

// ── Send helpers ────────────────────────────────────────────────

async function sendChunked(context: TurnContext, text: string): Promise<void> {
  const chunks = chunkText(text, MAX_TEAMS_TEXT);
  for (const chunk of chunks) {
    await context.sendActivity(chunk);
  }
}

// ── Incoming handler ────────────────────────────────────────────

async function processMessage(context: TurnContext): Promise<void> {
  const incoming = extractIncomingMessage(context.activity);
  if (!incoming) return;
  const { senderId, chatId, text } = incoming;

  if (!allowAll && !allowedUsers.has(senderId)) {
    console.log(`[teams] denied from=${senderId}`);
    return;
  }

  // Cache conversation reference for server-initiated push delivery.
  conversationRefs.set(chatId, context.activity.getConversationReference());

  console.log(`[teams] message conv=${chatId} from=${senderId} len=${text.length}`);

  try {
    const ack = await mulmo.send(chatId, text);
    await sendChunked(context, formatAckReply(ack));
  } catch (err) {
    console.error(`[teams] message handling failed: ${err}`);
  }
}

// ── HTTP server ─────────────────────────────────────────────────

const app = createTeamsApp({ adapter, transportId: TRANSPORT_ID, onTurn: processMessage });

listenWebhook(app, { envVar: "TEAMS_BRIDGE_PORT", fallback: 3006 }, (port) => {
  console.log("MulmoClaude Teams bridge");
  console.log(`Webhook listening on http://localhost:${port}/api/messages`);
  console.log(`App ID: ${auth.clientId}`);
  console.log(`Allowlist: ${allowAll ? "(all)" : [...allowedUsers].join(", ")}`);
});

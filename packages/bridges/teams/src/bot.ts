// What the Teams bot does with a turn that has passed authentication, and with
// a push from MulmoClaude.

import type { CloudAdapter, TurnContext } from "@microsoft/agents-hosting";
import type { ConversationReference } from "@microsoft/agents-activity";
import { chunkText, formatAckReply } from "@mulmobridge/client";
import { extractIncomingMessage } from "./parse.js";

const MAX_TEAMS_TEXT = 28_000; // Teams message limit is 40k; leave headroom for formatting

interface TeamsBotDeps {
  adapter: Pick<CloudAdapter, "continueConversation">;
  clientId: string;
  /** Empty means everyone. */
  allowedUsers: ReadonlySet<string>;
  send: (chatId: string, text: string) => Promise<Parameters<typeof formatAckReply>[0]>;
}

export interface TeamsBot {
  onTurn: (context: TurnContext) => Promise<void>;
  onPush: (push: { chatId: string; message: string }) => Promise<void>;
}

async function sendChunked(context: TurnContext, text: string): Promise<void> {
  for (const chunk of chunkText(text, MAX_TEAMS_TEXT)) {
    await context.sendActivity(chunk);
  }
}

export function createTeamsBot({ adapter, clientId, allowedUsers, send }: TeamsBotDeps): TeamsBot {
  // References to each conversation so a push can be posted back.
  const conversationRefs = new Map<string, ConversationReference>();

  const onTurn: TeamsBot["onTurn"] = async (context) => {
    const incoming = extractIncomingMessage(context.activity);
    if (!incoming) return;
    const { senderId, chatId, text } = incoming;
    if (allowedUsers.size > 0 && !allowedUsers.has(senderId)) {
      console.log(`[teams] denied from=${senderId}`);
      return;
    }
    conversationRefs.set(chatId, context.activity.getConversationReference());
    console.log(`[teams] message conv=${chatId} from=${senderId} len=${text.length}`);
    try {
      await sendChunked(context, formatAckReply(await send(chatId, text)));
    } catch (err) {
      console.error(`[teams] message handling failed: ${err}`);
    }
  };

  const onPush: TeamsBot["onPush"] = async ({ chatId, message }) => {
    const ref = conversationRefs.get(chatId);
    if (!ref) {
      console.warn(`[teams] push dropped — no conversation reference for chatId=${chatId}`);
      return;
    }
    try {
      await adapter.continueConversation(clientId, ref, (context) => sendChunked(context, message));
    } catch (err) {
      console.error(`[teams] push send failed: ${err}`);
    }
  };

  return { onTurn, onPush };
}

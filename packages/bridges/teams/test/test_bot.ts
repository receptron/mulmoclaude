import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { CloudAdapter, TurnContext, type ResourceResponse } from "@microsoft/agents-hosting";
import { Activity, type ConversationReference } from "@microsoft/agents-activity";
import { createTeamsBot } from "../src/bot.js";

const CLIENT_ID = "app-id";
const SERVICE_URL = "https://smba.trafficmanager.net/emea/";

type Sent = Record<"text" | "conversationId" | "serviceUrl" | "replyToId", string | undefined>;

/** Records what the bot sends, and resumes a conversation the way the SDK does. */
class RecordingAdapter extends CloudAdapter {
  sent: Sent[] = [];
  resumedAs: string[] = [];

  async sendActivities(__context: TurnContext, activities: Activity[]): Promise<ResourceResponse[]> {
    this.sent.push(...activities.map(({ text, conversation, serviceUrl, replyToId }) => ({ text, conversationId: conversation?.id, serviceUrl, replyToId })));
    return activities.map(() => ({ id: "sent" }));
  }

  async continueConversation(
    botAppIdOrIdentity: string | object,
    reference: ConversationReference,
    logic: (revocableContext: TurnContext) => Promise<void>,
  ): Promise<void> {
    this.resumedAs.push(String(botAppIdOrIdentity));
    await logic(new TurnContext(this, Activity.getContinuationActivity(reference)));
  }
}

const message = (text: string, { aadObjectId = "user-1", activityId = "activity-1" } = {}) =>
  Activity.fromObject({
    type: "message",
    id: activityId,
    channelId: "msteams",
    serviceUrl: SERVICE_URL,
    from: { id: "29:x", aadObjectId },
    recipient: { id: "28:bot" },
    conversation: { id: "conv-1" },
    text,
  });

describe("createTeamsBot", () => {
  let adapter: RecordingAdapter;
  let asked: string[][];
  beforeEach(() => {
    adapter = new RecordingAdapter({ clientId: CLIENT_ID, clientSecret: "app-secret" });
    asked = [];
  });

  const makeBot = (allowed: string[] = [], reply = "answer") =>
    createTeamsBot({
      adapter,
      clientId: CLIENT_ID,
      allowedUsers: new Set(allowed),
      send: async (chatId, text) => {
        asked.push([chatId, text]);
        return { ok: true, reply };
      },
    });

  it("forwards a message and sends the answer back to the same conversation", async () => {
    await makeBot(["user-1"]).onTurn(new TurnContext(adapter, message("hello")));
    assert.deepEqual(asked, [["conv-1", "hello"]]);
    assert.deepEqual(adapter.sent, [{ text: "answer", conversationId: "conv-1", serviceUrl: SERVICE_URL, replyToId: "activity-1" }]);
  });

  it("splits a long answer without losing any of it", async () => {
    const reply = "y".repeat(60_000);
    await makeBot([], reply).onTurn(new TurnContext(adapter, message("hello")));
    assert.ok(adapter.sent.length > 1);
    assert.equal(adapter.sent.map(({ text }) => text).join(""), reply);
  });

  it("ignores a user who is not allowed, and keeps no reference for a push", async () => {
    const bot = makeBot(["user-1"]);
    await bot.onTurn(new TurnContext(adapter, message("hello", { aadObjectId: "user-2" })));
    await bot.onPush({ chatId: "conv-1", message: "news" });
    assert.deepEqual(asked, []);
    assert.deepEqual(adapter.sent, []);
  });

  it("sends a push to a conversation it has seen, as this app, in reply to its latest message", async () => {
    const bot = makeBot();
    await bot.onTurn(new TurnContext(adapter, message("hello")));
    await bot.onTurn(new TurnContext(adapter, message("again", { activityId: "activity-2" })));
    adapter.sent = [];
    await bot.onPush({ chatId: "conv-1", message: "news" });
    await bot.onPush({ chatId: "conv-2", message: "lost" });
    assert.deepEqual(adapter.resumedAs, [CLIENT_ID]);
    assert.deepEqual(adapter.sent, [{ text: "news", conversationId: "conv-1", serviceUrl: SERVICE_URL, replyToId: "activity-2" }]);
  });

  it("survives a failure to ask, to answer or to push", async () => {
    const unreachable = async () => {
      throw new Error("unreachable");
    };
    const deps = { adapter, clientId: CLIENT_ID, allowedUsers: new Set<string>() };
    await createTeamsBot({ ...deps, send: unreachable }).onTurn(new TurnContext(adapter, message("hello")));

    const bot = makeBot();
    adapter.sendActivities = unreachable;
    await bot.onTurn(new TurnContext(adapter, message("hello")));
    await bot.onPush({ chatId: "conv-1", message: "news" });
    assert.deepEqual(adapter.resumedAs, [CLIENT_ID]);
  });
});

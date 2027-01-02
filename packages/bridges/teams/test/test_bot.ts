import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { CloudAdapter, TurnContext, type ResourceResponse } from "@microsoft/agents-hosting";
import { Activity, type ConversationReference } from "@microsoft/agents-activity";
import { MAX_TEAMS_TEXT, startTeamsBot } from "../src/bot.js";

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

describe("startTeamsBot", () => {
  let adapter: RecordingAdapter;
  let asked: string[][];
  let push: (chatId: string, text: string) => Promise<void>;
  beforeEach(() => {
    adapter = new RecordingAdapter({ clientId: CLIENT_ID, clientSecret: "app-secret" });
    asked = [];
  });

  const startBot = ({ allowed = [] as string[], reply = "answer", ask = async () => {} } = {}) =>
    startTeamsBot({
      adapter,
      clientId: CLIENT_ID,
      allowedUsers: new Set(allowed),
      mulmo: {
        send: async (chatId, text) => {
          asked.push([chatId, text]);
          await ask();
          return { ok: true, reply };
        },
        onPush: (handler) => {
          push = async (chatId, text) => {
            handler({ chatId, message: text });
            await setImmediate();
          };
        },
      },
    });

  const turn = (...args: Parameters<typeof message>) => new TurnContext(adapter, message(...args));

  it("forwards a message and sends the answer back to the same conversation", async () => {
    await startBot({ allowed: ["user-1"] })(turn("hello"));
    assert.deepEqual(asked, [["conv-1", "hello"]]);
    assert.deepEqual(adapter.sent, [{ text: "answer", conversationId: "conv-1", serviceUrl: SERVICE_URL, replyToId: "activity-1" }]);
  });

  it("splits a long answer and a long push without losing any of it", async () => {
    const long = "y".repeat(60_000);
    const assertSplit = () => {
      const texts = adapter.sent.splice(0).map(({ text }) => text ?? "");
      assert.ok(texts.every((text) => text.length <= MAX_TEAMS_TEXT));
      assert.equal(texts.join(""), long);
    };
    assert.equal(MAX_TEAMS_TEXT, 28_000);
    await startBot({ reply: long })(turn("hello"));
    assertSplit();
    await push("conv-1", long);
    assertSplit();
  });

  it("ignores a user who is not allowed, and keeps no reference for a push", async () => {
    await startBot({ allowed: ["user-1"] })(turn("hello", { aadObjectId: "user-2" }));
    await push("conv-1", "news");
    assert.deepEqual(asked, []);
    assert.deepEqual(adapter.sent, []);
  });

  it("sends a push to a conversation it has seen, as this app, in reply to its latest message", async () => {
    const onTurn = startBot();
    await onTurn(turn("hello"));
    await onTurn(turn("again", { activityId: "activity-2" }));
    adapter.sent = [];
    await push("conv-1", "news");
    await push("conv-2", "lost");
    assert.deepEqual(adapter.resumedAs, [CLIENT_ID]);
    assert.deepEqual(adapter.sent, [{ text: "news", conversationId: "conv-1", serviceUrl: SERVICE_URL, replyToId: "activity-2" }]);
  });

  it("survives a failure to ask, to answer or to push", async () => {
    const unreachable = async () => {
      throw new Error("unreachable");
    };
    await startBot({ ask: unreachable })(turn("hello"));
    const onTurn = startBot();
    adapter.sendActivities = unreachable;
    await onTurn(turn("hello"));
    await push("conv-1", "news");
    assert.deepEqual(adapter.resumedAs, [CLIENT_ID]);
  });
});

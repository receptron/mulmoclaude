import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { MsalTokenProvider } from "@microsoft/agents-hosting";
import { createTeamsAdapter } from "../src/adapter.js";
import { readTeamsAuth } from "../src/auth.js";

const CLIENT_ID = "app-id";
const reference = {
  activityId: "activity-1",
  channelId: "msteams",
  serviceUrl: "https://smba.trafficmanager.net/emea/",
  conversation: { id: "conv-1" },
  agent: { id: "28:bot" },
  user: { id: "29:x" },
};

describe("createTeamsAdapter", () => {
  afterEach(() => mock.restoreAll());

  const adapterSending = (sendActivities: ReturnType<typeof createTeamsAdapter>["sendActivities"]) => {
    const result = readTeamsAuth({ MICROSOFT_APP_ID: CLIENT_ID, MICROSOFT_APP_PASSWORD: "app-secret" });
    assert.ok(result.ok);
    mock.method(MsalTokenProvider.prototype, "getAccessToken", async () => "token");
    const adapter = createTeamsAdapter(result.auth);
    adapter.sendActivities = sendActivities;
    return adapter;
  };
  const failTurn = async () => {
    throw new Error("secret detail");
  };

  it("answers a failed turn with one message that gives no details", async () => {
    const sent: (string | undefined)[] = [];
    const adapter = adapterSending(async (__context, activities) => {
      sent.push(...activities.map(({ text }) => text));
      return activities.map(() => ({ id: "sent" }));
    });
    await adapter.continueConversation(CLIENT_ID, reference, failTurn);
    assert.deepEqual(sent, ["Error: bridge encountered an internal error."]);
  });

  it("survives a failure to send that message", async () => {
    let attempts = 0;
    const adapter = adapterSending(async () => {
      attempts += 1;
      throw new Error("unreachable");
    });
    await adapter.continueConversation(CLIENT_ID, reference, failTurn);
    assert.equal(attempts, 1);
  });
});

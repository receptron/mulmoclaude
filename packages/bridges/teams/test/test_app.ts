import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { CloudAdapter } from "@microsoft/agents-hosting";
import { createTeamsApp } from "../src/app.js";

type Adapter = Parameters<typeof createTeamsApp>[0]["adapter"];

const SERVICE_URL = "https://smba.trafficmanager.net/emea/";
const CHANNEL_CLAIMS = { iss: "https://api.botframework.com", serviceurl: SERVICE_URL };
const servers: Server[] = [];
after(() => servers.forEach((server) => server.close()));

async function listen(adapter: Adapter): Promise<string> {
  const app = createTeamsApp({ adapter, transportId: "teams", onTurn: async () => {} });
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

const postActivity = (baseUrl: string, headers: Record<string, string> = {}) =>
  fetch(`${baseUrl}/api/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ type: "message", serviceUrl: SERVICE_URL }),
  });

/** Stands in for an SDK that has verified a token carrying `claims`. */
function verifiedAdapter(claims: Record<string, unknown>, process: Adapter["process"]): Adapter {
  return {
    authorizeRequest: async (req, __res, next) => {
      req.user = claims;
      next();
    },
    process,
  };
}

describe("createTeamsApp", () => {
  it("refuses a request without a usable bearer token", async () => {
    const adapter = new CloudAdapter({ clientId: "app-id", clientSecret: "app-secret" });
    let processed = 0;
    adapter.process = async () => {
      processed += 1;
    };
    const baseUrl = await listen(adapter);
    const statuses = await Promise.all([
      postActivity(baseUrl).then((res) => res.status),
      postActivity(baseUrl, { authorization: "Bearer not-a-jwt" }).then((res) => res.status),
      postActivity(baseUrl, { authorization: "Basic abc" }).then((res) => res.status),
    ]);
    assert.deepEqual(statuses, [401, 401, 401]);
    assert.equal(processed, 0);
  });

  it("refuses a verified token that the Bot Framework did not issue for this service URL", async () => {
    let processed = 0;
    const baseUrl = await listen(
      verifiedAdapter({ iss: CHANNEL_CLAIMS.iss }, async (__req, res) => {
        processed += 1;
        res.status(200).end();
      }),
    );
    assert.equal((await postActivity(baseUrl)).status, 401);
    assert.equal(processed, 0);
  });

  it("hands a channel request to the adapter", async () => {
    const baseUrl = await listen(
      verifiedAdapter(CHANNEL_CLAIMS, async (__req, res) => {
        res.status(200).end();
      }),
    );
    assert.equal((await postActivity(baseUrl)).status, 200);
  });

  it("answers an error without details, wherever it is raised", async () => {
    const fail = async () => {
      throw new Error("secret detail");
    };
    const failAtOnce = () => {
      throw new Error("secret detail");
    };
    const failing = [
      verifiedAdapter(CHANNEL_CLAIMS, fail),
      verifiedAdapter(CHANNEL_CLAIMS, failAtOnce),
      { authorizeRequest: fail, process: fail },
      { authorizeRequest: failAtOnce, process: fail },
    ];
    for (const adapter of failing) {
      const res = await postActivity(await listen(adapter));
      assert.equal(res.status, 500);
      assert.doesNotMatch(await res.text(), /secret detail/);
    }
  });

  it("answers 400 without details for a body that is not JSON", async () => {
    const baseUrl = await listen(verifiedAdapter(CHANNEL_CLAIMS, async () => {}));
    const res = await fetch(`${baseUrl}/api/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
    assert.equal(res.status, 400);
    assert.equal(await res.text(), "Bad Request");
  });

  it("closes a response that was left half written", async () => {
    const baseUrl = await listen(
      verifiedAdapter(CHANNEL_CLAIMS, async (__req, res) => {
        if ("write" in res && typeof res.write === "function") res.write("partial");
        throw new Error("secret detail");
      }),
    );
    assert.equal(await (await postActivity(baseUrl)).text(), "partial");
  });

  it("limits how often one address may call", async () => {
    const baseUrl = await listen(
      verifiedAdapter({}, async (__req, res) => {
        res.status(200).end();
      }),
    );
    const responses = await Promise.all(Array.from({ length: 121 }, () => postActivity(baseUrl)));
    assert.equal(responses.filter((res) => res.status === 429).length, 1);
  });

  it("serves the health check without a token", async () => {
    const baseUrl = await listen(verifiedAdapter({}, async () => {}));
    const res = await fetch(`${baseUrl}/health`);
    assert.deepEqual(await res.json(), { status: "ok", transport: "teams" });
  });
});

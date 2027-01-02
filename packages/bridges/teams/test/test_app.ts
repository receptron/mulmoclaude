import { after, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import http, { type Server } from "node:http";
import https from "node:https";
import { CloudAdapter } from "@microsoft/agents-hosting";
import { createTeamsAdapter } from "../src/adapter.js";
import { createTeamsApp } from "../src/app.js";
import { readTeamsAuth } from "../src/auth.js";

type Adapter = Parameters<typeof createTeamsApp>[0]["adapter"];
type OnTurn = Parameters<typeof createTeamsApp>[0]["onTurn"];

const SERVICE_URL = "https://smba.trafficmanager.net/emea/";
const CHANNEL_CLAIMS = { iss: "https://api.botframework.com", serviceurl: SERVICE_URL };
const SECOND_MS = 1_000;
const ONE_MINUTE_S = 60;
const ONE_HOUR_S = 60 * ONE_MINUTE_S;
const secondsFromNow = (offset_s: number) => Math.floor(Date.now() / SECOND_MS) + offset_s;
const servers: Server[] = [];
after(() => servers.forEach((server) => server.close()));

async function listen(adapter: Adapter, onTurn: OnTurn = async () => {}): Promise<string> {
  const app = createTeamsApp({ adapter, transportId: "teams", onTurn });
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
    adapter.process = async (__req, res) => {
      processed += 1;
      res.status(200).end();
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

  it("hands a channel request to the adapter, with the bot's own handler", async () => {
    const handlers: unknown[] = [];
    const onTurn: OnTurn = async () => {};
    const adapter = verifiedAdapter(CHANNEL_CLAIMS, async (__req, res, logic) => {
      handlers.push(logic);
      res.status(200).end();
    });
    assert.equal((await postActivity(await listen(adapter, onTurn))).status, 200);
    assert.deepEqual(handlers, [onTurn]);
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

describe("createTeamsApp with signed tokens", () => {
  const KEY_ID = "key-1";
  const CHANNEL_KEYS_HOST = "login.botframework.com";
  const channelKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const entraKey = generateKeyPairSync("rsa", { modulusLength: 2048 });

  const signToken = (privateKey: KeyObject, claims: Record<string, unknown> = {}) => {
    const payload = { ...CHANNEL_CLAIMS, aud: "app-id", nbf: secondsFromNow(-ONE_MINUTE_S), exp: secondsFromNow(ONE_HOUR_S), ...claims };
    const unsigned = [{ alg: "RS256", typ: "JWT", kid: KEY_ID }, payload].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".");
    return `${unsigned}.${sign("RSA-SHA256", Buffer.from(unsigned), privateKey).toString("base64url")}`;
  };

  before(async () => {
    const keyServer = http.createServer((req, res) => {
      const { publicKey } = req.headers["x-key-host"] === CHANNEL_KEYS_HOST ? channelKey : entraKey;
      res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: KEY_ID, use: "sig", alg: "RS256" }] }));
    });
    servers.push(keyServer);
    await new Promise<void>((resolve) => keyServer.listen(0, "127.0.0.1", resolve));
    const address = keyServer.address();
    assert.ok(address !== null && typeof address === "object");
    mock.method(https, "request", (options: https.RequestOptions, onResponse: (res: http.IncomingMessage) => void) =>
      http.request({ host: "127.0.0.1", port: address.port, headers: { "x-key-host": options.hostname ?? "" } }, onResponse),
    );
  });
  after(() => mock.restoreAll());

  it("accepts only a current token for this app that the Bot Framework signed", async () => {
    const result = readTeamsAuth({ MICROSOFT_APP_ID: "app-id", MICROSOFT_APP_PASSWORD: "app-secret" });
    assert.ok(result.ok);
    const adapter = createTeamsAdapter(result.auth);
    let processed = 0;
    adapter.process = async (__req, res) => {
      processed += 1;
      res.status(200).end();
    };
    const baseUrl = await listen(adapter);
    const statusFor = async (token: string) => (await postActivity(baseUrl, { authorization: `Bearer ${token}` })).status;

    assert.equal(await statusFor(signToken(channelKey.privateKey)), 200);
    const refused = {
      "another key": signToken(entraKey.privateKey),
      "another app": signToken(channelKey.privateKey, { aud: "other-app" }),
      expired: signToken(channelKey.privateKey, { exp: secondsFromNow(-ONE_HOUR_S) }),
      "another service URL": signToken(channelKey.privateKey, { serviceurl: "https://elsewhere.example/" }),
      "another issuer": signToken(entraKey.privateKey, { iss: "https://login.microsoftonline.com/tenant/v2.0" }),
    };
    for (const [reason, token] of Object.entries(refused)) {
      assert.equal(await statusFor(token), 401, reason);
    }
    assert.equal(processed, 1);
  });
});

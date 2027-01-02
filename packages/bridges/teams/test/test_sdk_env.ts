import { it } from "node:test";
import assert from "node:assert/strict";

// The SDK reads these once, when it is first imported, so this file must not import it statically.
Object.assign(process.env, {
  clientId: "legacy-app",
  tenantId: "legacy-tenant",
  connections__other__settings__clientId: "other-app",
  connections__other__settings__clientSecret: "other-secret",
  connections__other__settings__tenantId: "other-tenant",
  connectionsMap__0__serviceUrl: "*",
  connectionsMap__0__connection: "other",
});

it("the SDK's own environment variables do not replace the bridge's settings", async () => {
  const { CloudAdapter } = await import("@microsoft/agents-hosting");
  const { createTeamsAdapter } = await import("../src/adapter.js");
  const { readTeamsAuth } = await import("../src/auth.js");
  const result = readTeamsAuth({ MICROSOFT_APP_ID: "my-app", MICROSOFT_APP_PASSWORD: "my-secret" });
  assert.ok(result.ok);
  assert.equal(new CloudAdapter(result.auth).getClientId(), "other-app");

  const adapter = createTeamsAdapter(result.auth);
  assert.equal(adapter.getClientId(), "my-app");
  const settings = adapter.connectionManager.getTokenProvider({ aud: "my-app" }, "https://smba.trafficmanager.net/emea/").connectionSettings;
  assert.equal(settings?.clientId, "my-app");
  assert.equal(settings?.clientSecret, "my-secret");
  assert.equal(settings?.tenantId, undefined);
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AuthType } from "@microsoft/agents-hosting";
import { isChannelTokenFor, readTeamsAuth, type TeamsEnv } from "../src/auth.js";

const APP_ID = "app-id";
const SECRET = "app-secret";
const TENANT = "tenant-id";

const errorFor = (env: TeamsEnv): string => {
  const result = readTeamsAuth(env);
  return result.ok ? "" : result.error;
};

describe("readTeamsAuth", () => {
  const multiTenant = { ok: true, auth: { authType: AuthType.ClientSecret, clientId: APP_ID, clientSecret: SECRET } };

  it("is multi-tenant by default, and ignores the tenant ID then", () => {
    const credentials = { MICROSOFT_APP_ID: APP_ID, MICROSOFT_APP_PASSWORD: SECRET };
    assert.deepEqual(readTeamsAuth(credentials), multiTenant);
    assert.deepEqual(readTeamsAuth({ ...credentials, MICROSOFT_APP_TYPE: "", MICROSOFT_APP_TENANT_ID: TENANT }), multiTenant);
    assert.deepEqual(readTeamsAuth({ ...credentials, MICROSOFT_APP_TYPE: "MultiTenant" }), multiTenant);
  });

  it("passes the tenant for SingleTenant, whatever the letter case", () => {
    const env = { MICROSOFT_APP_ID: ` ${APP_ID} `, MICROSOFT_APP_PASSWORD: SECRET, MICROSOFT_APP_TENANT_ID: TENANT };
    const expected = { ok: true, auth: { ...multiTenant.auth, tenantId: TENANT } };
    ["SingleTenant", "singletenant", " SINGLETENANT "].forEach((MICROSOFT_APP_TYPE) => {
      assert.deepEqual(readTeamsAuth({ ...env, MICROSOFT_APP_TYPE }), expected);
    });
  });

  it("needs no password for UserAssignedMSI", () => {
    const env = { MICROSOFT_APP_ID: APP_ID, MICROSOFT_APP_TYPE: "UserAssignedMSI", MICROSOFT_APP_TENANT_ID: TENANT };
    assert.deepEqual(readTeamsAuth(env), { ok: true, auth: { authType: AuthType.UserManagedIdentity, clientId: APP_ID, tenantId: TENANT } });
    assert.match(errorFor({ ...env, MICROSOFT_APP_PASSWORD: SECRET }), /MICROSOFT_APP_PASSWORD must not be set/);
  });

  it("names the variable that is missing", () => {
    assert.match(errorFor({}), /MICROSOFT_APP_ID/);
    assert.match(errorFor({ MICROSOFT_APP_ID: "  ", MICROSOFT_APP_PASSWORD: SECRET }), /MICROSOFT_APP_ID/);
    assert.match(errorFor({ MICROSOFT_APP_ID: APP_ID }), /MICROSOFT_APP_PASSWORD/);
    assert.match(errorFor({ MICROSOFT_APP_ID: APP_ID, MICROSOFT_APP_TYPE: "SingleTenant", MICROSOFT_APP_PASSWORD: SECRET }), /MICROSOFT_APP_TENANT_ID/);
    assert.match(errorFor({ MICROSOFT_APP_ID: APP_ID, MICROSOFT_APP_TYPE: "SingleTenant", MICROSOFT_APP_TENANT_ID: TENANT }), /MICROSOFT_APP_PASSWORD/);
    assert.match(errorFor({ MICROSOFT_APP_ID: APP_ID, MICROSOFT_APP_TYPE: "UserAssignedMSI" }), /MICROSOFT_APP_TENANT_ID/);
  });
});

describe("isChannelTokenFor", () => {
  const serviceUrl = "https://smba.trafficmanager.net/emea/";
  const claims = { iss: "https://api.botframework.com", serviceurl: serviceUrl };

  it("accepts a Bot Framework token for the activity's service URL", () => {
    assert.equal(isChannelTokenFor(claims, { serviceUrl }), true);
  });

  it("refuses any other issuer", () => {
    const issuers = [undefined, "", "https://sts.windows.net/d6d49420-f39b-4df7-a1dc-d59a935871db/", "https://api.botframework.com.evil.example"];
    issuers.forEach((iss) => assert.equal(isChannelTokenFor({ ...claims, iss }, { serviceUrl }), false));
    assert.equal(isChannelTokenFor(undefined, { serviceUrl }), false);
  });

  it("refuses a service URL that is missing or different on either side", () => {
    assert.equal(isChannelTokenFor({ iss: claims.iss }, { serviceUrl }), false);
    assert.equal(isChannelTokenFor({ iss: claims.iss }, {}), false);
    assert.equal(isChannelTokenFor({ ...claims, serviceurl: `${serviceUrl}other/` }, { serviceUrl }), false);
    [undefined, null, "text", [], {}, { serviceUrl: 1 }].forEach((activity) => assert.equal(isChannelTokenFor(claims, activity), false));
  });
});

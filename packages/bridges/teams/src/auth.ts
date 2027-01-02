// Pure auth decisions for the Teams bridge: which credentials the SDK gets, and
// which verified tokens may reach the bot.

import { AuthType, type AuthConfiguration } from "@microsoft/agents-hosting";

const BOT_FRAMEWORK_ISSUER = "https://api.botframework.com";

const APP_TYPES = { singleTenant: "singletenant", userAssignedMsi: "userassignedmsi" } as const;

export type TeamsEnv = Readonly<Record<string, string | undefined>>;
export type TeamsAuth = AuthConfiguration & { clientId: string };
export type TeamsAuthResult = { ok: true; auth: TeamsAuth } | { ok: false; error: string };

const failure = (error: string): TeamsAuthResult => ({ ok: false, error });

export function readTeamsAuth(env: TeamsEnv): TeamsAuthResult {
  const clientId = env.MICROSOFT_APP_ID?.trim();
  const clientSecret = env.MICROSOFT_APP_PASSWORD?.trim();
  const tenantId = env.MICROSOFT_APP_TENANT_ID?.trim();
  const appType = env.MICROSOFT_APP_TYPE?.trim().toLowerCase();
  if (!clientId) return failure("MICROSOFT_APP_ID is required.");

  switch (appType) {
    case APP_TYPES.userAssignedMsi:
      if (!tenantId) return failure("MICROSOFT_APP_TENANT_ID is required when MICROSOFT_APP_TYPE=UserAssignedMSI.");
      if (clientSecret) return failure("MICROSOFT_APP_PASSWORD must not be set when MICROSOFT_APP_TYPE=UserAssignedMSI.");
      return { ok: true, auth: { authType: AuthType.UserManagedIdentity, clientId, tenantId } };
    case APP_TYPES.singleTenant:
      if (!tenantId) return failure("MICROSOFT_APP_TENANT_ID is required when MICROSOFT_APP_TYPE=SingleTenant.");
      if (!clientSecret) return failure("MICROSOFT_APP_PASSWORD is required.");
      return { ok: true, auth: { authType: AuthType.ClientSecret, clientId, clientSecret, tenantId } };
    default:
      if (!clientSecret) return failure("MICROSOFT_APP_PASSWORD is required.");
      return { ok: true, auth: { authType: AuthType.ClientSecret, clientId, clientSecret } };
  }
}

const CONNECTION_NAME = "serviceConnection";

/**
 * The SDK fills gaps from environment variables of its own (`clientId`,
 * `tenantId`, `connections__*`), and a `connections__*` entry replaces the
 * settings passed to it. Naming our connection as the only one prevents both.
 */
export function asOnlyConnection(auth: TeamsAuth): AuthConfiguration {
  return {
    ...auth,
    connections: new Map([[CONNECTION_NAME, auth]]),
    connectionsMap: [{ serviceUrl: "*", connection: CONNECTION_NAME }],
  };
}

interface ChannelClaims {
  iss?: unknown;
  serviceurl?: unknown;
}

/**
 * Whether a token whose signature the SDK has already verified was issued by the
 * Bot Framework for this very activity. The SDK alone also lets through tokens
 * from other Microsoft issuers and tokens with no service URL, and replies go to
 * `activity.serviceUrl` carrying the bot's own credentials.
 */
export function isChannelTokenFor(claims: ChannelClaims | undefined, activity: unknown): boolean {
  if (claims?.iss !== BOT_FRAMEWORK_ISSUER) return false;
  if (typeof activity !== "object" || activity === null || !("serviceUrl" in activity)) return false;
  return typeof claims.serviceurl === "string" && claims.serviceurl === activity.serviceUrl;
}

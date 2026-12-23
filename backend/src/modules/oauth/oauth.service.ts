import crypto from "crypto";
import { OAuthClient, OAuthCode, OAuthToken } from "../../db/models";

export const OAUTH_TOKEN_PREFIX = "sno_";
const CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function sha256Base64Url(value: string): string {
  return crypto.createHash("sha256").update(value).digest("base64url");
}

function oauthError(statusCode: number, error: string, errorDescription: string) {
  return Object.assign(new Error(errorDescription), {
    statusCode,
    oauthError: error,
    oauthErrorDescription: errorDescription
  });
}

function isValidRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function registerOAuthClient(input: {
  client_name?: string;
  redirect_uris?: string[];
}) {
  const redirectUris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
  if (redirectUris.length === 0 || !redirectUris.every((u) => typeof u === "string" && isValidRedirectUri(u))) {
    throw oauthError(
      400,
      "invalid_redirect_uri",
      "redirect_uris must be a non-empty array of valid https or localhost URLs"
    );
  }

  const clientName = (input.client_name?.trim() || "MCP Client").slice(0, 200);
  const clientId = `snc_${crypto.randomBytes(16).toString("hex")}`;

  await OAuthClient.create({
    clientId,
    clientName,
    redirectUris
  });

  return {
    client_id: clientId,
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code"],
    response_types: ["code"],
    token_endpoint_auth_method: "none"
  };
}

export async function getOAuthClientForConsent(clientId: string, redirectUri: string) {
  const client = await OAuthClient.findByPk(clientId);
  if (!client) {
    throw oauthError(400, "invalid_client", "Unknown OAuth client_id");
  }
  if (!client.redirectUris.includes(redirectUri)) {
    throw oauthError(400, "invalid_redirect_uri", "redirect_uri is not registered for this client");
  }
  return {
    clientId: client.clientId,
    clientName: client.clientName
  };
}

export async function createAuthorizationCode(input: {
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod?: string;
  scope?: string;
  state?: string;
}) {
  if (input.codeChallengeMethod && input.codeChallengeMethod !== "S256") {
    throw oauthError(400, "invalid_request", "Only S256 PKCE code_challenge_method is supported");
  }
  if (!input.codeChallenge || input.codeChallenge.length < 43) {
    throw oauthError(400, "invalid_request", "Valid PKCE code_challenge is required");
  }

  await getOAuthClientForConsent(input.clientId, input.redirectUri);

  const rawCode = crypto.randomBytes(32).toString("base64url");
  const codeHash = sha256Hex(rawCode);
  const scope = (input.scope?.trim() || "mcp:tools").slice(0, 255);

  await OAuthCode.create({
    codeHash,
    clientId: input.clientId,
    userId: input.userId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    scope,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
    used: false
  });

  const redirect = new URL(input.redirectUri);
  redirect.searchParams.set("code", rawCode);
  if (input.state) {
    redirect.searchParams.set("state", input.state);
  }

  return { redirectUrl: redirect.toString() };
}

export async function exchangeCodeForToken(input: {
  grant_type?: string;
  code?: string;
  client_id?: string;
  redirect_uri?: string;
  code_verifier?: string;
}) {
  if (input.grant_type !== "authorization_code") {
    throw oauthError(400, "unsupported_grant_type", "Only authorization_code grant_type is supported");
  }
  if (!input.code || !input.client_id || !input.redirect_uri || !input.code_verifier) {
    throw oauthError(400, "invalid_request", "Missing required token parameters");
  }

  const codeRecord = await OAuthCode.findByPk(sha256Hex(input.code));
  if (!codeRecord || codeRecord.used || codeRecord.expiresAt.getTime() < Date.now()) {
    throw oauthError(400, "invalid_grant", "Authorization code is invalid or expired");
  }
  if (codeRecord.clientId !== input.client_id || codeRecord.redirectUri !== input.redirect_uri) {
    throw oauthError(400, "invalid_grant", "Authorization code does not match client or redirect_uri");
  }

  const computedChallenge = sha256Base64Url(input.code_verifier);
  const expectedBuf = Buffer.from(codeRecord.codeChallenge);
  const actualBuf = Buffer.from(computedChallenge);
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    throw oauthError(400, "invalid_grant", "PKCE code_verifier verification failed");
  }

  await codeRecord.update({ used: true });

  const rawToken = `${OAUTH_TOKEN_PREFIX}${crypto.randomBytes(32).toString("base64url")}`;
  await OAuthToken.create({
    tokenHash: sha256Hex(rawToken),
    clientId: codeRecord.clientId,
    userId: codeRecord.userId,
    scope: codeRecord.scope,
    expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000),
    revoked: false
  });

  return {
    access_token: rawToken,
    token_type: "Bearer",
    expires_in: TOKEN_TTL_SECONDS,
    scope: codeRecord.scope
  };
}

export async function resolveOAuthTokenUserId(rawToken: string): Promise<string | null> {
  if (!rawToken.startsWith(OAUTH_TOKEN_PREFIX)) {
    return null;
  }

  const record = await OAuthToken.findByPk(sha256Hex(rawToken));
  if (!record || record.revoked || record.expiresAt.getTime() < Date.now()) {
    return null;
  }

  return record.userId;
}

import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { env } from "../../config/env";
import { authenticateJwt } from "../auth/authenticate";
import {
  createAuthorizationCode,
  exchangeCodeForToken,
  getOAuthClientForConsent,
  registerOAuthClient
} from "./oauth.service";

function getPublicApiUrl(request: FastifyRequest): string {
  if (env.PUBLIC_API_URL) {
    return env.PUBLIC_API_URL.replace(/\/+$/, "");
  }
  const proto = (request.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() || request.protocol;
  const host = (request.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() || request.headers.host || `localhost:${env.PORT}`;
  return `${proto}://${host}`;
}

function sendOAuthError(reply: FastifyReply, err: unknown) {
  const e = err as { statusCode?: number; oauthError?: string; oauthErrorDescription?: string; message?: string };
  if (e?.oauthError) {
    return reply.code(e.statusCode ?? 400).send({
      error: e.oauthError,
      error_description: e.oauthErrorDescription ?? e.message ?? "OAuth error"
    });
  }
  throw err;
}

export async function registerOAuthRoutes(app: FastifyInstance) {
  // RFC 8414 Authorization Server Metadata (discovered by ChatGPT & Claude MCP clients)
  app.get("/.well-known/oauth-authorization-server", async (request) => {
    const apiBase = getPublicApiUrl(request);
    const frontendBase = env.FRONTEND_URL.replace(/\/+$/, "");
    return {
      issuer: apiBase,
      authorization_endpoint: `${frontendBase}/oauth/authorize`,//2
      token_endpoint: `${apiBase}/oauth/token`,
      registration_endpoint: `${apiBase}/oauth/register`,//1
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["mcp:tools"]
    };
  });

  // RFC 7591 Dynamic Client Registration
  app.post("/oauth/register", async (request, reply) => {
    try {
      const body = (request.body ?? {}) as { client_name?: string; redirect_uris?: string[] };
      const client = await registerOAuthClient(body);
      return reply.code(201).send(client);
    } catch (err) {
      return sendOAuthError(reply, err);
    }
  });

  // Used by the Angular /oauth/authorize consent screen to validate client_id + redirect_uri
  app.get("/oauth/client-info", async (request, reply) => {
    try {
      const query = request.query as { client_id?: string; redirect_uri?: string };
      if (!query.client_id || !query.redirect_uri) {
        return reply.code(400).send({
          error: "invalid_request",
          error_description: "client_id and redirect_uri are required"
        });
      }
      const info = await getOAuthClientForConsent(query.client_id, query.redirect_uri);
      return reply.send(info);
    } catch (err) {
      return sendOAuthError(reply, err);
    }
  });

  // Called by the Angular consent screen after the logged-in user clicks "Allow"
  app.post("/oauth/approve", { preHandler: [authenticateJwt] }, async (request, reply) => {
    try {
      const body = (request.body ?? {}) as {
        clientId?: string;
        redirectUri?: string;
        codeChallenge?: string;
        codeChallengeMethod?: string;
        scope?: string;
        state?: string;
      };
      if (!body.clientId || !body.redirectUri || !body.codeChallenge) {
        return reply.code(400).send({
          error: "invalid_request",
          error_description: "clientId, redirectUri, and codeChallenge are required"
        });
      }
      const result = await createAuthorizationCode({
        userId: request.user.userId,
        clientId: body.clientId,
        redirectUri: body.redirectUri,
        codeChallenge: body.codeChallenge,
        codeChallengeMethod: body.codeChallengeMethod,
        scope: body.scope,
        state: body.state
      });
      return reply.send(result);
    } catch (err) {
      return sendOAuthError(reply, err);
    }
  });

  // RFC 6749 Token Endpoint (accepts both form-urlencoded and JSON)
  app.post("/oauth/token", async (request, reply) => {
    try {
      const body = (request.body ?? {}) as {
        grant_type?: string;
        code?: string;
        client_id?: string;
        redirect_uri?: string;
        code_verifier?: string;
      };
      const result = await exchangeCodeForToken(body);
      return reply.header("Cache-Control", "no-store").send(result);
    } catch (err) {
      return sendOAuthError(reply, err);
    }
  });
}

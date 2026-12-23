import { FastifyReply, FastifyRequest } from "fastify";
import { API_KEY_PREFIX, resolveApiKeyUserId } from "./auth.service";
import { OAUTH_TOKEN_PREFIX, resolveOAuthTokenUserId } from "../oauth/oauth.service";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: {
      userId: string;
    };
    user: {
      userId: string;
    }
  }
}

function unauthorized() {
  return Object.assign(new Error("Unauthorized"), { statusCode: 401 });
}

/** Accepts either a JWT (browser sessions) or an `sn_` API key (MCP and other clients). */
export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : undefined;

  if (token?.startsWith(OAUTH_TOKEN_PREFIX)) {
    const userId = await resolveOAuthTokenUserId(token);

    if (!userId) {
      throw unauthorized();
    }

    request.user = { userId };
    return;
  }

  if (token?.startsWith(API_KEY_PREFIX)) {
    const userId = await resolveApiKeyUserId(token);

    if (!userId) {
      throw unauthorized();
    }

    request.user = { userId };
    return;
  }

  return authenticateJwt(request, reply);
}

/** JWT-only authentication, used for routes that must not accept API keys. */
export async function authenticateJwt(request: FastifyRequest, _reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    throw unauthorized();
  }
}

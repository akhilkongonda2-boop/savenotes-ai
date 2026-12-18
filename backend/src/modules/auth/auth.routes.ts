import { RouteDefinition } from "../../utils/register-routes";
import { authenticateJwt } from "./authenticate";
import {
  createApiKey,
  listApiKeys,
  login,
  register,
  revokeApiKey
} from "./auth.controller";
import {
  ApiKeyParamsSchema,
  CreateApiKeyBodySchema,
  CreateApiKeyResponseSchema,
  DeleteApiKeyResponseSchema,
  ErrorResponseSchema,
  ListApiKeysResponseSchema,
  LoginBodySchema,
  LoginResponseSchema,
  RegisterBodySchema,
  RegisterResponseSchema
} from "./auth.schema";

export const authRoutes: Record<string, RouteDefinition> = {
  register: {
    method: "POST",
    url: "/auth/register",
    function: register,
    middlewares: [],
    schema: {
      body: RegisterBodySchema,
      response: {
        201: RegisterResponseSchema,
        400: ErrorResponseSchema
      }
    }
  },

  login: {
    method: "POST",
    url: "/auth/login",
    function: login,
    middlewares: [],
    schema: {
      body: LoginBodySchema,
      response: {
        200: LoginResponseSchema,
        400: ErrorResponseSchema
      }
    }
  },

  // API key management is JWT-only, so a leaked API key cannot mint more keys.
  createApiKey: {
    method: "POST",
    url: "/auth/api-keys",
    function: createApiKey,
    middlewares: [authenticateJwt],
    schema: {
      body: CreateApiKeyBodySchema,
      response: {
        201: CreateApiKeyResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },

  listApiKeys: {
    method: "GET",
    url: "/auth/api-keys",
    function: listApiKeys,
    middlewares: [authenticateJwt],
    schema: {
      response: {
        200: ListApiKeysResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },

  revokeApiKey: {
    method: "DELETE",
    url: "/auth/api-keys/:id",
    function: revokeApiKey,
    middlewares: [authenticateJwt],
    schema: {
      params: ApiKeyParamsSchema,
      response: {
        200: DeleteApiKeyResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  }
};

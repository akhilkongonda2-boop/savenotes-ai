import { RouteDefinition } from "../../utils/register-routes";
import { login, register } from "./auth.controller";
import {
  ErrorResponseSchema,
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
  }
};

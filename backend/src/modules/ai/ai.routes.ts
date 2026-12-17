import { RouteDefinition } from "../../utils/register-routes";
import { authenticate } from "../auth/authenticate";
import { ErrorResponseSchema } from "../auth/auth.schema";
import { ask } from "./ai.controller";
import { AskBodySchema, AskResponseSchema } from "./ai.schema";

export const aiRoutes: Record<string, RouteDefinition> = {
  ask: {
    method: "POST",
    url: "/ai/ask",
    function: ask,
    middlewares: [authenticate],
    schema: {
      body: AskBodySchema,
      response: {
        200: AskResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema
      }
    }
  }
};

import { RouteDefinition } from "../../utils/register-routes";
import { ErrorResponseSchema } from "../auth/auth.schema";
import { AskResponseSchema } from "../ai/ai.schema";
import { demoAsk } from "./demo.controller";
import { DemoAskBodySchema } from "./demo.schema";

// Public route: no authenticate middleware. It only searches the demo account's notes.
export const demoRoutes: Record<string, RouteDefinition> = {
  demoAsk: {
    method: "POST",
    url: "/demo/ask",
    function: demoAsk,
    schema: {
      body: DemoAskBodySchema,
      response: {
        200: AskResponseSchema,
        400: ErrorResponseSchema,
        429: ErrorResponseSchema,
        503: ErrorResponseSchema
      }
    }
  }
};

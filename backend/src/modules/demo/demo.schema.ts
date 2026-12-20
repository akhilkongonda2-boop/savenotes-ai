import { Static, Type } from "@sinclair/typebox";

// Shorter than the signed-in Ask limit (2000) to keep public traffic cheap.
export const DemoAskBodySchema = Type.Object({
  query: Type.String({ minLength: 1, maxLength: 300 })
});

export type DemoAskBody = Static<typeof DemoAskBodySchema>;

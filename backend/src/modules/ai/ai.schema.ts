import { Static, Type } from "@sinclair/typebox";

export const AskBodySchema = Type.Object({
  query: Type.String({ minLength: 1, maxLength: 2000 }),
  noteId: Type.Optional(Type.String({ format: "uuid" }))
});

// One entry per excerpt the answer cites. `text` is the full chunk the model read.
export const AskCitationSchema = Type.Object({
  label: Type.Integer(),
  noteId: Type.String(),
  noteTitle: Type.String(),
  chunkIndex: Type.Integer(),
  pageNumber: Type.Union([Type.Integer(), Type.Null()]),
  text: Type.String(),
  similarity: Type.Number()
});

export const AskResponseSchema = Type.Object({
  answer: Type.String(),
  citations: Type.Array(AskCitationSchema)
});

export type AskBody = Static<typeof AskBodySchema>;
export type AskCitation = Static<typeof AskCitationSchema>;
export type AskResponse = Static<typeof AskResponseSchema>;

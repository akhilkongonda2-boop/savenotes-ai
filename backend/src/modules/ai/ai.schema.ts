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

export const AnswerStatusSchema = Type.Union([
  Type.Literal("answered"),
  Type.Literal("partial"),
  Type.Literal("not_found")
]);

export const AskResponseSchema = Type.Object({
  status: AnswerStatusSchema,
  answer: Type.String(),
  missing: Type.Union([Type.String(), Type.Null()]),
  citations: Type.Array(AskCitationSchema)
});

// Retrieval-only search used by MCP clients: ranked chunks, no LLM answer.
export const SearchNotesBodySchema = Type.Object({
  query: Type.String({ minLength: 1, maxLength: 2000 }),
  noteId: Type.Optional(Type.String({ format: "uuid" })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 8, default: 5 }))
});

export const SearchResultSchema = Type.Object({
  rank: Type.Integer(),
  noteId: Type.String(),
  noteTitle: Type.String(),
  chunkIndex: Type.Integer(),
  pageNumber: Type.Union([Type.Integer(), Type.Null()]),
  text: Type.String(),
  similarity: Type.Number()
});

export const SearchNotesResponseSchema = Type.Object({
  results: Type.Array(SearchResultSchema)
});

export const ChatSessionSchema = Type.Object({
  id: Type.String({ format: "uuid" }),
  title: Type.String(),
  noteId: Type.Union([Type.String({ format: "uuid" }), Type.Null()]),
  noteTitle: Type.Union([Type.String(), Type.Null()]),
  createdAt: Type.String({ format: "date-time" }),
  updatedAt: Type.String({ format: "date-time" })
});

export const ChatSourceTypeSchema = Type.Union([
  Type.Literal("notes"),
  Type.Literal("general")
]);

export const ChatMessageSchema = Type.Object({
  id: Type.String({ format: "uuid" }),
  sessionId: Type.String({ format: "uuid" }),
  role: Type.Union([Type.Literal("user"), Type.Literal("assistant")]),
  content: Type.String(),
  citations: Type.Array(AskCitationSchema),
  status: Type.Union([AnswerStatusSchema, Type.Null()]),
  missing: Type.Union([Type.String(), Type.Null()]),
  sourceType: ChatSourceTypeSchema,
  createdAt: Type.String({ format: "date-time" })
});

export const ChatParamsSchema = Type.Object({
  id: Type.String({ format: "uuid" })
});

export const CreateChatBodySchema = Type.Object({
  title: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
  noteId: Type.Optional(Type.Union([Type.String({ format: "uuid" }), Type.Null()]))
});

export const RenameChatBodySchema = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 200 })
});

export const ListChatsResponseSchema = Type.Object({
  chats: Type.Array(ChatSessionSchema)
});

export const ChatResponseSchema = Type.Object({
  chat: ChatSessionSchema
});

export const GetChatResponseSchema = Type.Object({
  chat: ChatSessionSchema,
  messages: Type.Array(ChatMessageSchema)
});

export const SendChatMessageResponseSchema = Type.Object({
  chat: ChatSessionSchema,
  userMessage: ChatMessageSchema,
  assistantMessage: ChatMessageSchema
});

export const DeleteChatResponseSchema = Type.Object({
  success: Type.Boolean()
});

export const ExpandModeSchema = Type.Union([
  Type.Literal("simple"),
  Type.Literal("examples"),
  Type.Literal("detail")
]);

export const ExpandChatBodySchema = Type.Object({
  messageId: Type.String({ format: "uuid" }),
  mode: ExpandModeSchema
});

export const ExpandChatResponseSchema = Type.Object({
  chat: ChatSessionSchema,
  assistantMessage: ChatMessageSchema
});

export type AnswerStatus = Static<typeof AnswerStatusSchema>;
export type ChatSourceType = Static<typeof ChatSourceTypeSchema>;
export type ExpandMode = Static<typeof ExpandModeSchema>;
export type ExpandChatBody = Static<typeof ExpandChatBodySchema>;
export type AskBody = Static<typeof AskBodySchema>;
export type AskCitation = Static<typeof AskCitationSchema>;
export type AskResponse = Static<typeof AskResponseSchema>;
export type SearchNotesBody = Static<typeof SearchNotesBodySchema>;
export type SearchResult = Static<typeof SearchResultSchema>;
export type SearchNotesResponse = Static<typeof SearchNotesResponseSchema>;
export type ChatSessionDto = Static<typeof ChatSessionSchema>;
export type ChatMessageDto = Static<typeof ChatMessageSchema>;
export type ChatParams = Static<typeof ChatParamsSchema>;
export type CreateChatBody = Static<typeof CreateChatBodySchema>;
export type RenameChatBody = Static<typeof RenameChatBodySchema>;

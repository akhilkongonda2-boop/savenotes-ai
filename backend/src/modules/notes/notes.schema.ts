import type { Static } from "@sinclair/typebox";
import { Type } from "@sinclair/typebox";

const ContentTypeSchema = Type.Union([
  Type.Literal("text"),
  Type.Literal("markdown"),
  Type.Literal("code_snippet"),
  Type.Literal("document")
]);

export const CreateNoteBodySchema = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 255 }),
  content: Type.String(),
  contentType: Type.Optional(ContentTypeSchema),
  tags: Type.Optional(Type.Array(Type.String({ minLength: 1 })))
});

export const UpdateNoteBodySchema = Type.Object(
  {
    title: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    content: Type.Optional(Type.String()),
    contentType: Type.Optional(ContentTypeSchema),
    tags: Type.Optional(Type.Array(Type.String({ minLength: 1 })))
  },
  { minProperties: 1 }
);

export const NoteParamsSchema = Type.Object({
  id: Type.String({ format: "uuid" })
});

export const NoteDocumentSchema = Type.Object({
  id: Type.String(),
  originalFilename: Type.String(),
  mimeType: Type.String(),
  fileSize: Type.Union([Type.Integer(), Type.String()]),
  pageCount: Type.Union([Type.Integer(), Type.Null()]),
  extractionStatus: Type.String()
});

export const NoteSchema = Type.Object({
  id: Type.String(),
  title: Type.String(),
  content: Type.String(),
  contentType: ContentTypeSchema,
  indexingStatus: Type.String(),
  tags: Type.Array(Type.String()),
  documents: Type.Optional(Type.Array(NoteDocumentSchema)),
  createdAt: Type.String({ format: "date-time" }),
  updatedAt: Type.String({ format: "date-time" })
});

export const ListNotesQuerySchema = Type.Object({
  page: Type.Optional(Type.Integer({ minimum: 1, default: 1 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })),
  q: Type.Optional(Type.String({ maxLength: 200 })),
  contentType: Type.Optional(ContentTypeSchema)
});

export const PaginationMetaSchema = Type.Object({
  page: Type.Integer(),
  limit: Type.Integer(),
  total: Type.Integer(),
  totalPages: Type.Integer(),
  hasMore: Type.Boolean()
});

export const NoteResponseSchema = Type.Object({ note: NoteSchema });
export const NotesListResponseSchema = Type.Object({
  notes: Type.Array(NoteSchema),
  pagination: PaginationMetaSchema
});
export const DeleteNoteResponseSchema = Type.Object({ success: Type.Boolean() });

export const BulkDeleteNotesBodySchema = Type.Object({
  ids: Type.Array(Type.String({ format: "uuid" }), { minItems: 1, maxItems: 100 })
});

export const BulkDeleteNotesResponseSchema = Type.Object({
  success: Type.Boolean(),
  deletedCount: Type.Integer()
});

export const StarterNotesResponseSchema = Type.Object({
  notes: Type.Array(NoteSchema),
  createdCount: Type.Integer()
});

export type CreateNoteBody = Static<typeof CreateNoteBodySchema>;
export type UpdateNoteBody = Static<typeof UpdateNoteBodySchema>;
export type NoteParams = Static<typeof NoteParamsSchema>;
export type ListNotesQuery = Static<typeof ListNotesQuerySchema>;
export type BulkDeleteNotesBody = Static<typeof BulkDeleteNotesBodySchema>;

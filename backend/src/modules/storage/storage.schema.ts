import type { Static } from "@sinclair/typebox";
import { Type } from "@sinclair/typebox";
import { NoteSchema } from "../notes/notes.schema";

const AllowedMimeTypeSchema = Type.Union([
  Type.Literal("application/pdf"),
  Type.Literal("text/plain")
]);

export const PresignUploadBodySchema = Type.Object({
  fileName: Type.String({ minLength: 1, maxLength: 255 }),
  mimeType: AllowedMimeTypeSchema,
  fileSize: Type.Integer({ minimum: 1 })
});

export const PresignUploadResponseSchema = Type.Object({
  url: Type.String(),
  key: Type.String(),
  expiresIn: Type.Integer()
});

export const CompleteUploadBodySchema = Type.Object({
  key: Type.String({ minLength: 1, maxLength: 512 }),
  fileName: Type.String({ minLength: 1, maxLength: 255 }),
  mimeType: AllowedMimeTypeSchema,
  title: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
  tags: Type.Optional(Type.Array(Type.String({ minLength: 1 })))
});

export const DocumentSchema = Type.Object({
  id: Type.String(),
  noteId: Type.String(),
  originalFilename: Type.String(),
  storageKey: Type.String(),
  mimeType: Type.String(),
  fileSize: Type.Integer(),
  pageCount: Type.Union([Type.Integer(), Type.Null()]),
  checksum: Type.Union([Type.String(), Type.Null()]),
  extractionStatus: Type.String(),
  createdAt: Type.String({ format: "date-time" })
});

export const CompleteUploadResponseSchema = Type.Object({
  note: NoteSchema,
  document: DocumentSchema
});

export const DocumentParamsSchema = Type.Object({
  id: Type.String({ format: "uuid" })
});

export const DownloadUrlResponseSchema = Type.Object({
  url: Type.String(),
  expiresIn: Type.Integer()
});

export type PresignUploadBody = Static<typeof PresignUploadBodySchema>;
export type CompleteUploadBody = Static<typeof CompleteUploadBodySchema>;
export type DocumentParams = Static<typeof DocumentParamsSchema>;

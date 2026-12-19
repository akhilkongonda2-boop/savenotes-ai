import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Document, Note } from "../../db/models";
import { sequelize } from "../../db/sequelize";
import { httpError } from "../../utils/http-error";
import { enqueueIndexingJob } from "../indexing/indexing-jobs";
import { getBucketName, getS3Client } from "./storage.client";
import { CompleteUploadBody } from "./storage.schema";

const UPLOAD_URL_EXPIRES_IN = 300; // 5 minutes
const DOWNLOAD_URL_EXPIRES_IN = 300; // 5 minutes

export const ALLOWED_MIME_TYPES = ["application/pdf", "text/plain"] as const;
export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

const MAX_BYTES_BY_MIME: Record<AllowedMimeType, number> = {
  "application/pdf": 15 * 1024 * 1024, // 15 MB
  "text/plain": 2 * 1024 * 1024 // 2 MB
};

function sanitizeFilename(fileName: string): string {
  const base = path.basename(fileName).trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-");
  return cleaned || "document";
}

function validateFileConstraints(mimeType: string, fileSize: number): asserts mimeType is AllowedMimeType {
  if (!ALLOWED_MIME_TYPES.includes(mimeType as AllowedMimeType)) {
    throw httpError("Only PDF (.pdf) and plain text (.txt) files are supported", 400);
  }

  const maxBytes = MAX_BYTES_BY_MIME[mimeType as AllowedMimeType];
  if (fileSize <= 0 || fileSize > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw httpError(`File size must be between 1 byte and ${maxMb} MB`, 400);
  }
}

export async function generateUploadUrl(
  userId: string,
  fileName: string,
  mimeType: string,
  fileSize: number
) {
  validateFileConstraints(mimeType, fileSize);

  const safeName = sanitizeFilename(fileName);
  const key = `documents/${userId}/${randomUUID()}-${safeName}`;

  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ContentType: mimeType
  });

  const url = await getSignedUrl(getS3Client(), command, {
    expiresIn: UPLOAD_URL_EXPIRES_IN
  });

  return {
    url,
    key,
    expiresIn: UPLOAD_URL_EXPIRES_IN
  };
}

export async function headObject(key: string) {
  try {
    const res = await getS3Client().send(
      new HeadObjectCommand({
        Bucket: getBucketName(),
        Key: key
      })
    );

    return {
      contentLength: res.ContentLength ?? 0,
      contentType: res.ContentType ?? null,
      eTag: res.ETag ? res.ETag.replace(/^"|"$/g, "") : null
    };
  } catch (error: unknown) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    if (status === 404) {
      throw httpError("Uploaded file not found in storage", 404);
    }
    throw error;
  }
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  const res = await getS3Client().send(
    new GetObjectCommand({
      Bucket: getBucketName(),
      Key: key
    })
  );

  if (!res.Body) {
    throw httpError("File body is empty", 404);
  }

  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export type DocumentDisposition = "attachment" | "inline";

export async function generateDownloadUrl(
  key: string,
  originalFilename: string,
  disposition: DocumentDisposition = "attachment"
) {
  const safeName = sanitizeFilename(originalFilename);
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    // "inline" lets the browser render the file (used by the in-app viewer);
    // "attachment" forces a download (used by the Download button).
    ResponseContentDisposition: `${disposition}; filename="${safeName}"`
  });

  const url = await getSignedUrl(getS3Client(), command, {
    expiresIn: DOWNLOAD_URL_EXPIRES_IN
  });

  return {
    url,
    expiresIn: DOWNLOAD_URL_EXPIRES_IN
  };
}

export async function deleteObject(key: string): Promise<void> {
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: getBucketName(),
      Key: key
    })
  );
}

export async function completeDocumentUpload(userId: string, input: CompleteUploadBody) {
  const expectedPrefix = `documents/${userId}/`;
  if (!input.key.startsWith(expectedPrefix)) {
    throw httpError("Invalid storage key for this user", 403);
  }

  // Idempotency: if /complete is retried with the same key, return the existing note + document.
  const existingDocument = await Document.findOne({
    where: { storageKey: input.key },
    include: [
      {
        model: Note,
        as: "note",
        where: { userId }
      }
    ]
  });

  if (existingDocument) {
    const existingNote = existingDocument.get("note") as Note | undefined;
    if (existingNote) {
      return { note: existingNote, document: existingDocument };
    }
  }

  const meta = await headObject(input.key);
  validateFileConstraints(input.mimeType, meta.contentLength);

  const noteTitle =
    input.title?.trim() ||
    path.basename(input.fileName, path.extname(input.fileName)).trim() ||
    "Untitled document";

  return sequelize.transaction(async (transaction) => {
    const note = await Note.create(
      {
        userId,
        title: noteTitle,
        content: "",
        contentType: "document",
        tags: input.tags ?? [],
        indexingStatus: "pending"
      },
      { transaction }
    );

    const document = await Document.create(
      {
        noteId: note.id,
        originalFilename: path.basename(input.fileName).trim() || "document",
        storageKey: input.key,
        mimeType: input.mimeType,
        fileSize: meta.contentLength,
        checksum: meta.eTag,
        extractionStatus: "pending"
      },
      { transaction }
    );

    // Same transaction as the note, so the note is never saved without its indexing job.
    await enqueueIndexingJob(note.id, transaction);

    return { note, document };
  });
}

export async function getDocumentDownloadUrl(
  userId: string,
  documentId: string,
  disposition: DocumentDisposition = "attachment"
) {
  const doc = await Document.findOne({
    where: { id: documentId },
    include: [
      {
        model: Note,
        as: "note",
        where: { userId },
        attributes: ["id"]
      }
    ]
  });

  if (!doc) {
    throw httpError("Document not found", 404);
  }

  return generateDownloadUrl(doc.storageKey, doc.originalFilename, disposition);
}

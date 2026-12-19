import { Op } from "sequelize";
import { Document, Note } from "../../db/models";
import { sequelize } from "../../db/sequelize";
import { httpError } from "../../utils/http-error";
import { logger } from "../../utils/logger";
import { enqueueIndexingJob } from "../indexing/indexing-jobs";
import { deleteObject } from "../storage/storage.service";
import { CreateNoteBody, UpdateNoteBody } from "./notes.schema";

const DOCUMENT_INCLUDE = {
  model: Document,
  as: "documents",
  attributes: ["id", "originalFilename", "mimeType", "fileSize", "pageCount", "extractionStatus"]
};

// Always scoped by userId so one user can never read or change another user's notes.
async function findOwnedNote(userId: string, noteId: string) {
  const note = await Note.findOne({
    where: { id: noteId, userId },
    include: [DOCUMENT_INCLUDE]
  });

  if (!note) {
    throw httpError("Note not found", 404);
  }

  return note;
}

export async function createNote(userId: string, data: CreateNoteBody) {
  // Note and its indexing job are written together, so a note is never left unindexed.
  return sequelize.transaction(async (transaction) => {
    const note = await Note.create({ ...data, userId }, { transaction });
    await enqueueIndexingJob(note.id, transaction);

    return note;
  });
}

export async function listNotes(userId: string, page = 1, limit = 20) {
  const offset = (page - 1) * limit;
  const { rows: notes, count: total } = await Note.findAndCountAll({
    where: { userId },
    include: [DOCUMENT_INCLUDE],
    distinct: true,
    order: [["updatedAt", "DESC"]],
    limit,
    offset
  });

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    notes,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasMore: page < totalPages
    }
  };
}

export async function getNote(userId: string, noteId: string) {
  return findOwnedNote(userId, noteId);
}

export async function updateNote(userId: string, noteId: string, data: UpdateNoteBody) {
  const note = await findOwnedNote(userId, noteId);

  // Only a real change to what gets chunked makes the embeddings stale.
  // Sending the same content again, or changing only tags, does not re-index.
  const needsReindex =
    (data.content !== undefined && data.content !== note.content) ||
    (data.title !== undefined && data.title !== note.title) ||
    (data.contentType !== undefined && data.contentType !== note.contentType);

  await sequelize.transaction(async (transaction) => {
    // Lock order: job row first, then note row. The indexing worker uses the same order.
    if (needsReindex) {
      await enqueueIndexingJob(note.id, transaction);
    }

    await note.update(
      { ...data, ...(needsReindex ? { indexingStatus: "pending" as const } : {}) },
      { transaction }
    );
  });

  return note;
}

async function cleanupStorageObjects(storageKeys: string[]): Promise<void> {
  if (storageKeys.length === 0) {
    return;
  }

  const results = await Promise.allSettled(storageKeys.map((key) => deleteObject(key)));
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      logger.warn(
        { err: result.reason, storageKey: storageKeys[index] },
        "Failed to delete document object from storage after note deletion"
      );
    }
  });
}

export async function deleteNote(userId: string, noteId: string) {
  const note = await findOwnedNote(userId, noteId);
  const docs = await Document.findAll({
    where: { noteId: note.id },
    attributes: ["storageKey"]
  });

  await note.destroy();
  await cleanupStorageObjects(docs.map((doc) => doc.storageKey));
}

export async function deleteNotesBulk(userId: string, ids: string[]) {
  const uniqueIds = [...new Set(ids)];
  const ownedNotes = await Note.findAll({
    where: {
      id: { [Op.in]: uniqueIds },
      userId
    },
    attributes: ["id"]
  });

  const ownedIds = ownedNotes.map((note) => note.id);
  if (ownedIds.length === 0) {
    return 0;
  }

  const docs = await Document.findAll({
    where: { noteId: { [Op.in]: ownedIds } },
    attributes: ["storageKey"]
  });

  const deletedCount = await Note.destroy({
    where: {
      id: { [Op.in]: ownedIds },
      userId
    }
  });

  await cleanupStorageObjects(docs.map((doc) => doc.storageKey));
  return deletedCount;
}

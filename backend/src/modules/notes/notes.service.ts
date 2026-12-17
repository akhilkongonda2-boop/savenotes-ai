import { Op } from "sequelize";
import { Note } from "../../db/models";
import { sequelize } from "../../db/sequelize";
import { httpError } from "../../utils/http-error";
import { enqueueIndexingJob } from "../indexing/indexing-jobs";
import { CreateNoteBody, UpdateNoteBody } from "./notes.schema";

// Always scoped by userId so one user can never read or change another user's notes.
async function findOwnedNote(userId: string, noteId: string) {
  const note = await Note.findOne({ where: { id: noteId, userId } });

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

export async function deleteNote(userId: string, noteId: string) {
  const note = await findOwnedNote(userId, noteId);
  await note.destroy();
}

export async function deleteNotesBulk(userId: string, ids: string[]) {
  const uniqueIds = [...new Set(ids)];
  const deletedCount = await Note.destroy({
    where: {
      id: { [Op.in]: uniqueIds },
      userId
    }
  });

  return deletedCount;
}

import { Op, WhereOptions } from "sequelize";
import { Document, Note } from "../../db/models";
import { sequelize } from "../../db/sequelize";
import { httpError } from "../../utils/http-error";
import { logger } from "../../utils/logger";
import { enqueueIndexingJob } from "../indexing/indexing-jobs";
import { deleteObject } from "../storage/storage.service";
import { CreateNoteBody, ListNotesQuery, UpdateNoteBody } from "./notes.schema";

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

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

export async function listNotes(
  userId: string,
  page = 1,
  limit = 20,
  filters?: Pick<ListNotesQuery, "q" | "contentType">
) {
  const offset = (page - 1) * limit;
  const conditions: WhereOptions[] = [{ userId }];

  if (filters?.contentType) {
    conditions.push({ contentType: filters.contentType });
  }

  const searchTerm = filters?.q?.trim();
  if (searchTerm) {
    const pattern = `%${escapeLike(searchTerm)}%`;
    conditions.push({ title: { [Op.iLike]: pattern } });
  }

  const { rows: notes, count: total } = await Note.findAndCountAll({
    where: conditions.length === 1 ? conditions[0] : { [Op.and]: conditions },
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

const STARTER_NOTES: CreateNoteBody[] = [
  {
    title: "Welcome to SaveNotes AI",
    contentType: "markdown",
    tags: ["getting-started", "savenotes"],
    content: [
      "# Welcome to SaveNotes AI",
      "",
      "SaveNotes AI turns your notes, code snippets, and PDFs into a searchable knowledge base with verifiable citations.",
      "",
      "## Try these first",
      "- Wait a few seconds until the status dot turns green (**AI Ready**).",
      "- Open **Ask AI** and ask: *\"How does cache-aside work?\"* or *\"Which git command finds a bad commit?\"*",
      "- Click any `[1]` citation to jump straight to the exact passage or PDF page.",
      "- Open the **MCP** tab in the left rail to connect your notes directly to Cursor or Claude."
    ].join("\n")
  },
  {
    title: "Git & Debugging Cheatsheet",
    contentType: "markdown",
    tags: ["git", "debugging"],
    content: [
      "# Git & Debugging Cheatsheet",
      "",
      "## Finding a regression",
      "- `git bisect start` → mark a `bad` commit and a known `good` commit to binary-search the breaking change.",
      "- `git log -S \"symbolName\" --oneline` → find commits that added or removed a specific string.",
      "",
      "## Recovering lost work",
      "- `git reflog` → shows recent `HEAD` positions, even after a hard reset or deleted branch.",
      "- `git checkout -b rescue <hash>` → restore a commit from reflog onto a new branch.",
      "",
      "## Clean history",
      "- `git stash push -m \"wip\"` → temporarily set aside uncommitted changes with a label."
    ].join("\n")
  },
  {
    title: "System Design: Caching & Search Basics",
    contentType: "markdown",
    tags: ["system-design", "caching", "search"],
    content: [
      "# Caching & Search Basics",
      "",
      "## Cache-Aside Pattern",
      "1. Application checks the cache first.",
      "2. On a **cache miss**, it reads from the database, writes the result to the cache with a TTL, and returns it.",
      "3. On writes, invalidate or update the cached key so stale data does not linger.",
      "",
      "## Hybrid Search (Vector + BM25)",
      "- **Vector search** matches by semantic meaning (great for paraphrased questions).",
      "- **BM25 keyword search** matches exact terms, error codes, and identifiers.",
      "- **Reciprocal Rank Fusion (RRF)** combines both ranked lists so results found by either or both methods surface at the top."
    ].join("\n")
  }
];

export async function createStarterNotes(userId: string) {
  const starterTitles = STARTER_NOTES.map((n) => n.title);
  const existing = await Note.findAll({
    where: { userId, title: { [Op.in]: starterTitles } },
    attributes: ["title"]
  });
  const existingTitles = new Set(existing.map((n) => n.title));
  const toCreate = STARTER_NOTES.filter((n) => !existingTitles.has(n.title));

  if (toCreate.length === 0) {
    return { notes: [], createdCount: 0 };
  }

  const created = await sequelize.transaction(async (transaction) => {
    const results: Note[] = [];
    for (const item of toCreate) {
      const note = await Note.create({ ...item, userId }, { transaction });
      await enqueueIndexingJob(note.id, transaction);
      results.push(note);
    }
    return results;
  });

  return { notes: created, createdCount: created.length };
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

import { randomUUID } from "crypto";
import cron, { ScheduledTask } from "node-cron";
import { Op, QueryTypes } from "sequelize";
import { env } from "../../config/env";
import { Document, EmbeddingJob, Note, NoteChunk } from "../../db/models";
import { sequelize } from "../../db/sequelize";
import { logger } from "../../utils/logger";
import { ChunkInput, chunkNote, chunkPages } from "./chunker";
import { EmbeddingError, embedTexts } from "./embedding.client";
import { ExtractedPage, ExtractionError, extractDocumentText } from "../storage/document-extract";
import { getObjectBuffer } from "../storage/storage.service";
import { emitNoteIndexingStatus } from "../realtime/ws-hub";

// Six fields: seconds first, so this runs every 15 seconds.
const TICK_CRON = "*/15 * * * * *";
const JOBS_PER_TICK = 4;
// A job stuck in "processing" longer than this is assumed to belong to a crashed worker.
const STALE_LOCK_MINUTES = 10;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 30 * 60_000;

// One claimed job. `token` is the fencing token: only the worker holding the
// current token may write results or change the job's status.
interface Claim {
  jobId: string;
  noteId: string;
  userId: string;
  contentType: string;
  attempts: number;
  maxAttempts: number;
  token: string;
}

interface ClaimRow {
  id: string;
  note_id: string;
  attempts: number;
  max_attempts: number;
  processing_token: string;
}

// Turns a claim into the job's new state. Runs in one transaction:
//  1. Crashed jobs with no attempts left are marked failed.
//  2. Eligible jobs are claimed with SKIP LOCKED, so two ticks or two servers never take the same job.
// Lock order is always embedding_jobs first, then notes (same as notes.service.ts).
export interface ClaimResult {
  claims: Claim[];
  exhausted: { noteId: string; userId: string }[];
}

async function claimJobs(limit: number): Promise<ClaimResult> {
  return sequelize.transaction(async (transaction) => {
    const exhausted = await sequelize.query<{ id: string; user_id: string }>(
      `WITH exhausted AS (
         UPDATE embedding_jobs
         SET status = 'failed',
             last_error = 'Worker stopped before finishing and no attempts are left',
             locked_at = NULL,
             processing_token = NULL,
             updated_at = now()
         WHERE status = 'processing'
           AND locked_at < now() - interval '${STALE_LOCK_MINUTES} minutes'
           AND attempts >= max_attempts
         RETURNING note_id
       )
       UPDATE notes SET indexing_status = 'failed'
       WHERE id IN (SELECT note_id FROM exhausted)
       RETURNING id, user_id`,
      { type: QueryTypes.SELECT, transaction }
    );

    const rows = await sequelize.query<ClaimRow>(
      `UPDATE embedding_jobs
       SET status = 'processing',
           locked_at = now(),
           processing_token = gen_random_uuid(),
           attempts = attempts + 1,
           updated_at = now()
       WHERE id IN (
         SELECT id FROM embedding_jobs
         WHERE attempts < max_attempts
           AND (
             (status = 'pending' AND (next_retry_at IS NULL OR next_retry_at <= now()))
             OR (status = 'processing' AND locked_at < now() - interval '${STALE_LOCK_MINUTES} minutes')
           )
         ORDER BY created_at
         LIMIT :limit
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id, note_id, attempts, max_attempts, processing_token`,
      { replacements: { limit }, type: QueryTypes.SELECT, transaction }
    );

    let owners = new Map<string, { userId: string; contentType: string }>();

    if (rows.length > 0) {
      const noteIds = rows.map((row) => row.note_id);

      await Note.update(
        { indexingStatus: "processing" },
        { where: { id: noteIds }, transaction }
      );

      const notes = await Note.findAll({
        where: { id: noteIds },
        attributes: ["id", "userId", "contentType"],
        transaction
      });
      owners = new Map(
        notes.map((note) => [note.id, { userId: note.userId, contentType: note.contentType }])
      );
    }

    return {
      claims: rows.map((row) => ({
        jobId: row.id,
        noteId: row.note_id,
        userId: owners.get(row.note_id)?.userId ?? "",
        contentType: owners.get(row.note_id)?.contentType ?? "text",
        attempts: row.attempts,
        maxAttempts: row.max_attempts,
        token: row.processing_token
      })),
      exhausted: exhausted.map((row) => ({ noteId: row.id, userId: row.user_id }))
    };
  });
}

// pgvector accepts the text form "[0.1,0.2,...]".
function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

// Writes the chunks and their embeddings, but only if this worker still owns the job.
// Returns false (and writes nothing) when the note was edited while we were embedding.
async function saveIndex(claim: Claim, chunks: ChunkInput[], vectors: number[][]): Promise<boolean> {
  return sequelize.transaction(async (transaction) => {
    // Lock the job row and re-check the token. An edit clears the token, so a
    // stale worker stops here. The row lock also stops an edit from committing mid-write.
    const job = await EmbeddingJob.findOne({
      where: { id: claim.jobId, processingToken: claim.token },
      lock: transaction.LOCK.UPDATE,
      transaction
    });

    if (!job) {
      return false;
    }

    // Replace the old index. note_embeddings rows go away through ON DELETE CASCADE.
    await NoteChunk.destroy({ where: { noteId: claim.noteId }, transaction });

    if (chunks.length > 0) {
      const chunkIds = chunks.map(() => randomUUID());

      await NoteChunk.bulkCreate(
        chunks.map((chunk, i) => ({
          id: chunkIds[i],
          noteId: claim.noteId,
          chunkIndex: chunk.chunkIndex,
          chunkText: chunk.chunkText,
          tokenCount: chunk.tokenCount,
          pageNumber: chunk.pageNumber ?? null
        })),
        { transaction }
      );

      // Sequelize cannot write a vector column from a JS array, so insert with raw SQL in one statement.
      // Keys must match the snake_case column names in jsonb_to_recordset below.
      const embeddingRows = chunkIds.map((chunkId, i) => ({
        chunk_id: chunkId,
        embedding: toVectorLiteral(vectors[i]),
        model_name: env.AI_EMBEDDING_MODEL
      }));

      await sequelize.query(
        `INSERT INTO note_embeddings (id, chunk_id, embedding, model_name, created_at)
         SELECT gen_random_uuid(), r.chunk_id, CAST(r.embedding AS vector), r.model_name, now()
         FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS r(chunk_id uuid, embedding text, model_name text)`,
        { replacements: { rows: JSON.stringify(embeddingRows) }, type: QueryTypes.INSERT, transaction }
      );
    }

    await job.update(
      { status: "completed", processingToken: null, lockedAt: null, lastError: null },
      { transaction }
    );

    await Note.update(
      { indexingStatus: "completed" },
      { where: { id: claim.noteId }, transaction }
    );

    return true;
  });
}

function backoffMs(attempts: number): number {
  return Math.min(BASE_BACKOFF_MS * 2 ** (attempts - 1), MAX_BACKOFF_MS);
}

// Applies a failure, but only if this worker still owns the job.
// If the token no longer matches, the note was edited, and the edit has already
// set the job to pending. In that case this function does not touch the job.
async function recordFailure(claim: Claim, error: unknown): Promise<void> {
  const retryable =
    error instanceof EmbeddingError || error instanceof ExtractionError ? error.retryable : true;
  const message = error instanceof Error ? error.message : String(error);

  const newStatus = await sequelize.transaction(async (transaction) => {
    const job = await EmbeddingJob.findOne({
      where: { id: claim.jobId, processingToken: claim.token },
      lock: transaction.LOCK.UPDATE,
      transaction
    });

    if (!job) {
      return null;
    }

    const canRetry = retryable && job.attempts < job.maxAttempts;

    if (canRetry) {
      await job.update(
        {
          status: "pending",
          nextRetryAt: new Date(Date.now() + backoffMs(job.attempts)),
          lockedAt: null,
          processingToken: null,
          lastError: message
        },
        { transaction }
      );

      await Note.update(
        { indexingStatus: "pending" },
        { where: { id: claim.noteId }, transaction }
      );
      // A completed extraction stays completed: the text is already saved and the next
      // attempt will skip the download.
      await Document.update(
        { extractionStatus: "pending" },
        {
          where: { noteId: claim.noteId, extractionStatus: { [Op.ne]: "completed" } },
          transaction
        }
      );
      return "pending" as const;
    }

    await job.update(
      { status: "failed", lockedAt: null, processingToken: null, lastError: message },
      { transaction }
    );

    await Note.update(
      { indexingStatus: "failed" },
      { where: { id: claim.noteId }, transaction }
    );
    await Document.update(
      { extractionStatus: "failed" },
      {
        where: { noteId: claim.noteId, extractionStatus: { [Op.ne]: "completed" } },
        transaction
      }
    );
    return "failed" as const;
  });

  // Emit after commit. A null result means an edit superseded this worker, so nothing is sent.
  if (newStatus) {
    emitNoteIndexingStatus(claim.userId, claim.noteId, newStatus);
  }
}

// Runs outside any transaction, because embedding calls can take a long time.
// Downloads a document from storage, extracts its text, and saves that text to the note.
// Returns { ok: false } if the note was edited meanwhile, in which case nothing is saved.
async function extractDocument(
  claim: Claim
): Promise<{ ok: boolean; pages: ExtractedPage[] | null }> {
  const doc = await Document.findOne({ where: { noteId: claim.noteId } });
  if (!doc) {
    throw new ExtractionError("Document record is missing");
  }

  // Extraction already finished on an earlier attempt, and its text is saved on the note.
  // Skip the download and go straight to chunking and embedding.
  if (doc.extractionStatus === "completed") {
    return { ok: true, pages: null };
  }

  await Document.update({ extractionStatus: "processing" }, { where: { id: doc.id } });

  const buffer = await getObjectBuffer(doc.storageKey);
  const { text, pageCount, pages } = await extractDocumentText(buffer, doc.mimeType);

  const saved = await sequelize.transaction(async (transaction) => {
    // Same fencing check as saveIndex: an edit clears the token, so a stale result is dropped.
    const job = await EmbeddingJob.findOne({
      where: { id: claim.jobId, processingToken: claim.token },
      lock: transaction.LOCK.UPDATE,
      transaction
    });

    if (!job) {
      return false;
    }

    await Note.update({ content: text }, { where: { id: claim.noteId }, transaction });
    await Document.update(
      { extractionStatus: "completed", pageCount },
      { where: { id: doc.id }, transaction }
    );

    return true;
  });

  return { ok: saved, pages: saved ? pages : null };
}

async function processClaim(claim: Claim): Promise<void> {
  try {
    let note = await Note.findByPk(claim.noteId);

    if (!note) {
      return;
    }

    let extractedPages: ExtractedPage[] | null = null;

    if (note.contentType === "document") {
      const extracted = await extractDocument(claim);

      if (!extracted.ok) {
        logger.info({ jobId: claim.jobId, noteId: claim.noteId }, "Note changed during extraction; discarded result");
        return;
      }

      extractedPages = extracted.pages;

      // Reload so chunking sees the extracted text, not the empty placeholder.
      note = await Note.findByPk(claim.noteId);
      if (!note) {
        return;
      }
    }

    const chunks = extractedPages
      ? await chunkPages(extractedPages, note.contentType)
      : await chunkNote(note.content, note.contentType);
    const title = note.title?.trim();
    const textsToEmbed = chunks.map((chunk) =>
      title ? `Note Title: ${title}\nContent: ${chunk.chunkText}` : chunk.chunkText
    );
    const vectors = textsToEmbed.length > 0 ? await embedTexts(textsToEmbed) : [];

    const saved = await saveIndex(claim, chunks, vectors);

    if (saved) {
      emitNoteIndexingStatus(claim.userId, claim.noteId, "completed");
      logger.info({ jobId: claim.jobId, noteId: claim.noteId, chunks: chunks.length }, "Note indexed");
    } else {
      logger.info({ jobId: claim.jobId, noteId: claim.noteId }, "Note changed during indexing; discarded result");
    }
  } catch (error) {
    logger.warn({ err: error, jobId: claim.jobId, noteId: claim.noteId }, "Indexing attempt failed");
    await recordFailure(claim, error);
  }
}

// One cron tick: claim a few jobs and process them in parallel.
export async function runIndexingTick(): Promise<number> {
  const { claims, exhausted } = await claimJobs(JOBS_PER_TICK);

  // Emit only after claimJobs has committed, so clients never see an uncommitted state.
  for (const note of exhausted) {
    emitNoteIndexingStatus(note.userId, note.noteId, "failed");
  }

  for (const claim of claims) {
    emitNoteIndexingStatus(claim.userId, claim.noteId, "processing");
  }

  const runClaim = (claim: Claim) =>
    processClaim(claim).catch((error) => {
      logger.error({ err: error, jobId: claim.jobId }, "Could not record indexing result");
    });

  // Text notes run in parallel. Documents run one at a time, so only one file is in memory at once.
  await Promise.all(claims.filter((claim) => claim.contentType !== "document").map(runClaim));

  for (const claim of claims.filter((claim) => claim.contentType === "document")) {
    await runClaim(claim);
  }

  return claims.length;
}

// Registers the indexing cron job. `noOverlap` makes node-cron skip a run while the
// previous one is still going, so slow embedding calls never stack up.
export function startIndexingWorker(): ScheduledTask {
  const task = cron.schedule(
    TICK_CRON,
    async () => {
      try {
        const claimed = await runIndexingTick();

        if (claimed > 0) {
          logger.debug({ claimed }, "Indexing tick finished");
        }
      } catch (error) {
        logger.error({ err: error }, "Indexing tick failed");
      }
    },
    { name: "indexing-worker", noOverlap: true }
  );

  logger.info({ schedule: TICK_CRON }, "Indexing cron started");

  return task;
}

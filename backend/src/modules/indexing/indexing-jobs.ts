import { Transaction } from "sequelize";
import { EmbeddingJob } from "../../db/models";

// Queues (or re-queues) the single indexing job for a note.
// - First time: inserts a pending job.
// - Already exists: resets it to pending. Clearing processingToken makes any worker
//   that is running right now fail its token check, so it discards its stale result.
// Must run inside the same transaction as the note write.
export async function enqueueIndexingJob(noteId: string, transaction: Transaction) {
  await EmbeddingJob.upsert(
    {
      noteId,
      status: "pending",
      attempts: 0,
      nextRetryAt: null,
      lockedAt: null,
      processingToken: null,
      lastError: null
    },
    { transaction, conflictFields: ["note_id"] }
  );
}

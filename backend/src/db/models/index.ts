import { ApiKey } from "./api-key.model";
import { Document } from "./document.model";
import { EmbeddingJob } from "./embedding-job.model";
import { NoteChunk } from "./note-chunk.model";
import { NoteEmbedding } from "./note-embedding.model";
import { Note } from "./note.model";
import { User } from "./user.model";

User.hasMany(Note, { foreignKey: "userId", as: "notes" });
Note.belongsTo(User, { foreignKey: "userId", as: "user" });

User.hasMany(ApiKey, { foreignKey: "userId", as: "apiKeys" });
ApiKey.belongsTo(User, { foreignKey: "userId", as: "user" });

Note.hasMany(Document, { foreignKey: "noteId", as: "documents" });
Document.belongsTo(Note, { foreignKey: "noteId", as: "note" });

Note.hasMany(NoteChunk, { foreignKey: "noteId", as: "chunks" });
NoteChunk.belongsTo(Note, { foreignKey: "noteId", as: "note" });

NoteChunk.hasOne(NoteEmbedding, { foreignKey: "chunkId", as: "embedding" });
NoteEmbedding.belongsTo(NoteChunk, { foreignKey: "chunkId", as: "chunk" });

Note.hasMany(EmbeddingJob, { foreignKey: "noteId", as: "embeddingJobs" });
EmbeddingJob.belongsTo(Note, { foreignKey: "noteId", as: "note" });

export { ApiKey, Document, EmbeddingJob, Note, NoteChunk, NoteEmbedding, User };

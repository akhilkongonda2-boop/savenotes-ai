# savenotes-ai

Notes API with AI search. Notes are split into chunks, each chunk is turned into a vector embedding, and the vectors are stored in Postgres (`pgvector`) for similarity search.

**Stack:** Fastify, Sequelize, PostgreSQL + `pgvector`, LangChain text splitter, an OpenAI-compatible embeddings endpoint (Gemini `gemini-embedding-001`, 1536 dims).

## Project layout

| Folder | What it is |
| --- | --- |
| `backend/` | Fastify API: auth, notes, documents, API keys, AI indexing and search, public demo, WebSocket status. |
| `frontend/` | Angular app: public landing page & live demo, login, notes workspace, Ask drawer, API keys page. |
| `mcp-server/` | MCP server (Streamable HTTP, `/mcp`) that exposes notes tools to Cursor and other MCP clients. |

## Authentication

There are two kinds of credentials:

- **Login token (JWT).** `POST /auth/login` returns a token valid for 1 hour. The web app sends it as `Authorization: Bearer <token>`. Key management (`/auth/api-keys`) only accepts this kind.
- **API key (`sn_...`).** Long-lived, created from the **API Keys** page in the web app or via `POST /auth/api-keys`. Each key belongs to one user. The server stores only its SHA-256 hash, so the raw key is shown once at creation. Keys can have an expiry (`expiresInDays`: 1–365, or omit for no expiry) and can be revoked with `DELETE /auth/api-keys/:id`.

Both are accepted on notes routes by `backend/src/modules/auth/authenticate.ts`. Expired and revoked keys return `401`.

## MCP server

`mcp-server/` lets Cursor (or any MCP client) call the notes tools: `list_notes`, `get_note`, `create_note`, `update_note`, `delete_note`, `ask_notes`.

- Each `/mcp` request forwards its `Authorization: Bearer sn_...` header to the backend, so each caller sees only their own notes.
- If a request has no header, the server falls back to `SAVENOTES_API_KEY` from `mcp-server/.env`. Use this only for local testing.
- `GET /health` returns `{"status":"ok"}` for cloud health checks.
- Binds to `127.0.0.1:3100` locally. When `PORT` is set (cloud hosts), it binds to `0.0.0.0` on that port.

Example Cursor `~/.cursor/mcp.json` entry (the **API Keys** page generates this for you):

```json
{
  "mcpServers": {
    "savenotes": {
      "type": "http",
      "url": "http://127.0.0.1:3100/mcp",
      "headers": { "Authorization": "Bearer sn_your_key_here" }
    }
  }
}
```

## Environment variables

| Service | Variable | Purpose |
| --- | --- | --- |
| backend | `DATABASE_URL` | Postgres connection string (SSL required). |
| backend | `JWT_SECRET` | Signs login tokens. At least 16 characters. |
| backend | `AI_API_KEY`, `AI_ENDPOINT`, `AI_EMBEDDING_MODEL` | Embeddings provider. |
| backend | `AI_CHAT_API_KEY`, `AI_CHAT_MODEL` | Ask AI answers. Optional. |
| backend | `AI_MIN_SIMILARITY` | Minimum similarity for Ask AI search results. Defaults to `0.55`. |
| backend | `B2_REGION`, `B2_ENDPOINT`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET_NAME` | Backblaze B2 storage for documents. Optional; document endpoints return 503 if missing. |
| backend | `PORT` | Defaults to `5000`. |
| mcp-server | `SAVENOTES_API_URL` | Backend base URL. Defaults to `http://localhost:5000`. |
| mcp-server | `SAVENOTES_API_KEY` | Local fallback key. Leave unset in production. |
| mcp-server | `PORT` / `MCP_PORT` | Port. Defaults to `3100` locally. |

Keep these in local `.env` files only. Both `.env` and `.env.*` are gitignored (except `.env.example`).

## Deployment

Deploy the three parts separately.

1. **Backend** (Render, Railway, or similar). Root directory `backend`. Build: `npm install --include=dev && npm run build`. Start: `npm run db:migrate && npm start`. Set the backend variables above in the host dashboard. Keep dev dependencies in the build step, since `tsc` and `sequelize-cli` are `devDependencies`.
2. **MCP server** (Render). Root directory `mcp-server`. Build: `npm install --include=dev && npm run build`. Start: `npm start`. Set `SAVENOTES_API_URL` to the deployed backend URL. Do not set `SAVENOTES_API_KEY`.
3. **Frontend** (Vercel). Root directory `frontend`. Output directory `dist/frontend/browser`. `vercel.json` rewrites all routes to `index.html`. Before building for production, set the real backend and MCP URLs in `frontend/src/environments/environment.prod.ts`.

---

## Database design

Six tables. Everything hangs off `users` -> `notes`. Deleting a user or a note cascades down to everything below it (`ON DELETE CASCADE`).

### Entity-relationship diagram

```mermaid
erDiagram
    USERS ||--o{ NOTES : "owns"
    NOTES ||--o{ DOCUMENTS : "has attachments"
    NOTES ||--o{ NOTE_CHUNKS : "is split into"
    NOTE_CHUNKS ||--o| NOTE_EMBEDDINGS : "has one vector"
    NOTES ||--o| EMBEDDING_JOBS : "has one indexing job"

    USERS {
        uuid id PK
        string email UK
        string password_hash
        timestamp created_at
        timestamp updated_at
    }

    NOTES {
        uuid id PK
        uuid user_id FK
        string title
        text content
        enum content_type "text | markdown | code_snippet | document"
        enum indexing_status "pending | processing | completed | failed"
        jsonb tags
        timestamp created_at
        timestamp updated_at
    }

    DOCUMENTS {
        uuid id PK
        uuid note_id FK
        string original_filename
        string storage_key
        string mime_type
        bigint file_size
        int page_count "nullable"
        string checksum "nullable"
        enum extraction_status "pending | processing | completed | failed"
        timestamp created_at
    }

    NOTE_CHUNKS {
        uuid id PK
        uuid note_id FK
        int chunk_index "unique with note_id"
        text chunk_text
        int token_count
        int page_number "nullable"
        timestamp created_at
    }

    NOTE_EMBEDDINGS {
        uuid id PK
        uuid chunk_id FK, UK
        vector_1536 embedding "HNSW cosine index"
        string model_name
        timestamp created_at
    }

    EMBEDDING_JOBS {
        uuid id PK
        uuid note_id FK, UK
        enum status "pending | processing | completed | failed"
        int attempts
        int max_attempts "default 3"
        timestamp next_retry_at "nullable"
        timestamp locked_at "nullable"
        uuid processing_token "nullable"
        text last_error "nullable"
        timestamp created_at
        timestamp updated_at
    }
```

### Relationships

| Parent | Child | Cardinality | FK column | Notes |
| --- | --- | --- | --- | --- |
| `users` | `notes` | 1 : many | `notes.user_id` | Every note query is scoped by `user_id`. |
| `notes` | `documents` | 1 : many | `documents.note_id` | Uploaded files attached to a note. Not wired into the API yet. |
| `notes` | `note_chunks` | 1 : many | `note_chunks.note_id` | `(note_id, chunk_index)` is unique. |
| `note_chunks` | `note_embeddings` | 1 : 1 | `note_embeddings.chunk_id` (unique) | One vector per chunk. |
| `notes` | `embedding_jobs` | 1 : 1 | `embedding_jobs.note_id` (unique) | One job row per note. Edits re-queue the same row. |

Sequelize associations are declared in `backend/src/db/models/index.ts`.

### Class diagram (Sequelize models)

```mermaid
classDiagram
    class User {
        +UUID id
        +string email
        +string passwordHash
    }
    class Note {
        +UUID id
        +UUID userId
        +string title
        +string content
        +ContentType contentType
        +JobStatus indexingStatus
        +string[] tags
    }
    class Document {
        +UUID id
        +UUID noteId
        +string originalFilename
        +string storageKey
        +string mimeType
        +bigint fileSize
        +JobStatus extractionStatus
    }
    class NoteChunk {
        +UUID id
        +UUID noteId
        +int chunkIndex
        +string chunkText
        +int tokenCount
        +int pageNumber
    }
    class NoteEmbedding {
        +UUID id
        +UUID chunkId
        +vector embedding
        +string modelName
    }
    class EmbeddingJob {
        +UUID id
        +UUID noteId
        +JobStatus status
        +int attempts
        +int maxAttempts
        +Date nextRetryAt
        +Date lockedAt
        +UUID processingToken
        +string lastError
    }

    User "1" --> "*" Note : notes
    Note "1" --> "*" Document : documents
    Note "1" --> "*" NoteChunk : chunks
    NoteChunk "1" --> "0..1" NoteEmbedding : embedding
    Note "1" --> "0..1" EmbeddingJob : embeddingJobs
```

### Indexes

| Table | Index | Purpose |
| --- | --- | --- |
| `notes` | `user_id` | List a user's notes. |
| `documents` | `note_id` | Find attachments of a note. |
| `note_chunks` | `(note_id, chunk_index)` unique | Keeps chunk order stable, no duplicates. |
| `note_embeddings` | `chunk_id` unique | One vector per chunk. |
| `note_embeddings` | HNSW on `embedding` (`vector_cosine_ops`) | Fast cosine similarity search. |
| `embedding_jobs` | `note_id` unique | One job per note, enables upsert. |
| `embedding_jobs` | `status` | Worker finds pending jobs quickly. |

---

## How the tables are used (indexing pipeline)

### Write path (already built)

```mermaid
sequenceDiagram
    participant C as Client
    participant API as notes.service
    participant DB as Postgres

    C->>API: POST /notes or PATCH /notes/:id
    API->>DB: BEGIN
    API->>DB: INSERT/UPDATE notes
    API->>DB: UPSERT embedding_jobs (status=pending, attempts=0, processing_token=NULL)
    API->>DB: COMMIT
    API-->>C: note
```

- The note and its job are written in one transaction, so a note is never saved without a job.
- On update, the job is only re-queued if `title`, `content`, or `contentType` actually changed. Tag-only edits do not re-index.
- Clearing `processing_token` on re-queue makes any worker running right now fail its token check, so it throws away its stale result.

### Worker path (cron, built)

```mermaid
flowchart TD
    A[Cron tick] --> B["Claim job: status=pending and next_retry_at null or past<br/>set status=processing, locked_at=now, processing_token=uuid"]
    B -->|none found| Z[Done]
    B --> C[Load note]
    C --> D["chunkNote: ~400 token chunks, 50 overlap"]
    D --> E["embedTexts: batches of 50, 1536 dims, normalized"]
    E --> F{"processing_token still matches?"}
    F -->|no: note was edited| X[Discard result]
    F -->|yes| G["Transaction: delete old note_chunks,<br/>insert note_chunks + note_embeddings"]
    G --> H["embedding_jobs.status=completed<br/>notes.indexing_status=completed"]
    E -->|error, retryable and attempts < max| R["status=pending, attempts+1,<br/>next_retry_at=backoff, last_error"]
    E -->|error, not retryable or attempts exhausted| FAIL["status=failed, last_error<br/>notes.indexing_status=failed"]
```

### Job status lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending : note created / edited
    pending --> processing : worker claims job
    processing --> completed : chunks + embeddings saved
    processing --> pending : retryable error (backoff via next_retry_at)
    processing --> failed : fatal error or max_attempts reached
    completed --> pending : note edited
    failed --> pending : note edited
```

`notes.indexing_status` mirrors `embedding_jobs.status` so the API can show a note's index state without joining.

---

## Documents

Users can upload PDF and TXT files. The text is extracted and indexed for Ask AI like any other note.

- **Flow:** `POST /documents/presign` returns a signed B2 upload URL → the browser PUTs the file directly to B2 → `POST /documents/complete` creates the note and queues indexing.
- **Viewing:** `GET /documents/:id/preview` returns a short-lived inline URL for the in-app viewer. `GET /documents/:id/download` returns an attachment URL.
- **Limits:** PDF up to 15 MB, TXT up to 2 MB. Preview and download links expire after 5 minutes.
- **Extraction:** Only text-based PDFs are supported. Scanned or handwritten pages have no text layer and are not extracted (no OCR).
- **Bucket CORS:** The B2 bucket must allow `s3_put`, `s3_get`, and `s3_head` from the frontend origins.

## Public landing page & live demo

Visitors who aren't signed in land on `/` and can try Ask AI against six sample developer notes (git, REST APIs, Postgres, caching, incident response, Docker) without creating an account. Signed-in users are redirected to `/notes`.

- **Endpoint:** `POST /demo/ask` (no auth). Runs `askNotes` scoped to the `demo@savenotes.ai` account only, with a 300-character query limit and an in-memory rate limit of 10 requests per minute per IP (`trustProxy: true`).
- **Setup:** Run `npm run seed:demo` in `backend/` to create the demo account (random password) and sample notes. It skips existing titles and is safe to re-run. The indexing worker finishes indexing within ~1 minute; until the demo user exists, the endpoint returns `503`.

## Status

| Piece | State |
| --- | --- |
| Migrations, models, associations | Done |
| Notes CRUD + job enqueue (`indexing-jobs.ts`) | Done |
| Chunker (`chunker.ts`) | Done |
| Embedding client (`embedding.client.ts`) | Done |
| Worker/cron (`indexing-worker.ts`, `node-cron` schedule `*/15 * * * * *`, started from `server.ts`) | Done |
| Title included in chunk embeddings (`Note Title:` prefix, stored text unchanged) | Done (existing notes need re-indexing) |
| Notes pagination (`GET /notes?page&limit`) | Done |
| Bulk delete (`POST /notes/bulk-delete`) | Done |
| Realtime indexing status over WebSocket (`/ws`, replaces polling) | Done |
| Ask AI (`POST /ai/ask`): query embedding, pgvector search, Groq answer with `[n]` citations | Done (tested locally) |
| Ask AI citation panel (full chunk text per citation) | Done (tested locally) |
| Angular UI: auth, notes workspace, dark mode, markdown preview, bulk select, Ask drawer | Done |
| API keys: create with optional expiry, list, revoke (backend + API Keys page) | Done |
| MCP server: per-user `Authorization` pass-through, `/health`, cloud `PORT` binding | Done |
| OAuth 2.1 login for MCP clients (browser sign-in instead of pasted keys) | Not built yet |
| Deployment (Render backend and MCP server, Vercel frontend) | Config ready, not deployed yet |
| `documents` upload (Backblaze B2 presigned PUT), text extraction (PDF/TXT), inline preview and download | Done (tested locally) |
| Public landing page & interactive demo (`POST /demo/ask`, `seed:demo`, `/` route) | Done (tested locally) |
| Retry endpoint for failed notes | Not built yet |
| WebSocket heartbeat, cross-tab sync, graceful cron shutdown | Not built yet |
| Automated tests | Not built yet |

## Scripts

Backend (run from the `backend` folder):

```bash
cd backend
npm run dev               # start API with watch
npm run build && npm start
npm run db:migrate        # run migrations (needs the pgvector extension)
npm run db:migrate:undo
npm run db:migrate:status
npm run seed:demo         # seed the demo@savenotes.ai user and sample notes
```

MCP server (run from the `mcp-server` folder):

```bash
cd mcp-server
npm run dev               # MCP server with watch on 127.0.0.1:3100
npm run build && npm start
```

Frontend (run from the `frontend` folder):

```bash
cd frontend
npm start                 # Angular dev server on http://localhost:4200
npm run build             # production build to dist/frontend/browser
```

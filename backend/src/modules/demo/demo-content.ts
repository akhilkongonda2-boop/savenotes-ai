import { CreateNoteBody } from "../notes/notes.schema";

// The public demo searches only this account's notes. Nothing here is user data.
export const DEMO_USER_EMAIL = "demo@savenotes.ai";

// Original developer notes for the landing page demo. Each note is indexed once by
// scripts/seed-demo.ts, the same way a real user's note would be.
export const DEMO_NOTES: CreateNoteBody[] = [
  {
    title: "Git feature branch workflow",
    contentType: "markdown",
    tags: ["git", "workflow"],
    content: `# Feature branch workflow

- Create a branch from the latest main: \`git switch -c feature/login-fix\`.
- Keep commits small and focused. Write messages in the imperative mood.
- Rebase onto main before opening a pull request to keep history linear.
- Use \`git merge --no-ff\` when you want to keep the branch visible in history.
- Require at least one approving review before merging.
- Delete the branch after it is merged.`
  },
  {
    title: "REST API design checklist",
    contentType: "markdown",
    tags: ["api", "backend"],
    content: `# REST API checklist

- Use plural nouns for resources, such as /notes and /notes/:id.
- Return 201 with the new resource when something is created.
- Return 400 for validation errors and 401 when the caller is not signed in.
- Return 404 when the resource does not exist or belongs to someone else.
- Paginate list endpoints with page and limit, and return the total count.
- Accept an Idempotency-Key header on payments and other retry-prone writes.
- Version the API in the path, such as /v1, before making breaking changes.`
  },
  {
    title: "PostgreSQL indexing notes",
    contentType: "markdown",
    tags: ["database", "postgres"],
    content: `# Postgres indexing

- B-tree indexes suit equality and range filters, such as created_at > now() - interval '7 days'.
- GIN indexes suit JSONB containment and full-text search.
- For a composite index, put the column used with equality first, then the range column.
- Run EXPLAIN ANALYZE before and after adding an index to confirm the plan changed.
- Indexes slow down writes and take disk space, so drop ones nobody uses.
- Use connection pooling so many app instances do not exhaust the connection limit.`
  },
  {
    title: "Caching strategies",
    contentType: "markdown",
    tags: ["performance", "caching"],
    content: `# Caching strategies

- Cache-aside: the app reads the cache first, then the database on a miss, and fills the cache.
- Write-through: every write updates the database and the cache together.
- Always set a TTL so stale data eventually expires.
- A cache stampede happens when many requests miss at once. Use a single-flight lock or jitter the TTL.
- Invalidate the cache when the underlying data changes, not just when it expires.`
  },
  {
    title: "Incident response runbook",
    contentType: "markdown",
    tags: ["ops", "incidents"],
    content: `# Incident response

1. Detect: confirm the alert is real and note the start time.
2. Mitigate first: roll back the last deploy or turn off the failing feature flag.
3. Communicate: post status updates in the incident channel every 30 minutes.
4. Investigate once the user impact is under control.
5. Write a blameless postmortem within five business days, with concrete follow-up actions.`
  },
  {
    title: "Docker basics",
    contentType: "markdown",
    tags: ["docker", "devops"],
    content: `# Docker basics

- An image is a template. A container is a running instance of an image.
- Multi-stage builds keep the final image small by leaving build tools behind.
- Add a .dockerignore file so node_modules and .env are not copied into the image.
- Do not bake secrets into the image. Pass them as environment variables at run time.
- Pin base image versions, such as node:20-alpine, so builds are reproducible.`
  }
];

export const DEMO_SAMPLE_QUESTIONS = [
  "What is the difference between cache-aside and write-through?",
  "When should I use a B-tree index in Postgres?",
  "Which status code should a validation error return?",
  "What are the steps in an incident response?"
];

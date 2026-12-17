export const EMBEDDING_DIMENSION = 1536;

export const CONTENT_TYPES = ["text", "markdown", "code_snippet", "document"] as const;
export const JOB_STATUSES = ["pending", "processing", "completed", "failed"] as const;

export type ContentType = (typeof CONTENT_TYPES)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];

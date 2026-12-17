import { env } from "../../config/env";
import { EMBEDDING_DIMENSION } from "../../db/constants";
import { logger } from "../../utils/logger";

const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 30_000;

// `retryable` tells the worker whether trying again can help
// (rate limit, timeout, 5xx) or not (bad key, bad request).
export class EmbeddingError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "EmbeddingError";
    this.retryable = retryable;
  }
}

interface EmbeddingsResponse {
  data?: { index: number; embedding: number[] }[];
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// gemini-embedding-001 does not normalize vectors smaller than 3072 dims.
function normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));

  return norm === 0 ? vector : vector.map((value) => value / norm);
}

async function requestBatch(texts: string[]): Promise<number[][]> {
  const url = `${env.AI_ENDPOINT.replace(/\/+$/, "")}/embeddings`;

  let response: Response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.AI_API_KEY}`
      },
      body: JSON.stringify({
        model: env.AI_EMBEDDING_MODEL,
        input: texts,
        dimensions: EMBEDDING_DIMENSION
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    // Network failure or timeout.
    throw new EmbeddingError(`Embedding request failed: ${(error as Error).message}`, true);
  }

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    const body = (await response.text()).slice(0, 500);

    throw new EmbeddingError(`Embedding API returned ${response.status}: ${body}`, retryable);
  }

  const json = (await response.json()) as EmbeddingsResponse;
  const items = [...(json.data ?? [])].sort((a, b) => a.index - b.index);

  if (items.length !== texts.length) {
    throw new EmbeddingError(`Expected ${texts.length} embeddings, got ${items.length}`, false);
  }

  return items.map((item) => {
    if (item.embedding.length !== EMBEDDING_DIMENSION) {
      throw new EmbeddingError(
        `Expected ${EMBEDDING_DIMENSION} dimensions, got ${item.embedding.length}`,
        false
      );
    }

    return normalize(item.embedding);
  });
}

async function requestBatchWithRetry(texts: string[]): Promise<number[][]> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestBatch(texts);
    } catch (error) {
      const canRetry = error instanceof EmbeddingError && error.retryable && attempt < MAX_ATTEMPTS;

      if (!canRetry) {
        throw error;
      }

      const delayMs = 1000 * 2 ** (attempt - 1);
      logger.warn({ attempt, delayMs, err: error }, "Embedding request failed, retrying");
      await sleep(delayMs);
    }
  }
}

// Returns one normalized vector per input text, in the same order.
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = [];

  for (let start = 0; start < texts.length; start += BATCH_SIZE) {
    const batch = texts.slice(start, start + BATCH_SIZE);
    vectors.push(...(await requestBatchWithRetry(batch)));
  }

  return vectors;
}

import Groq from "groq-sdk";
import type { ChatCompletionCreateParamsNonStreaming } from "groq-sdk/resources/chat/completions";
import { QueryTypes } from "sequelize";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";
import { sequelize } from "../../db/sequelize";
import { httpError } from "../../utils/http-error";
import { estimateTokens } from "../indexing/chunker";
import { embedTexts } from "../indexing/embedding.client";
import { AskCitation, AskResponse } from "./ai.schema";

const RAW_CANDIDATE_LIMIT = 20;
const MAX_CHUNKS_PER_NOTE = 2;
const MAX_CONTEXT_CHUNKS = 8;
const MAX_CONTEXT_TOKENS = 3000;
const CHAT_TIMEOUT_MS = 45_000;
const CHAT_MAX_COMPLETION_TOKENS = 1024;

interface RetrievedChunkRow {
  chunk_id: string;
  note_id: string;
  note_title: string | null;
  chunk_index: number;
  chunk_text: string;
  token_count: number | null;
  similarity: number;
}

function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

function selectContextChunks(
  rows: RetrievedChunkRow[],
  maxChunksPerNote = MAX_CHUNKS_PER_NOTE
): RetrievedChunkRow[] {
  const selected: RetrievedChunkRow[] = [];
  const perNoteCount = new Map<string, number>();
  let totalTokens = 0;

  for (const row of rows) {
    if (selected.length >= MAX_CONTEXT_CHUNKS) {
      break;
    }

    const noteCount = perNoteCount.get(row.note_id) ?? 0;
    if (noteCount >= maxChunksPerNote) {
      continue;
    }

    // token_count is set at index time; the estimate only covers a missing value.
    const tokens = row.token_count ?? estimateTokens(row.chunk_text);
    if (selected.length > 0 && totalTokens + tokens > MAX_CONTEXT_TOKENS) {
      continue;
    }

    selected.push(row);
    perNoteCount.set(row.note_id, noteCount + 1);
    totalTokens += tokens;
  }

  return selected;
}

// Created on first use, so the server can start without a Groq key.
let groqClient: Groq | null = null;

function getGroqClient(): Groq {
  if (!env.AI_CHAT_API_KEY) {
    throw httpError("Ask AI is not configured on this server", 503);
  }

  if (!groqClient) {
    groqClient = new Groq({ apiKey: env.AI_CHAT_API_KEY, timeout: CHAT_TIMEOUT_MS });
  }

  return groqClient;
}

async function requestChatCompletion(systemPrompt: string, userPrompt: string): Promise<string> {
  const client = getGroqClient();

  let completion;
  try {
    completion = await client.chat.completions.create({
      model: env.AI_CHAT_MODEL,
      temperature: 0.2,
      max_completion_tokens: CHAT_MAX_COMPLETION_TOKENS,
      reasoning_effort: "low",
      // Not in the SDK's typings yet; keeps reasoning text out of the response.
      include_reasoning: false,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    } as ChatCompletionCreateParamsNonStreaming);
  } catch (error) {
    // Any upstream failure is a 502 for the client. Details stay in the server log.
    logger.warn({ err: error }, "Groq chat completion failed");
    throw httpError("The AI service is unavailable right now. Please try again.", 502);
  }

  const content = completion.choices[0]?.message?.content?.trim();

  if (!content) {
    throw httpError("The AI service returned an empty response", 502);
  }

  return content;
}

function buildSourcesFromCitations(
  rawAnswer: string,
  labelMap: Map<number, RetrievedChunkRow>
): { answer: string; citations: AskCitation[] } {
  const citedLabels: number[] = [];
  const seenLabels = new Set<number>();

  // Remove other citation styles the model may invent, such as 【1†L3-L9】.
  const withoutForeignCitations = rawAnswer.replace(/【[^】]*】/g, "");

  // Keep only labels that exist in our server-side map. A group like [2, 3]
  // is rewritten as [2][3], so the frontend only has to handle single markers.
  const cleanedAnswer = withoutForeignCitations.replace(
    /\[(\d+(?:\s*,\s*\d+)*)\]/g,
    (_match, group: string) => {
      const nums = group
        .split(",")
        .map((part) => Number(part.trim()))
        .filter((num) => labelMap.has(num));

      for (const num of nums) {
        if (!seenLabels.has(num)) {
          seenLabels.add(num);
          citedLabels.push(num);
        }
      }

      return nums.map((num) => `[${num}]`).join("");
    }
  );

  // One citation per cited excerpt, in the order the answer first cites them.
  const citations: AskCitation[] = citedLabels.map((label) => {
    const row = labelMap.get(label)!;
    return {
      label,
      noteId: row.note_id,
      noteTitle: row.note_title?.trim() || "Untitled note",
      chunkIndex: row.chunk_index,
      text: row.chunk_text,
      similarity: Math.round(Number(row.similarity) * 10000) / 10000
    };
  });

  return {
    answer: cleanedAnswer.trim(),
    citations
  };
}

export async function askNotes(
  userId: string,
  query: string,
  noteId?: string
): Promise<AskResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw httpError("Query cannot be empty", 400);
  }

  const [queryVector] = await embedTexts([trimmed]);
  const vectorLiteral = toVectorLiteral(queryVector);
  const noteFilter = noteId ? "AND nc.note_id = :noteId" : "";

  const candidates = await sequelize.query<RetrievedChunkRow>(
    `SELECT
       nc.id AS chunk_id,
       nc.note_id,
       n.title AS note_title,
       nc.chunk_index,
       nc.chunk_text,
       nc.token_count,
       1 - (ne.embedding <=> CAST(:queryVector AS vector)) AS similarity
     FROM note_embeddings ne
     JOIN note_chunks nc ON nc.id = ne.chunk_id
     JOIN notes n ON n.id = nc.note_id
     WHERE n.user_id = :userId
       ${noteFilter}
       AND 1 - (ne.embedding <=> CAST(:queryVector AS vector)) >= :minSimilarity
     ORDER BY ne.embedding <=> CAST(:queryVector AS vector)
     LIMIT :limit`,
    {
      replacements: {
        userId,
        ...(noteId ? { noteId } : {}),
        queryVector: vectorLiteral,
        minSimilarity: env.AI_MIN_SIMILARITY,
        limit: RAW_CANDIDATE_LIMIT
      },
      type: QueryTypes.SELECT
    }
  );

  if (candidates.length === 0) {
    return {
      answer: noteId
        ? "I couldn't find anything relevant in this note for that question."
        : "I couldn't find any relevant notes for that question.",
      citations: []
    };
  }

  const selected = selectContextChunks(
    candidates,
    noteId ? MAX_CONTEXT_CHUNKS : MAX_CHUNKS_PER_NOTE
  );
  const labelMap = new Map<number, RetrievedChunkRow>();
  const contextBlocks: string[] = [];

  selected.forEach((chunk, index) => {
    const label = index + 1;
    labelMap.set(label, chunk);
    const title = chunk.note_title?.trim() || "Untitled note";
    contextBlocks.push(`[${label}] Title: ${title}\n${chunk.chunk_text}`);
  });

  const systemPrompt = [
    "You are SaveNotes AI, a helpful assistant that answers questions using only the user's note excerpts provided below.",
    "Rules:",
    "- Base your answer strictly on the provided excerpts. Do not use outside knowledge and do not invent facts.",
    "- After each statement that comes from an excerpt, cite it with its number in square brackets, e.g. [1] or [2, 3].",
    "- Use only the square-bracket number format. Never use other citation styles such as 【…】, (source: …) or footnotes.",
    "- If the excerpts do not contain the answer, say that the notes don't cover it. Do not guess.",
    "- Keep the answer concise and clear."
  ].join("\n");

  const userPrompt = `Question:\n${trimmed}\n\nNote Excerpts:\n${contextBlocks.join("\n\n---\n\n")}`;

  const result = buildSourcesFromCitations(
    await requestChatCompletion(systemPrompt, userPrompt),
    labelMap
  );

  // No excerpt was cited, so the notes don't answer the question. Return a fixed
  // message and no sources, instead of the model's text or a forced citation.
  if (result.citations.length === 0) {
    return {
      answer: noteId
        ? "I couldn't find anything about that in this note."
        : "I couldn't find anything about that in your notes.",
      citations: []
    };
  }

  return result;
}

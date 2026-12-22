import Groq from "groq-sdk";
import type { ChatCompletionCreateParamsNonStreaming } from "groq-sdk/resources/chat/completions";
import { QueryTypes } from "sequelize";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";
import { sequelize } from "../../db/sequelize";
import { httpError } from "../../utils/http-error";
import { estimateTokens } from "../indexing/chunker";
import { embedTexts } from "../indexing/embedding.client";
import { AnswerStatus, AskCitation, AskResponse, ExpandMode, SearchNotesResponse } from "./ai.schema";

const RAW_CANDIDATE_LIMIT = 20;
const MAX_CHUNKS_PER_NOTE = 2;
const MAX_CONTEXT_CHUNKS = 8;
const MAX_CONTEXT_TOKENS = 3000;
const CHAT_TIMEOUT_MS = 45_000;
const CHAT_MAX_COMPLETION_TOKENS = 1024;
const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_CHARS = 500;
const REWRITE_MAX_TOKENS = 128;

export interface ChatHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

interface RetrievedChunkRow {
  chunk_id: string;
  note_id: string;
  note_title: string | null;
  chunk_index: number;
  page_number: number | null;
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

function trimHistory(history?: ChatHistoryTurn[]): ChatHistoryTurn[] {
  if (!history || history.length === 0) {
    return [];
  }

  return history
    .filter((turn) => turn.content.trim().length > 0)
    .slice(-MAX_HISTORY_TURNS)
    .map((turn) => {
      const clean = turn.content.trim();
      return {
        role: turn.role,
        content:
          clean.length > MAX_HISTORY_CHARS ? `${clean.slice(0, MAX_HISTORY_CHARS)}...` : clean
      };
    });
}

async function rewriteFollowUpQuery(
  query: string,
  history: ChatHistoryTurn[]
): Promise<string> {
  if (history.length === 0) {
    return query;
  }

  const client = getGroqClient();
  const transcript = history
    .map((turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${turn.content}`)
    .join("\n");

  try {
    const completion = await client.chat.completions.create({
      model: env.AI_CHAT_MODEL,
      temperature: 0,
      max_completion_tokens: REWRITE_MAX_TOKENS,
      reasoning_effort: "low",
      include_reasoning: false,
      messages: [
        {
          role: "system",
          content:
            "Rewrite the user's latest message into a standalone search query using the conversation history. Return ONLY the rewritten query with no quotes or extra text. If the latest message is already standalone, return it unchanged."
        },
        {
          role: "user",
          content: `Conversation history:\n${transcript}\n\nLatest message:\n${query}`
        }
      ]
    } as ChatCompletionCreateParamsNonStreaming);

    const rewritten = completion.choices[0]?.message?.content?.trim();
    return rewritten || query;
  } catch (error) {
    logger.warn({ err: error }, "Query rewrite failed; falling back to original query");
    return query;
  }
}

async function requestChatCompletion(
  systemPrompt: string,
  userPrompt: string,
  history: ChatHistoryTurn[] = [],
  jsonMode = false
): Promise<string> {
  const client = getGroqClient();

  let completion;
  try {
    completion = await client.chat.completions.create({
      model: env.AI_CHAT_MODEL,
      temperature: 0.1,
      max_completion_tokens: CHAT_MAX_COMPLETION_TOKENS,
      reasoning_effort: "low",
      // Not in the SDK's typings yet; keeps reasoning text out of the response.
      include_reasoning: false,
      ...(jsonMode ? { response_format: { type: "json_object" as const } } : {}),
      messages: [
        { role: "system", content: systemPrompt },
        ...history.map((turn) => ({ role: turn.role, content: turn.content })),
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

function toCitation(label: number, row: RetrievedChunkRow): AskCitation {
  return {
    label,
    noteId: row.note_id,
    noteTitle: row.note_title?.trim() || "Untitled note",
    chunkIndex: row.chunk_index,
    pageNumber: row.page_number ?? null,
    text: row.chunk_text,
    similarity: Math.round(Number(row.similarity) * 10000) / 10000
  };
}

function buildSourcesFromCitations(
  rawAnswer: string,
  labelMap: Map<number, RetrievedChunkRow>
): { answer: string; citations: AskCitation[] } {
  const citedLabels: number[] = [];
  const seenLabels = new Set<number>();

  // Convert look-alike brackets around a label (【1】, 〔1〕, ［1］) to ASCII [1] first.
  const asciiLabels = rawAnswer.replace(
    /[【〔［]\s*(\d+(?:\s*,\s*\d+)*)\s*[】〕］]/g,
    "[$1]"
  );

  // Remove other citation styles the model may invent, such as 【1†L3-L9】.
  const withoutForeignCitations = asciiLabels.replace(/【[^】]*】/g, "");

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
  const citations: AskCitation[] = citedLabels.map((label) => toCitation(label, labelMap.get(label)!));

  return {
    answer: cleanedAnswer.trim(),
    citations
  };
}

// Reciprocal Rank Fusion constant. Standard value: keeps top ranks from dominating
// while still rewarding chunks that both searches find.
const RRF_K = 60;

// Vector search: semantic matches above the similarity cutoff.
async function fetchVectorCandidates(
  userId: string,
  vectorLiteral: string,
  noteId?: string
): Promise<RetrievedChunkRow[]> {
  const noteFilter = noteId ? "AND nc.note_id = :noteId" : "";

  return sequelize.query<RetrievedChunkRow>(
    `SELECT
       nc.id AS chunk_id,
       nc.note_id,
       n.title AS note_title,
       nc.chunk_index,
       nc.page_number,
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
}

async function fetchUserNoteIds(userId: string, noteId?: string): Promise<string[]> {
  const noteFilter = noteId ? "AND id = :noteId" : "";
  const rows = await sequelize.query<{ id: string }>(
    `SELECT id FROM notes WHERE user_id = :userId ${noteFilter}`,
    {
      replacements: { userId, ...(noteId ? { noteId } : {}) },
      type: QueryTypes.SELECT
    }
  );

  return rows.map((row) => row.id);
}

// Keyword search: BM25 over chunk text. No similarity cutoff, because a keyword
// match is a term match. Only chunks with a real term match (score < 0) are kept.
async function fetchKeywordCandidates(
  query: string,
  noteIds: string[],
  vectorLiteral: string
): Promise<RetrievedChunkRow[]> {
  if (noteIds.length === 0) {
    return [];
  }

  return sequelize.query<RetrievedChunkRow>(
    `WITH ranked AS (
       SELECT nc.id AS chunk_id,
              nc.note_id,
              nc.chunk_index,
              nc.page_number,
              nc.chunk_text,
              nc.token_count,
              nc.chunk_tsv <@> to_bm25query(to_tsvector('english', :query), 'note_chunks_chunk_tsv_bm25_idx') AS bm25_score
       FROM note_chunks nc
       WHERE nc.note_id IN (:noteIds)
       ORDER BY bm25_score
       LIMIT :limit
     )
     SELECT r.chunk_id,
            r.note_id,
            n.title AS note_title,
            r.chunk_index,
            r.page_number,
            r.chunk_text,
            r.token_count,
            COALESCE(1 - (ne.embedding <=> CAST(:queryVector AS vector)), 0) AS similarity
     FROM ranked r
     JOIN notes n ON n.id = r.note_id
     LEFT JOIN note_embeddings ne ON ne.chunk_id = r.chunk_id
     WHERE r.bm25_score < 0
     ORDER BY r.bm25_score`,
    {
      replacements: {
        query,
        noteIds,
        queryVector: vectorLiteral,
        limit: RAW_CANDIDATE_LIMIT
      },
      type: QueryTypes.SELECT
    }
  );
}

// Merges both ranked lists. A chunk's score is the sum of 1 / (RRF_K + rank)
// across the lists it appears in.
function mergeWithRrf(
  vectorRows: RetrievedChunkRow[],
  keywordRows: RetrievedChunkRow[]
): RetrievedChunkRow[] {
  const fused = new Map<string, { row: RetrievedChunkRow; score: number }>();

  for (const rows of [vectorRows, keywordRows]) {
    rows.forEach((row, index) => {
      const contribution = 1 / (RRF_K + index + 1);
      const existing = fused.get(row.chunk_id);

      if (existing) {
        existing.score += contribution;
      } else {
        fused.set(row.chunk_id, { row, score: contribution });
      }
    });
  }

  return [...fused.values()]
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.row);
}

export async function retrieveCandidates(
  userId: string,
  query: string,
  noteId?: string
): Promise<RetrievedChunkRow[]> {
  const [queryVector] = await embedTexts([query]);
  const vectorLiteral = toVectorLiteral(queryVector);

  const [vectorRows, noteIds] = await Promise.all([
    fetchVectorCandidates(userId, vectorLiteral, noteId),
    fetchUserNoteIds(userId, noteId)
  ]);
  const keywordRows = await fetchKeywordCandidates(query, noteIds, vectorLiteral);

  return mergeWithRrf(vectorRows, keywordRows);
}

export async function searchNotes(
  userId: string,
  query: string,
  noteId?: string,
  limit = 5
): Promise<SearchNotesResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw httpError("Query cannot be empty", 400);
  }

  const safeLimit = Math.min(Math.max(limit ?? 5, 1), MAX_CONTEXT_CHUNKS);
  const candidates = await retrieveCandidates(userId, trimmed, noteId);
  const selected = selectContextChunks(
    candidates,
    noteId ? safeLimit : MAX_CHUNKS_PER_NOTE
  ).slice(0, safeLimit);

  return {
    results: selected.map((row, index) => ({
      rank: index + 1,
      noteId: row.note_id,
      noteTitle: row.note_title?.trim() || "Untitled note",
      chunkIndex: row.chunk_index,
      pageNumber: row.page_number ?? null,
      text: row.chunk_text,
      similarity: Math.round(Number(row.similarity) * 10000) / 10000
    }))
  };
}

function parseStructuredAnswer(raw: string): {
  status: AnswerStatus;
  answer: string;
  missing: string | null;
} {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  try {
    const parsed = JSON.parse(cleaned) as {
      status?: unknown;
      answer?: unknown;
      missing?: unknown;
    };
    const status: AnswerStatus =
      parsed.status === "answered" ||
      parsed.status === "partial" ||
      parsed.status === "not_found"
        ? parsed.status
        : "answered";
    const answer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";
    const missing =
      typeof parsed.missing === "string" && parsed.missing.trim().length > 0
        ? parsed.missing.trim()
        : null;

    if (answer) {
      return { status, answer, missing: status === "partial" ? missing : null };
    }
  } catch {
    logger.warn("Structured AI response was not valid JSON; falling back to plain text");
  }

  return { status: "answered", answer: raw.trim(), missing: null };
}

export async function askNotes(
  userId: string,
  query: string,
  noteId?: string,
  history?: ChatHistoryTurn[]
): Promise<AskResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw httpError("Query cannot be empty", 400);
  }

  const recentHistory = trimHistory(history);
  const searchQuery = await rewriteFollowUpQuery(trimmed, recentHistory);
  const candidates = await retrieveCandidates(userId, searchQuery, noteId);

  if (candidates.length === 0) {
    return {
      status: "not_found",
      answer: noteId
        ? "I couldn't find anything relevant in this note for that question."
        : "I couldn't find this in your notes.",
      missing: null,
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
    const pageSuffix = chunk.page_number ? ` (Page ${chunk.page_number})` : "";
    contextBlocks.push(`[${label}] Title: ${title}${pageSuffix}\n${chunk.chunk_text}`);
  });

  const systemPrompt = [
    "You are SaveNotes AI. Answer questions STRICTLY using only the user's Note Excerpts provided below.",
    "",
    "STRICT GROUNDING RULES:",
    "1. NEVER use outside/general knowledge. NEVER invent examples, tables, definitions, or facts that are not explicitly written in the Note Excerpts.",
    "2. Every factual claim in `answer` MUST come from the Note Excerpts and end with its ASCII citation bracket like [1] or [1][2].",
    "3. Never invent citation labels or use Unicode brackets such as 【1】.",
    "",
    "CLASSIFICATION RULES — return a single JSON object with keys `status`, `answer`, `missing`:",
    '- `status: "answered"`: The excerpts fully answer the user\'s question. Put the cited answer in `answer` and set `missing` to null.',
    '- `status: "partial"`: The excerpts cover part of the question (e.g. a definition) but are missing something the user asked for (e.g. examples, steps, comparison). In `answer`, state ONLY what is in the excerpts with [n] citations — do NOT make up the missing part. In `missing`, write one short sentence saying what is missing (e.g. "Your notes don\'t include examples of layering.").',
    '- `status: "not_found"`: The excerpts do not answer the question at all. Set `answer` to "I couldn\'t find this in your notes." and `missing` to null.',
    "",
    "Return ONLY valid JSON. Keep `answer` concise and clear."
  ].join("\n");

  const userPrompt = `Question:\n${trimmed}\n\nNote Excerpts:\n${contextBlocks.join("\n\n---\n\n")}\n\nReturn JSON with keys: status, answer, missing. Remember: never invent examples or facts not in the excerpts.`;

  const rawCompletion = await requestChatCompletion(
    systemPrompt,
    userPrompt,
    recentHistory,
    true
  );
  const parsed = parseStructuredAnswer(rawCompletion);

  if (parsed.status === "not_found") {
    return {
      status: "not_found",
      answer: parsed.answer || "I couldn't find this in your notes.",
      missing: null,
      citations: []
    };
  }

  const cited = buildSourcesFromCitations(parsed.answer, labelMap);

  return {
    status: parsed.status,
    answer: cited.answer,
    missing: parsed.missing,
    citations: cited.citations
  };
}

const EXPAND_MODE_INSTRUCTIONS: Record<ExpandMode, string> = {
  simple:
    "Explain the concept in very simple, beginner-friendly plain English using an everyday analogy if helpful.",
  examples:
    "Provide 1–2 concrete, practical real-world examples (e.g. a small table or clear walkthrough) that illustrate the concept.",
  detail:
    "Explain the concept in deeper technical detail, including how it works in practice and key trade-offs."
};

export async function expandWithGeneralKnowledge(
  question: string,
  notesAnswer: string,
  mode: ExpandMode
): Promise<string> {
  const systemPrompt = [
    "You are SaveNotes AI providing an optional general-knowledge explanation requested by the user.",
    EXPAND_MODE_INSTRUCTIONS[mode],
    "RULES:",
    "1. Be concise, clear, and directly build on the topic from the user's notes.",
    "2. Do NOT include any citation brackets like [1], [2], or source references — this is general knowledge, not extracted from their notes."
  ].join("\n");

  const userPrompt = `User's question:\n${question}\n\nWhat their notes said:\n${notesAnswer}`;

  const raw = await requestChatCompletion(systemPrompt, userPrompt, [], false);

  // Enforce server-side: general-knowledge answers never contain [n] citation markers.
  return raw
    .replace(/[【〔［]\s*\d+(?:\s*,\s*\d+)*\s*[】〕］]/g, "")
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, "")
    .trim();
}

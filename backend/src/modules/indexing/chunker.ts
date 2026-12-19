import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { ContentType } from "../../db/constants";

// Sizes are measured in (estimated) tokens, not characters.
export const CHUNK_SIZE_TOKENS = 400;
export const CHUNK_OVERLAP_TOKENS = 50;

export interface ChunkInput {
  chunkIndex: number;
  chunkText: string;
  tokenCount: number;
  pageNumber?: number | null;
}

// Rough estimate: ~4 characters per token. Good enough for sizing chunks and
// for the token_count column; Gemini has no local tokenizer.
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function createSplitter(contentType: ContentType) {
  const options = {
    chunkSize: CHUNK_SIZE_TOKENS,
    chunkOverlap: CHUNK_OVERLAP_TOKENS,
    lengthFunction: estimateTokens
  };

  // Markdown splits on headings first, then paragraphs, lines, words.
  if (contentType === "markdown") {
    return RecursiveCharacterTextSplitter.fromLanguage("markdown", options);
  }

  // Default separators: paragraphs, lines, spaces, characters.
  return new RecursiveCharacterTextSplitter(options);
}

export async function chunkNote(content: string, contentType: ContentType): Promise<ChunkInput[]> {
  const text = content.replace(/\r\n/g, "\n").trim();

  if (!text) {
    return [];
  }

  const pieces = await createSplitter(contentType).splitText(text);

  return pieces
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 0)
    .map((chunkText, chunkIndex) => ({
      chunkIndex,
      chunkText,
      tokenCount: estimateTokens(chunkText),
      pageNumber: null
    }));
}

export async function chunkPages(
  pages: { pageNumber: number; text: string }[],
  contentType: ContentType
): Promise<ChunkInput[]> {
  const result: ChunkInput[] = [];
  let nextIndex = 0;

  for (const page of pages) {
    const pageChunks = await chunkNote(page.text, contentType);
    for (const chunk of pageChunks) {
      result.push({
        chunkIndex: nextIndex++,
        chunkText: chunk.chunkText,
        tokenCount: chunk.tokenCount,
        pageNumber: page.pageNumber
      });
    }
  }

  return result;
}

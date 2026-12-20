export interface TextRange {
  start: number;
  end: number;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Chunks are substrings of the note content, but whitespace can differ slightly
// (the chunker trims pieces and normalizes line endings). Match word by word,
// treating any run of whitespace in the content as equal to the chunk's whitespace.
export function findPassageRange(content: string, passage: string): TextRange | null {
  const words = passage.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return null;
  }

  const pattern = new RegExp(words.map(escapeRegExp).join('\\s+'));
  const match = pattern.exec(content);
  if (!match) {
    return null;
  }

  return { start: match.index, end: match.index + match[0].length };
}

// Builds the markup for the highlight overlay that sits behind the textarea.
// The trailing space keeps the last line's height when the text ends with a newline.
export function buildHighlightHtml(content: string, range: TextRange): string {
  return (
    escapeHtml(content.slice(0, range.start)) +
    `<mark class="cite-highlight">${escapeHtml(content.slice(range.start, range.end))}</mark>` +
    escapeHtml(content.slice(range.end)) +
    ' '
  );
}

import pdfParse from "pdf-parse";

// `retryable` is always false here: a corrupt or scanned file won't fix itself on retry.
// Downloads that fail (network, B2 outage) are plain errors, which the worker retries.
export class ExtractionError extends Error {
  readonly retryable = false;

  constructor(message: string) {
    super(message);
    this.name = "ExtractionError";
  }
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedDocument {
  text: string;
  pageCount: number | null;
  pages: ExtractedPage[] | null;
}

const PDF_SIGNATURE = Buffer.from("%PDF-");

function normalizeText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function extractPdf(buffer: Buffer): Promise<ExtractedDocument> {
  if (!buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
    throw new ExtractionError("File is not a valid PDF");
  }

  const pages: ExtractedPage[] = [];
  let currentPage = 0;

  let parsed: { text: string; numpages: number };
  try {
    parsed = await pdfParse(buffer, {
      pagerender: async (pageData) => {
        currentPage += 1;
        const pageNumber = currentPage;
        const textContent = await pageData.getTextContent({
          normalizeWhitespace: false,
          disableCombineTextItems: false
        });

        let lastY: number | undefined;
        let pageText = "";
        for (const item of textContent.items) {
          if (lastY === item.transform[5] || lastY === undefined) {
            pageText += item.str;
          } else {
            pageText += "\n" + item.str;
          }
          lastY = item.transform[5];
        }

        const cleaned = normalizeText(pageText);
        if (cleaned) {
          pages.push({ pageNumber, text: cleaned });
        }

        return pageText;
      }
    });
  } catch {
    throw new ExtractionError("Could not read this PDF");
  }

  const text = normalizeText(pages.map((p) => p.text).join("\n\n") || parsed.text);
  if (!text) {
    throw new ExtractionError("No selectable text found (scanned PDFs are not supported yet)");
  }

  return {
    text,
    pageCount: parsed.numpages,
    pages: pages.length > 0 ? pages : null
  };
}

function extractPlainText(buffer: Buffer): ExtractedDocument {
  // A NUL byte almost never appears in real text files, so it's a good sign the file is binary.
  if (buffer.includes(0)) {
    throw new ExtractionError("File does not look like plain text");
  }

  const text = normalizeText(buffer.toString("utf8"));
  if (!text) {
    throw new ExtractionError("The text file is empty");
  }

  return { text, pageCount: null, pages: null };
}

export async function extractDocumentText(
  buffer: Buffer,
  mimeType: string
): Promise<ExtractedDocument> {
  if (mimeType === "application/pdf") {
    return extractPdf(buffer);
  }
  if (mimeType === "text/plain") {
    return extractPlainText(buffer);
  }
  throw new ExtractionError(`Unsupported file type: ${mimeType}`);
}

import { loadEnv } from "../config/env.js";
import { getRequestAuthHeader } from "../context/auth-context.js";

export type ContentType = "text" | "markdown" | "code_snippet" | "document";

export interface Note {
  id: string;
  title: string;
  content: string;
  contentType: ContentType;
  indexingStatus: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface NotesListResponse {
  notes: Note[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface AskCitation {
  label: number;
  noteId: string;
  noteTitle: string;
  chunkIndex: number;
  text: string;
  similarity: number;
}

export interface AskResponse {
  answer: string;
  citations: AskCitation[];
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { apiBaseUrl, apiKey } = loadEnv();
  const requestAuth = getRequestAuthHeader();
  const authHeader = requestAuth || (apiKey ? `Bearer ${apiKey}` : "");

  if (!authHeader) {
    throw new Error(
      "Missing API key. Send an Authorization: Bearer sn_... header or set SAVENOTES_API_KEY in mcp-server/.env."
    );
  }

  const res = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      Authorization: authHeader,
      ...(init.headers ?? {})
    }
  });

  if (!res.ok) {
    const body = (await res.text()).slice(0, 500);
    throw new Error(`SaveNotes API ${res.status}: ${body}`);
  }

  return (await res.json()) as T;
}

export const saveNotesClient = {
  listNotes(page = 1, limit = 20): Promise<NotesListResponse> {
    return request<NotesListResponse>(`/notes?page=${page}&limit=${limit}`);
  },

  getNote(id: string): Promise<{ note: Note }> {
    return request<{ note: Note }>(`/notes/${id}`);
  },

  createNote(payload: {
    title: string;
    content: string;
    contentType?: ContentType;
    tags?: string[];
  }): Promise<{ note: Note }> {
    return request<{ note: Note }>("/notes", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  updateNote(
    id: string,
    payload: {
      title?: string;
      content?: string;
      contentType?: ContentType;
      tags?: string[];
    }
  ): Promise<{ note: Note }> {
    return request<{ note: Note }>(`/notes/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
  },

  deleteNote(id: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/notes/${id}`, {
      method: "DELETE"
    });
  },

  askNotes(query: string): Promise<AskResponse> {
    return request<AskResponse>("/ai/ask", {
      method: "POST",
      body: JSON.stringify({ query })
    });
  }
};

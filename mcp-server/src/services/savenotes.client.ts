import { loadEnv } from "../config/env.js";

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

export interface SearchResult {
  rank: number;
  noteId: string;
  noteTitle: string;
  chunkIndex: number;
  pageNumber: number | null;
  text: string;
  similarity: number;
}

export interface SearchNotesResponse {
  results: SearchResult[];
}

async function request<T>(path: string, authHeader?: string, init: RequestInit = {}): Promise<T> {
  const { apiBaseUrl, apiKey } = loadEnv();
  const resolvedAuth = authHeader || (apiKey ? `Bearer ${apiKey}` : "");

  if (!resolvedAuth) {
    throw new Error(
      "Missing API key. Send an Authorization: Bearer sn_... header or set SAVENOTES_API_KEY in mcp-server/.env."
    );
  }

  const res = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      Authorization: resolvedAuth,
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
  listNotes(page = 1, limit = 20, authHeader?: string): Promise<NotesListResponse> {
    return request<NotesListResponse>(`/notes?page=${page}&limit=${limit}`, authHeader);
  },

  getNote(id: string, authHeader?: string): Promise<{ note: Note }> {
    return request<{ note: Note }>(`/notes/${id}`, authHeader);
  },

  createNote(
    payload: {
      title: string;
      content: string;
      contentType?: ContentType;
      tags?: string[];
    },
    authHeader?: string
  ): Promise<{ note: Note }> {
    return request<{ note: Note }>("/notes", authHeader, {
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
    },
    authHeader?: string
  ): Promise<{ note: Note }> {
    return request<{ note: Note }>(`/notes/${id}`, authHeader, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
  },

  deleteNote(id: string, authHeader?: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/notes/${id}`, authHeader, {
      method: "DELETE"
    });
  },

  askNotes(query: string, authHeader?: string): Promise<AskResponse> {
    return request<AskResponse>("/ai/ask", authHeader, {
      method: "POST",
      body: JSON.stringify({ query })
    });
  },

  searchNotes(
    query: string,
    authHeader?: string,
    options?: { noteId?: string; limit?: number }
  ): Promise<SearchNotesResponse> {
    return request<SearchNotesResponse>("/ai/search", authHeader, {
      method: "POST",
      body: JSON.stringify({ query, noteId: options?.noteId, limit: options?.limit })
    });
  }
};

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';

// One entry per excerpt the answer cites. `text` is the full chunk the model read.
export interface AskCitation {
  label: number;
  noteId: string;
  noteTitle: string;
  chunkIndex: number;
  pageNumber?: number | null;
  text: string;
  similarity: number;
}

export type AnswerStatus = 'answered' | 'partial' | 'not_found';
export type ChatSourceType = 'notes' | 'general';
export type ExpandMode = 'simple' | 'examples' | 'detail';

export interface AskResponse {
  status: AnswerStatus;
  answer: string;
  missing: string | null;
  citations: AskCitation[];
}

export interface ChatSession {
  id: string;
  title: string;
  noteId: string | null;
  noteTitle: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  citations: AskCitation[];
  status?: AnswerStatus | null;
  missing?: string | null;
  sourceType?: ChatSourceType;
  createdAt: string;
}

export interface ExpandChatResponse {
  chat: ChatSession;
  assistantMessage: ChatMessage;
}

export interface GetChatResponse {
  chat: ChatSession;
  messages: ChatMessage[];
}

export interface SendChatMessageResponse {
  chat: ChatSession;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
}

@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/ai`;

  ask(query: string, noteId?: string): Observable<AskResponse> {
    return this.http.post<AskResponse>(`${this.baseUrl}/ask`, {
      query,
      ...(noteId ? { noteId } : {})
    });
  }

  listChats(): Observable<ChatSession[]> {
    return this.http
      .get<{ chats: ChatSession[] }>(`${this.baseUrl}/chats`)
      .pipe(map((res) => res.chats));
  }

  createChat(title?: string, noteId?: string | null): Observable<ChatSession> {
    return this.http
      .post<{ chat: ChatSession }>(`${this.baseUrl}/chats`, {
        ...(title ? { title } : {}),
        ...(noteId !== undefined ? { noteId } : {})
      })
      .pipe(map((res) => res.chat));
  }

  getChat(id: string): Observable<GetChatResponse> {
    return this.http.get<GetChatResponse>(`${this.baseUrl}/chats/${id}`);
  }

  renameChat(id: string, title: string): Observable<ChatSession> {
    return this.http
      .patch<{ chat: ChatSession }>(`${this.baseUrl}/chats/${id}`, { title })
      .pipe(map((res) => res.chat));
  }

  deleteChat(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/chats/${id}`);
  }

  sendMessage(sessionId: string, query: string, noteId?: string): Observable<SendChatMessageResponse> {
    return this.http.post<SendChatMessageResponse>(`${this.baseUrl}/chats/${sessionId}/messages`, {
      query,
      ...(noteId ? { noteId } : {})
    });
  }

  expandMessage(
    sessionId: string,
    messageId: string,
    mode: ExpandMode
  ): Observable<ExpandChatResponse> {
    return this.http.post<ExpandChatResponse>(`${this.baseUrl}/chats/${sessionId}/expand`, {
      messageId,
      mode
    });
  }
}

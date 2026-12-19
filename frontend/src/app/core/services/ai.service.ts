import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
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

export interface AskResponse {
  answer: string;
  citations: AskCitation[];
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
}

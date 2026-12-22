import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import {
  BulkDeleteNotesResponse,
  ContentType,
  CreateNoteRequest,
  DeleteNoteResponse,
  Note,
  NoteResponse,
  NotesListResponse,
  UpdateNoteRequest
} from '../models/note.model';

@Injectable({ providedIn: 'root' })
export class NotesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/notes`;

  list(
    page = 1,
    limit = 20,
    filters?: { q?: string; contentType?: ContentType }
  ): Observable<NotesListResponse> {
    let params = new HttpParams().set('page', page).set('limit', limit);
    const trimmed = filters?.q?.trim();
    if (trimmed) {
      params = params.set('q', trimmed);
    }
    if (filters?.contentType) {
      params = params.set('contentType', filters.contentType);
    }
    return this.http.get<NotesListResponse>(this.baseUrl, { params });
  }

  getOne(id: string): Observable<Note> {
    return this.http.get<NoteResponse>(`${this.baseUrl}/${id}`).pipe(map((res) => res.note));
  }

  create(payload: CreateNoteRequest): Observable<Note> {
    return this.http.post<NoteResponse>(this.baseUrl, payload).pipe(map((res) => res.note));
  }

  update(id: string, payload: UpdateNoteRequest): Observable<Note> {
    return this.http
      .put<NoteResponse>(`${this.baseUrl}/${id}`, payload)
      .pipe(map((res) => res.note));
  }

  delete(id: string): Observable<boolean> {
    return this.http
      .delete<DeleteNoteResponse>(`${this.baseUrl}/${id}`)
      .pipe(map((res) => res.success));
  }

  bulkDelete(ids: string[]): Observable<number> {
    return this.http
      .post<BulkDeleteNotesResponse>(`${this.baseUrl}/bulk-delete`, { ids })
      .pipe(map((res) => res.deletedCount));
  }

  loadStarter(): Observable<{ notes: Note[]; createdCount: number }> {
    return this.http.post<{ notes: Note[]; createdCount: number }>(`${this.baseUrl}/starter`, {});
  }
}

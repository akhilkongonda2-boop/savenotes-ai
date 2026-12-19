import { HttpBackend, HttpClient, HttpEvent, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { Note, NoteDocument } from '../models/note.model';

export type AllowedDocumentMimeType = 'application/pdf' | 'text/plain';

export interface PresignUploadResponse {
  url: string;
  key: string;
  expiresIn: number;
}

export interface CompleteUploadRequest {
  key: string;
  fileName: string;
  mimeType: AllowedDocumentMimeType;
  title?: string;
  tags?: string[];
}

export interface CompleteUploadResponse {
  note: Note;
  document: NoteDocument;
}

export interface DownloadUrlResponse {
  url: string;
  expiresIn: number;
}

@Injectable({ providedIn: 'root' })
export class DocumentsService {
  private readonly http = inject(HttpClient);
  // Raw HttpClient without interceptors so we never attach SaveNotes' JWT to Backblaze B2 presigned PUTs.
  private readonly rawHttp = new HttpClient(inject(HttpBackend));
  private readonly baseUrl = `${API_BASE_URL}/documents`;

  presign(
    fileName: string,
    mimeType: AllowedDocumentMimeType,
    fileSize: number
  ): Observable<PresignUploadResponse> {
    return this.http.post<PresignUploadResponse>(`${this.baseUrl}/presign`, {
      fileName,
      mimeType,
      fileSize
    });
  }

  uploadToStorage(signedUrl: string, file: File, mimeType: AllowedDocumentMimeType): Observable<HttpEvent<unknown>> {
    return this.rawHttp.put(signedUrl, file, {
      headers: new HttpHeaders({ 'Content-Type': mimeType }),
      reportProgress: true,
      observe: 'events'
    });
  }

  complete(payload: CompleteUploadRequest): Observable<CompleteUploadResponse> {
    return this.http.post<CompleteUploadResponse>(`${this.baseUrl}/complete`, payload);
  }

  getDownloadUrl(documentId: string): Observable<DownloadUrlResponse> {
    return this.http.get<DownloadUrlResponse>(`${this.baseUrl}/${documentId}/download`);
  }

  // Presigned URL with Content-Disposition: inline, so the browser renders it in an iframe.
  getPreviewUrl(documentId: string): Observable<DownloadUrlResponse> {
    return this.http.get<DownloadUrlResponse>(`${this.baseUrl}/${documentId}/preview`);
  }
}

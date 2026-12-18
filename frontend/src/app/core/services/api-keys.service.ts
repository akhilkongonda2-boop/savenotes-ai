import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';

export interface ApiKeyItem {
  id: string;
  name: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreateApiKeyRequest {
  name: string;
  expiresInDays: number | null;
}

export interface CreateApiKeyResponse {
  key: string;
  apiKey: ApiKeyItem;
}

interface ListApiKeysResponse {
  apiKeys: ApiKeyItem[];
}

interface RevokeApiKeyResponse {
  success: boolean;
}

@Injectable({ providedIn: 'root' })
export class ApiKeysService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/auth/api-keys`;

  list(): Observable<ApiKeyItem[]> {
    return this.http
      .get<ListApiKeysResponse>(this.baseUrl)
      .pipe(map((res) => res.apiKeys));
  }

  create(payload: CreateApiKeyRequest): Observable<CreateApiKeyResponse> {
    return this.http.post<CreateApiKeyResponse>(this.baseUrl, payload);
  }

  revoke(id: string): Observable<RevokeApiKeyResponse> {
    return this.http.delete<RevokeApiKeyResponse>(`${this.baseUrl}/${id}`);
  }
}

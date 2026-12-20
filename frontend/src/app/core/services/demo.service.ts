import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { AskResponse } from './ai.service';

// Public (no JWT): searches only the sample developer notes used on the landing page.
@Injectable({ providedIn: 'root' })
export class DemoService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/demo`;

  ask(query: string): Observable<AskResponse> {
    return this.http.post<AskResponse>(`${this.baseUrl}/ask`, { query });
  }
}

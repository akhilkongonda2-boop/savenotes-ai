import { Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { IndexingStatus } from '../models/note.model';
import { AuthService } from './auth.service';

export interface NoteIndexingStatusEvent {
  type: 'note.indexing_status';
  noteId: string;
  indexingStatus: IndexingStatus;
}

interface ConnectedMessage {
  type: 'connected';
}

type RealtimeMessage = NoteIndexingStatusEvent | ConnectedMessage;

const MIN_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 30000;

// Sent by the server when the JWT is rejected. Retrying with the same token cannot succeed.
const UNAUTHORIZED_CLOSE_CODE = 4401;

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly auth = inject(AuthService);

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoffMs = MIN_BACKOFF_MS;
  private wanted = false;
  private hasConnectedBefore = false;

  readonly statusEvents$ = new Subject<NoteIndexingStatusEvent>();

  // Emits after a reconnect, so listeners can reload state that may have changed while offline.
  readonly reconnected$ = new Subject<void>();

  connect(): void {
    this.wanted = true;

    if (this.socket) {
      return;
    }

    this.open();
  }

  disconnect(): void {
    this.wanted = false;
    this.clearReconnectTimer();

    const socket = this.socket;
    this.socket = null;
    socket?.close(1000, 'Client disconnected');
  }

  private open(): void {
    const token = this.auth.token();

    if (!token) {
      this.wanted = false;
      return;
    }

    const wsBase = API_BASE_URL.replace(/^http/, 'ws');
    const socket = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(token)}`);
    this.socket = socket;

    socket.onopen = () => {
      this.backoffMs = MIN_BACKOFF_MS;

      if (this.hasConnectedBefore) {
        this.reconnected$.next();
      }
      this.hasConnectedBefore = true;
    };

    socket.onmessage = (message: MessageEvent<string>) => {
      const data = JSON.parse(message.data) as RealtimeMessage;
      if (data.type === 'connected') {
        console.log('Connected to realtime');
      }

      if (data.type === 'note.indexing_status') {
        this.statusEvents$.next(data);
      }
    };

    socket.onclose = (event: CloseEvent) => {
      if (this.socket === socket) {
        this.socket = null;
      }

      if (event.code === UNAUTHORIZED_CLOSE_CODE) {
        this.wanted = false;
        this.auth.logout(true);
        return;
      }

      if (this.wanted) {
        this.scheduleReconnect();
      }
    };
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.open();
    }, this.backoffMs);

    this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}

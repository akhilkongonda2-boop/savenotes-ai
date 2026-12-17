import type { WebSocket } from "ws";

// WebSocket.OPEN. Kept as a constant so this file needs no runtime import of "ws".
const OPEN = 1;

export type IndexingStatus = "pending" | "processing" | "completed" | "failed";

export interface NoteIndexingStatusEvent {
  type: "note.indexing_status";
  noteId: string;
  indexingStatus: IndexingStatus;
}

export type RealtimeEvent = NoteIndexingStatusEvent;

// Live sockets per user. A Set lets one user keep several tabs open at once.
const connections = new Map<string, Set<WebSocket>>();

export function addConnection(userId: string, socket: WebSocket): void {
  let sockets = connections.get(userId);

  if (!sockets) {
    sockets = new Set();
    connections.set(userId, sockets);
  }

  sockets.add(socket);
}

export function removeConnection(userId: string, socket: WebSocket): void {
  const sockets = connections.get(userId);

  if (!sockets) {
    return;
  }

  sockets.delete(socket);

  if (sockets.size === 0) {
    connections.delete(userId);
  }
}

// Sends an event to every open socket that belongs to this user. Other users never receive it.
export function emitToUser(userId: string, event: RealtimeEvent): void {
  const sockets = connections.get(userId);

  if (!sockets) {
    return;
  }

  const payload = JSON.stringify(event);

  for (const socket of sockets) {
    if (socket.readyState === OPEN) {
      socket.send(payload);
    }
  }
}

export function emitNoteIndexingStatus(userId: string, noteId: string, indexingStatus: IndexingStatus): void {
  emitToUser(userId, { type: "note.indexing_status", noteId, indexingStatus });
}

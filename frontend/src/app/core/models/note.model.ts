export type ContentType = 'text' | 'markdown' | 'code_snippet' | 'document';

export type IndexingStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface NoteDocument {
  id: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number | string;
  pageCount: number | null;
  extractionStatus: IndexingStatus;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  contentType: ContentType;
  indexingStatus: IndexingStatus;
  tags: string[];
  documents?: NoteDocument[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteRequest {
  title: string;
  content: string;
  contentType?: ContentType;
  tags?: string[];
}

export interface UpdateNoteRequest {
  title?: string;
  content?: string;
  contentType?: ContentType;
  tags?: string[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface NoteResponse {
  note: Note;
}

export interface NotesListResponse {
  notes: Note[];
  pagination: PaginationMeta;
}

export interface DeleteNoteResponse {
  success: boolean;
}

export interface BulkDeleteNotesResponse {
  success: boolean;
  deletedCount: number;
}

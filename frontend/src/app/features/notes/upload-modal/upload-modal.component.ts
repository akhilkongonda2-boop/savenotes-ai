import { HttpEventType } from '@angular/common/http';
import { Component, EventEmitter, HostListener, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Note } from '../../../core/models/note.model';
import { NotesService } from '../../../core/services/notes.service';
import { AllowedDocumentMimeType, DocumentsService } from '../../../core/services/documents.service';
import { extractErrorMessage } from '../../../shared/utils/error.util';

type UploadStage = 'idle' | 'presigning' | 'uploading' | 'completing';
// Markdown files are not uploaded to storage: their text becomes an editable markdown note.
type UploadMimeType = AllowedDocumentMimeType | 'text/markdown';

const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_TXT_BYTES = 2 * 1024 * 1024;
const MAX_MD_BYTES = MAX_TXT_BYTES;

@Component({
  selector: 'app-upload-modal',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './upload-modal.component.html',
  styleUrl: './upload-modal.component.css'
})
export class UploadModalComponent {
  @Output() closed = new EventEmitter<void>();
  @Output() uploaded = new EventEmitter<Note>();

  private readonly documentsApi = inject(DocumentsService);
  private readonly notesApi = inject(NotesService);

  readonly selectedFile = signal<File | null>(null);
  readonly resolvedMimeType = signal<UploadMimeType | null>(null);
  readonly title = signal('');
  readonly tags = signal<string[]>([]);
  readonly tagInput = signal('');

  readonly isDragging = signal(false);
  readonly error = signal<string | null>(null);
  readonly stage = signal<UploadStage>('idle');
  readonly progress = signal(0);

  readonly busy = computed(() => this.stage() !== 'idle');

  readonly stageLabel = computed(() => {
    switch (this.stage()) {
      case 'presigning':
        return 'Preparing secure upload...';
      case 'uploading':
        return `Uploading file... ${this.progress()}%`;
      case 'completing':
        return 'Saving & queuing AI extraction...';
      default:
        return '';
    }
  });

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (!this.busy()) {
      this.closed.emit();
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.busy()) {
      this.isDragging.set(true);
    }
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
    if (this.busy()) {
      return;
    }

    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.handleFile(file);
    }
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.handleFile(file);
    }
    input.value = '';
  }

  clearFile(): void {
    if (this.busy()) {
      return;
    }
    this.selectedFile.set(null);
    this.resolvedMimeType.set(null);
    this.title.set('');
    this.error.set(null);
  }

  addTag(): void {
    const raw = this.tagInput().trim().replace(/^#/, '');
    if (!raw) {
      return;
    }
    if (!this.tags().includes(raw)) {
      this.tags.update((list) => [...list, raw]);
    }
    this.tagInput.set('');
  }

  onTagKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addTag();
    }
  }

  removeTag(tag: string): void {
    this.tags.update((list) => list.filter((t) => t !== tag));
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  async upload(): Promise<void> {
    const file = this.selectedFile();
    const mimeType = this.resolvedMimeType();
    if (!file || !mimeType || this.busy()) {
      return;
    }

    this.error.set(null);
    this.progress.set(0);

    if (mimeType === 'text/markdown') {
      await this.importMarkdown(file);
      return;
    }

    try {
      this.stage.set('presigning');
      const presigned = await firstValueFrom(
        this.documentsApi.presign(file.name, mimeType, file.size)
      );

      this.stage.set('uploading');
      await this.uploadWithProgress(presigned.url, file, mimeType);

      this.stage.set('completing');
      this.progress.set(100);
      const completed = await firstValueFrom(
        this.documentsApi.complete({
          key: presigned.key,
          fileName: file.name,
          mimeType,
          title: this.title().trim() || undefined,
          tags: this.tags().length > 0 ? this.tags() : undefined
        })
      );

      const createdNote: Note = {
        ...completed.note,
        documents: [completed.document]
      };

      this.stage.set('idle');
      this.uploaded.emit(createdNote);
    } catch (err) {
      const failedStage = this.stage();
      this.stage.set('idle');
      this.progress.set(0);
      if (failedStage === 'uploading') {
        this.error.set(
          'Failed to upload file to cloud storage. Check your connection or bucket CORS settings.'
        );
      } else {
        this.error.set(extractErrorMessage(err));
      }
    }
  }

  // Reads the .md text in the browser and saves it as a normal markdown note (no storage upload).
  private async importMarkdown(file: File): Promise<void> {
    this.stage.set('completing');
    try {
      const content = await file.text();
      const note = await firstValueFrom(
        this.notesApi.create({
          title: this.title().trim() || file.name,
          content,
          contentType: 'markdown',
          tags: this.tags()
        })
      );
      this.stage.set('idle');
      this.uploaded.emit(note);
    } catch (err) {
      this.stage.set('idle');
      this.error.set(extractErrorMessage(err));
    }
  }

  private uploadWithProgress(
    signedUrl: string,
    file: File,
    mimeType: AllowedDocumentMimeType
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      this.documentsApi.uploadToStorage(signedUrl, file, mimeType).subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            this.progress.set(Math.min(99, Math.round((event.loaded / event.total) * 100)));
          } else if (event.type === HttpEventType.Response) {
            this.progress.set(100);
            resolve();
          }
        },
        error: (err) => reject(err)
      });
    });
  }

  private handleFile(file: File): void {
    this.error.set(null);

    const mimeType = this.detectMimeType(file);
    if (!mimeType) {
      this.error.set('Only PDF (.pdf), plain text (.txt) and Markdown (.md) files are supported.');
      return;
    }

    const maxBytes = this.maxBytesFor(mimeType);
    if (file.size === 0) {
      this.error.set('This file is empty.');
      return;
    }
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      this.error.set(`File is too large. Max size is ${maxMb} MB for ${this.typeLabel(mimeType)}.`);
      return;
    }

    this.selectedFile.set(file);
    this.resolvedMimeType.set(mimeType);
    if (!this.title().trim()) {
      const baseTitle = file.name.replace(/\.[^.]+$/, '').trim();
      this.title.set(baseTitle || file.name);
    }
  }

  typeLabel(mimeType: UploadMimeType): string {
    if (mimeType === 'application/pdf') return 'PDF';
    if (mimeType === 'text/markdown') return 'Markdown';
    return 'TXT';
  }

  private maxBytesFor(mimeType: UploadMimeType): number {
    if (mimeType === 'application/pdf') return MAX_PDF_BYTES;
    if (mimeType === 'text/markdown') return MAX_MD_BYTES;
    return MAX_TXT_BYTES;
  }

  private detectMimeType(file: File): UploadMimeType | null {
    const lower = file.name.toLowerCase();
    if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
      return 'application/pdf';
    }
    if (file.type === 'text/plain' || lower.endsWith('.txt')) {
      return 'text/plain';
    }
    if (file.type === 'text/markdown' || lower.endsWith('.md')) {
      return 'text/markdown';
    }
    return null;
  }
}

import { HttpEventType } from '@angular/common/http';
import { Component, EventEmitter, HostListener, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Note } from '../../../core/models/note.model';
import { AllowedDocumentMimeType, DocumentsService } from '../../../core/services/documents.service';
import { extractErrorMessage } from '../../../shared/utils/error.util';

type UploadStage = 'idle' | 'presigning' | 'uploading' | 'completing';

const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_TXT_BYTES = 2 * 1024 * 1024;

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

  readonly selectedFile = signal<File | null>(null);
  readonly resolvedMimeType = signal<AllowedDocumentMimeType | null>(null);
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
      this.error.set('Only PDF (.pdf) and plain text (.txt) files are supported.');
      return;
    }

    const maxBytes = mimeType === 'application/pdf' ? MAX_PDF_BYTES : MAX_TXT_BYTES;
    if (file.size === 0) {
      this.error.set('This file is empty.');
      return;
    }
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      this.error.set(`File is too large. Max size is ${maxMb} MB for ${mimeType === 'application/pdf' ? 'PDF' : 'TXT'}.`);
      return;
    }

    this.selectedFile.set(file);
    this.resolvedMimeType.set(mimeType);
    if (!this.title().trim()) {
      const baseTitle = file.name.replace(/\.[^.]+$/, '').trim();
      this.title.set(baseTitle || file.name);
    }
  }

  private detectMimeType(file: File): AllowedDocumentMimeType | null {
    const lower = file.name.toLowerCase();
    if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
      return 'application/pdf';
    }
    if (file.type === 'text/plain' || lower.endsWith('.txt')) {
      return 'text/plain';
    }
    return null;
  }
}

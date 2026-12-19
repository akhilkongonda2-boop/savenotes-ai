import { Component, computed, inject, input, signal } from '@angular/core';
import { IndexingStatus, NoteDocument } from '../../../core/models/note.model';
import { DocumentsService } from '../../../core/services/documents.service';
import { ToastService } from '../../../core/services/toast.service';
import { extractErrorMessage } from '../../../shared/utils/error.util';

@Component({
  selector: 'app-document-banner',
  standalone: true,
  templateUrl: './document-banner.component.html',
  styleUrl: './document-banner.component.css'
})
export class DocumentBannerComponent {
  readonly document = input.required<NoteDocument>();
  readonly indexingStatus = input.required<IndexingStatus>();

  private readonly documentsApi = inject(DocumentsService);
  private readonly toast = inject(ToastService);

  readonly downloading = signal(false);

  readonly isPdf = computed(() => this.document().mimeType === 'application/pdf');

  readonly formattedSize = computed(() => {
    const bytes = Number(this.document().fileSize) || 0;
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  });

  readonly statusText = computed(() => {
    const idx = this.indexingStatus();
    const ext = this.document().extractionStatus;
    if (idx === 'completed') {
      return 'Extracted & AI Ready';
    }
    if (idx === 'failed') {
      return ext === 'failed' ? 'Extraction failed' : 'Indexing failed';
    }
    if (ext === 'pending' || ext === 'processing') {
      return 'Extracting text...';
    }
    return 'Indexing for AI...';
  });

  download(): void {
    if (this.downloading()) {
      return;
    }
    this.downloading.set(true);
    this.documentsApi.getDownloadUrl(this.document().id).subscribe({
      next: ({ url }) => {
        this.downloading.set(false);
        const link = window.document.createElement('a');
        link.href = url;
        link.download = this.document().originalFilename;
        link.rel = 'noopener';
        link.click();
      },
      error: (err) => {
        this.downloading.set(false);
        this.toast.error(extractErrorMessage(err));
      }
    });
  }
}

import { Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { IndexingStatus, NoteDocument } from '../../../core/models/note.model';
import { DocumentsService } from '../../../core/services/documents.service';
import { extractErrorMessage } from '../../../shared/utils/error.util';

// Read-only viewer for uploaded PDF/TXT notes. Shows the original file inline;
// the extracted text stays in the database for Ask AI and is not displayed.
@Component({
  selector: 'app-document-viewer',
  standalone: true,
  templateUrl: './document-viewer.component.html',
  styleUrl: './document-viewer.component.css'
})
export class DocumentViewerComponent implements OnDestroy {
  readonly document = input.required<NoteDocument>();
  readonly indexingStatus = input.required<IndexingStatus>();
  // When set (from a citation), the PDF opens at this page.
  readonly page = input<number | null>(null);
  // Changing this id re-creates the iframe, so the browser always navigates to #page=N.
  // A fragment-only change on an already-loaded PDF is ignored by the browser's PDF viewer.
  readonly jumpId = input(0);

  private readonly documentsApi = inject(DocumentsService);
  private readonly sanitizer = inject(DomSanitizer);
  private sub?: Subscription;

  private readonly rawUrl = signal<string | null>(null);
  private loadedDocId: string | null = null;
  private fetchedAt = 0;
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  // Refresh before the 5-minute B2 presigned URL expires.
  private static readonly MAX_URL_AGE_MS = 4 * 60 * 1000;

  // One iframe, keyed by jumpId in the template. Empty while the preview URL is loading.
  readonly frames = computed<{ key: number; src: SafeResourceUrl }[]>(() => {
    const url = this.rawUrl();
    if (!url) {
      return [];
    }
    const page = this.page();
    const src = this.sanitizer.bypassSecurityTrustResourceUrl(page ? `${url}#page=${page}` : url);
    return [{ key: this.jumpId(), src }];
  });

  constructor() {
    effect(() => {
      const documentId = this.document().id;
      // Track jumpId so a citation click on an already-open PDF refreshes an expired URL.
      this.jumpId();
      untracked(() => {
        const isExpired = Date.now() - this.fetchedAt >= DocumentViewerComponent.MAX_URL_AGE_MS;
        if (documentId !== this.loadedDocId || !this.rawUrl() || isExpired) {
          this.loadPreview(documentId);
        }
      });
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  reload(): void {
    this.loadPreview(this.document().id);
  }

  private loadPreview(documentId: string): void {
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.rawUrl.set(null);

    // Presigned URLs expire after 5 minutes; fetch a fresh one each time the viewer opens.
    this.loadedDocId = documentId;
    this.sub = this.documentsApi.getPreviewUrl(documentId).subscribe({
      next: ({ url }) => {
        this.fetchedAt = Date.now();
        this.rawUrl.set(url);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Could not load the file preview.'));
        this.loading.set(false);
      }
    });
  }
}

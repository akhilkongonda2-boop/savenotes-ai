import { Component, OnDestroy, OnInit, inject, input, signal } from '@angular/core';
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
export class DocumentViewerComponent implements OnInit, OnDestroy {
  readonly document = input.required<NoteDocument>();
  readonly indexingStatus = input.required<IndexingStatus>();

  private readonly documentsApi = inject(DocumentsService);
  private readonly sanitizer = inject(DomSanitizer);
  private sub?: Subscription;

  readonly previewUrl = signal<SafeResourceUrl | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.loadPreview();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  reload(): void {
    this.loadPreview();
  }

  private loadPreview(): void {
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.previewUrl.set(null);

    // Presigned URLs expire after 5 minutes; fetch a fresh one each time the viewer opens.
    this.sub = this.documentsApi.getPreviewUrl(this.document().id).subscribe({
      next: ({ url }) => {
        this.previewUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Could not load the file preview.'));
        this.loading.set(false);
      }
    });
  }
}

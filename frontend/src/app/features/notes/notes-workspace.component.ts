import {
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ContentType, IndexingStatus, Note, PaginationMeta } from '../../core/models/note.model';
import { AuthService } from '../../core/services/auth.service';
import { AskCitation } from '../../core/services/ai.service';
import { NotesService } from '../../core/services/notes.service';
import { NoteIndexingStatusEvent, RealtimeService } from '../../core/services/realtime.service';
import { ToastService } from '../../core/services/toast.service';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { buildHighlightHtml, findPassageRange } from '../../shared/utils/citation-highlight.util';
import { extractErrorMessage } from '../../shared/utils/error.util';
import { renderMarkdown } from '../../shared/utils/markdown.util';
import { AppRailComponent } from '../../shared/components/app-rail/app-rail.component';
import { AskDrawerComponent } from './ask-drawer/ask-drawer.component';
import { DocumentBannerComponent } from './document-banner/document-banner.component';
import { DocumentViewerComponent } from './document-viewer/document-viewer.component';
import { UploadModalComponent } from './upload-modal/upload-modal.component';

type MarkdownViewMode = 'write' | 'split' | 'preview';
type FilterType = 'all' | ContentType;

// Set when the user opens a citation from Ask AI. Cleared when they pick another note.
interface CitationTarget {
  // Changes on every click, so the PDF viewer reloads even when the page is the same.
  id: number;
  noteId: string;
  noteTitle: string;
  text: string;
  // PDF citations open the file at this page; text notes highlight the passage instead.
  page: number | null;
}

const THEME_KEY = 'savenotes_theme';

@Component({
  selector: 'app-notes-workspace',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    AppRailComponent,
    AskDrawerComponent,
    DocumentBannerComponent,
    DocumentViewerComponent,
    UploadModalComponent
  ],
  templateUrl: './notes-workspace.component.html',
  styleUrl: './notes-workspace.component.css'
})
export class NotesWorkspaceComponent implements OnInit, OnDestroy {
  private readonly notesApi = inject(NotesService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly realtime = inject(RealtimeService);
  private readonly subscriptions = new Subscription();
  private readonly searchSubject = new Subject<string>();
  private readonly injector = inject(Injector);

  readonly highlightMirror = viewChild<ElementRef<HTMLElement>>('highlightMirror');
  readonly citationTarget = signal<CitationTarget | null>(null);
  private citationSeq = 0;

  readonly pageSizeOptions = [5, 10, 20, 50];
  readonly pageSize = signal(10);

  readonly user = this.auth.user;
  readonly notes = signal<Note[]>([]);
  readonly pagination = signal<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
    hasMore: false
  });
  readonly loadingList = signal(true);
  readonly loadingStarter = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly bulkDeleting = signal(false);

  // Inline sidebar rename state
  readonly renamingNoteId = signal<string | null>(null);
  readonly renamingTitle = signal('');
  readonly savingRename = signal(false);

  // Bulk selection state
  readonly selectionMode = signal(false);
  readonly selectedIds = signal<Set<string>>(new Set());
  readonly showBulkDeleteModal = signal(false);

  readonly selectedCount = computed(() => this.selectedIds().size);
  readonly allVisibleSelected = computed(() => {
    const visible = this.filteredNotes();
    const selected = this.selectedIds();
    return visible.length > 0 && visible.every((n) => selected.has(n.id));
  });

  // Filters
  readonly searchQuery = signal('');
  readonly selectedTypeFilter = signal<FilterType>('all');

  // Selection & draft state
  readonly activeNoteId = signal<string | null>(null);
  // Holds the open note directly so navigating to an off-page note or changing
  // sidebar pages does not clear the editor when `notes()` is replaced.
  readonly openedNote = signal<Note | null>(null);
  readonly isCreatingNew = signal(false);
  readonly draftTitle = signal('');
  readonly draftContent = signal('');
  readonly draftContentType = signal<ContentType>('text');
  readonly maxTags = 4;
  readonly maxTagLength = 24;

  readonly draftTags = signal<string[]>([]);
  readonly tagInput = signal('');

  // UI state
  readonly markdownMode = signal<MarkdownViewMode>('preview');
  readonly sidebarOpen = signal(false);
  readonly sidebarCollapsed = signal(false);
  readonly showDeleteModal = signal(false);
  readonly pendingDeleteNoteId = signal<string | null>(null);
  readonly showUploadModal = signal(false);
  readonly sizeMenuOpen = signal(false);
  readonly typeMenuOpen = signal(false);
  readonly darkMode = signal(false);

  readonly contentTypeOptions: { value: ContentType; label: string }[] = [
    { value: 'text', label: 'Text' },
    { value: 'markdown', label: 'Markdown' },
    { value: 'code_snippet', label: 'Code Snippet' }
  ];

  readonly activeNote = computed(() => {
    const id = this.activeNoteId();
    if (!id) {
      return null;
    }
    const inPage = this.notes().find((n) => n.id === id);
    if (inPage) {
      return inPage;
    }
    const opened = this.openedNote();
    return opened?.id === id ? opened : null;
  });

  readonly activeDocument = computed(() => {
    const note = this.activeNote();
    return note?.documents?.[0] ?? null;
  });

  readonly showEditor = computed(() => this.isCreatingNew() || this.activeNote() !== null);

  readonly hasActiveFilter = computed(
    () => this.searchQuery().trim().length > 0 || this.selectedTypeFilter() !== 'all'
  );

  // Server applies `q` and `contentType` across all pages; `notes()` is already filtered.
  readonly filteredNotes = computed(() => this.notes());

  readonly hasUnsavedChanges = computed(() => {
    if (this.isCreatingNew()) {
      return (
        this.draftTitle().trim().length > 0 ||
        this.draftContent().trim().length > 0 ||
        this.draftTags().length > 0
      );
    }

    const note = this.activeNote();
    if (!note) {
      return false;
    }

    return (
      this.draftTitle() !== note.title ||
      this.draftContent() !== note.content ||
      this.draftContentType() !== note.contentType ||
      !this.sameTags(this.draftTags(), note.tags)
    );
  });

  readonly markdownPreviewHtml = computed<SafeHtml>(() => {
    return this.sanitizer.bypassSecurityTrustHtml(renderMarkdown(this.draftContent()));
  });

  // The cited passage inside the note text, matched against what the user is looking at.
  readonly highlightRange = computed(() => {
    const target = this.citationTarget();
    if (!target || target.page !== null || this.isCreatingNew() || target.noteId !== this.activeNoteId()) {
      return null;
    }
    return findPassageRange(this.draftContent(), target.text);
  });

  readonly highlightHtml = computed<SafeHtml | null>(() => {
    const range = this.highlightRange();
    if (!range) {
      return null;
    }
    return this.sanitizer.bypassSecurityTrustHtml(buildHighlightHtml(this.draftContent(), range));
  });

  readonly citationPage = computed(() => {
    const target = this.citationTarget();
    return target && target.noteId === this.activeNoteId() ? target.page : null;
  });

  readonly citationJumpId = computed(() => {
    const target = this.citationTarget();
    return target && target.noteId === this.activeNoteId() ? target.id : 0;
  });

  readonly citationBanner = computed<string | null>(() => {
    const target = this.citationTarget();
    if (!target || target.noteId !== this.activeNoteId() || this.isCreatingNew()) {
      return null;
    }
    if (target.page !== null) {
      return `Opened "${target.noteTitle}" on page ${target.page}`;
    }
    return this.highlightRange() ? `Highlighted passage from "${target.noteTitle}"` : null;
  });

  readonly pageNumbers = computed(() => {
    const total = this.pagination().totalPages;
    return Array.from({ length: total }, (_, idx) => idx + 1);
  });

  readonly pageRangeLabel = computed(() => {
    const { page, limit, total } = this.pagination();
    if (total === 0) return '0 of 0';
    const start = (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);
    return `${start}–${end} of ${total}`;
  });

  ngOnInit(): void {
    this.initTheme();
    const initialNoteId = this.route.snapshot.paramMap.get('id');
    const createNew = !initialNoteId && Boolean(history.state?.createNew);
    const pendingCitation = history.state?.citation as AskCitation | undefined;
    if (createNew) {
      this.isCreatingNew.set(true);
    }
    this.loadNotes(!initialNoteId && !createNew);

    this.subscriptions.add(
      this.route.paramMap.subscribe((params) => {
        const routeNoteId = params.get('id');
        if (routeNoteId && routeNoteId !== this.activeNoteId()) {
          if (pendingCitation && pendingCitation.noteId === routeNoteId) {
            this.onCitationOpen(pendingCitation);
          } else {
            this.selectNoteById(routeNoteId, undefined, false);
          }
        } else if (!routeNoteId && this.activeNoteId() && !this.isCreatingNew()) {
          this.activeNoteId.set(null);
          this.openedNote.set(null);
        }
      })
    );

    this.subscriptions.add(
      this.searchSubject.pipe(debounceTime(250), distinctUntilChanged()).subscribe(() => {
        this.loadNotes(false, 1);
      })
    );

    this.subscriptions.add(
      this.realtime.statusEvents$.subscribe((event) => this.applyIndexingStatus(event))
    );
    this.subscriptions.add(
      this.realtime.reconnected$.subscribe(() => this.refreshSilently())
    );
    this.realtime.connect();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.realtime.disconnect();
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      if (this.showEditor()) {
        // Block the browser's "Save page" dialog, but only save edits to existing notes.
        // New drafts are created with the Create Note button.
        event.preventDefault();
        if (!this.isCreatingNew()) {
          this.saveNote();
        }
      }
    } else if (event.key === 'Escape' && (this.sizeMenuOpen() || this.typeMenuOpen())) {
      this.sizeMenuOpen.set(false);
      this.typeMenuOpen.set(false);
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.sizeMenuOpen()) {
      this.sizeMenuOpen.set(false);
    }
    if (this.typeMenuOpen()) {
      this.typeMenuOpen.set(false);
    }
  }

  toggleSizeMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.typeMenuOpen.set(false);
    this.sizeMenuOpen.update((open) => !open);
  }

  toggleTypeMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.sizeMenuOpen.set(false);
    this.typeMenuOpen.update((open) => !open);
  }

  selectContentType(value: ContentType): void {
    this.draftContentType.set(value);
    this.typeMenuOpen.set(false);
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.searchSubject.next(value.trim());
  }

  onTypeFilterChange(value: FilterType): void {
    if (this.selectedTypeFilter() === value) {
      return;
    }
    this.selectedTypeFilter.set(value);
    this.loadNotes(false, 1);
  }

  private currentListFilters(): { q?: string; contentType?: ContentType } {
    const q = this.searchQuery().trim();
    const typeFilter = this.selectedTypeFilter();
    return {
      ...(q ? { q } : {}),
      ...(typeFilter !== 'all' ? { contentType: typeFilter } : {})
    };
  }

  loadNotes(selectFirst = false, page = this.pagination().page): void {
    this.loadingList.set(true);

    this.notesApi.list(page, this.pageSize(), this.currentListFilters()).subscribe({
      next: ({ notes, pagination }) => {
        this.notes.set(notes);
        this.pagination.set(pagination);
        this.loadingList.set(false);

        if (selectFirst && notes.length > 0 && !this.isCreatingNew() && !this.activeNoteId()) {
          this.selectNote(notes[0]);
        }
      },
      error: (err) => {
        this.loadingList.set(false);
        this.toast.error(extractErrorMessage(err, 'Failed to load notes.'));
      }
    });
  }

  goToPage(page: number): void {
    const { totalPages, page: currentPage } = this.pagination();
    if (page < 1 || page > totalPages || page === currentPage || this.loadingList()) {
      return;
    }
    this.loadNotes(false, page);
  }

  onPageSizeChange(size: number): void {
    this.sizeMenuOpen.set(false);
    const nextSize = Number(size);
    if (!nextSize || nextSize === this.pageSize()) {
      return;
    }
    this.pageSize.set(nextSize);
    this.loadNotes(false, 1);
  }

  selectNote(note: Note, syncUrl = true): void {
    this.citationTarget.set(null);
    this.isCreatingNew.set(false);
    this.activeNoteId.set(note.id);
    this.openedNote.set(note);
    this.draftTitle.set(note.title);
    this.draftContent.set(note.content);
    this.draftContentType.set(note.contentType);
    this.draftTags.set([...note.tags]);
    this.tagInput.set('');
    this.sidebarOpen.set(false);
    if (note.contentType === 'markdown') {
      this.markdownMode.set('preview');
    }

    if (syncUrl && this.route.snapshot.paramMap.get('id') !== note.id) {
      void this.router.navigate(['/notes', note.id]);
    }
  }

  selectNoteById(noteId: string, onSelected?: () => void, syncUrl = true): void {
    const existing = this.notes().find((n) => n.id === noteId);
    if (existing) {
      this.selectNote(existing, syncUrl);
      onSelected?.();
      return;
    }

    this.notesApi.getOne(noteId).subscribe({
      next: (note) => {
        this.notes.update((list) =>
          list.some((n) => n.id === note.id)
            ? list.map((n) => (n.id === note.id ? note : n))
            : list
        );
        this.selectNote(note, syncUrl);
        onSelected?.();
      },
      error: (err) => {
        this.toast.error(extractErrorMessage(err, 'Could not open note.'));
        if (this.route.snapshot.paramMap.get('id') === noteId) {
          void this.router.navigate(['/notes'], { replaceUrl: true });
        }
      }
    });
  }

  // Opens the cited note. PDFs jump to the cited page; text notes get the passage highlighted.
  onCitationOpen(citation: AskCitation): void {
    const showTarget = () => {
      const isPdf = this.draftContentType() === 'document';

      if (!isPdf && !findPassageRange(this.draftContent(), citation.text)) {
        this.toast.info("This passage has changed since it was indexed, so it can't be highlighted.");
        return;
      }

      this.citationSeq += 1;
      this.citationTarget.set({
        id: this.citationSeq,
        noteId: citation.noteId,
        noteTitle: citation.noteTitle,
        text: citation.text,
        page: isPdf ? (citation.pageNumber ?? null) : null
      });

      if (!isPdf) {
        // The highlight lives in the editor text, so make sure the editor is visible.
        if (this.markdownMode() === 'preview') {
          this.markdownMode.set('split');
        }
        afterNextRender(() => this.scrollToHighlight(), { injector: this.injector });
      }
    };

    // Re-selecting the open note would reload its draft and discard unsaved edits.
    if (!this.isCreatingNew() && this.activeNoteId() === citation.noteId) {
      showTarget();
      return;
    }
    this.selectNoteById(citation.noteId, showTarget);
  }

  clearCitationTarget(): void {
    this.citationTarget.set(null);
  }

  // Centers the highlight in the overlay, then copies the scroll position to the textarea
  // so the text the user sees lines up with the colored passage.
  private scrollToHighlight(): void {
    const mirror = this.highlightMirror()?.nativeElement;
    const mark = mirror?.querySelector('mark');
    if (!mirror || !mark) {
      return;
    }

    mirror.scrollTop = Math.max(0, mark.offsetTop - (mirror.clientHeight - mark.offsetHeight) / 2);
    const textarea = mirror.parentElement?.querySelector('textarea');
    if (textarea) {
      textarea.scrollTop = mirror.scrollTop;
    }
  }

  onContentScroll(event: Event): void {
    const mirror = this.highlightMirror()?.nativeElement;
    if (mirror) {
      const source = event.target as HTMLElement;
      mirror.scrollTop = source.scrollTop;
      mirror.scrollLeft = source.scrollLeft;
    }
  }

  loadStarterNotes(): void {
    if (this.loadingStarter()) {
      return;
    }

    this.loadingStarter.set(true);
    this.notesApi.loadStarter().subscribe({
      next: ({ notes, createdCount }) => {
        this.loadingStarter.set(false);
        if (createdCount === 0) {
          this.toast.info('Starter notes are already in your workspace.');
          this.loadNotes(true, 1);
          return;
        }
        this.toast.success(`Loaded ${createdCount} starter notes — indexing for AI`);
        this.loadNotes(false, 1);
        if (notes[0]) {
          this.selectNote(notes[0]);
        }
      },
      error: (err) => {
        this.loadingStarter.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not load starter notes.'));
      }
    });
  }

  startNewNote(): void {
    this.isCreatingNew.set(true);
    this.activeNoteId.set(null);
    this.openedNote.set(null);
    this.draftTitle.set('');
    this.draftContent.set('');
    this.draftContentType.set('text');
    this.draftTags.set([]);
    this.tagInput.set('');
    this.markdownMode.set('split');
    this.sidebarOpen.set(false);
    if (this.route.snapshot.paramMap.get('id')) {
      void this.router.navigate(['/notes'], { state: { createNew: true } });
    }
  }

  saveNote(): void {
    if (this.saving()) {
      return;
    }

    const title = this.draftTitle().trim();
    if (!title) {
      this.toast.error('Please enter a title for your note.');
      return;
    }

    const payload = {
      title,
      content: this.draftContent(),
      contentType: this.draftContentType(),
      tags: this.draftTags()
    };

    this.saving.set(true);

    if (this.isCreatingNew()) {
      this.notesApi.create(payload).subscribe({
        next: (created) => {
          this.notes.update((list) => [created, ...list]);
          this.pagination.update((p) => ({ ...p, total: p.total + 1 }));
          this.selectNote(created);
          this.saving.set(false);
          this.toast.success('Note created & queued for AI indexing');
        },
        error: (err) => {
          this.saving.set(false);
          this.toast.error(extractErrorMessage(err, 'Could not create note.'));
        }
      });
      return;
    }

    const id = this.activeNoteId();
    if (!id) {
      this.saving.set(false);
      return;
    }

    this.notesApi.update(id, payload).subscribe({
      next: (updated) => {
        this.notes.update((list) => {
          const rest = list.filter((n) => n.id !== updated.id);
          return [updated, ...rest];
        });
        if (this.activeNoteId() === updated.id) {
          this.openedNote.set(updated);
        }
        this.draftTitle.set(updated.title);
        this.draftContent.set(updated.content);
        this.draftContentType.set(updated.contentType);
        this.draftTags.set([...updated.tags]);
        this.saving.set(false);
        this.toast.success('Note saved');
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not save note.'));
      }
    });
  }

  toggleSelectionMode(): void {
    if (this.selectionMode()) {
      this.clearSelection();
    } else {
      this.selectionMode.set(true);
    }
  }

  isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  toggleSelectNote(id: string, event?: Event): void {
    event?.stopPropagation();
    this.selectedIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    if (this.selectedIds().size > 0 && !this.selectionMode()) {
      this.selectionMode.set(true);
    }
  }

  toggleSelectAllVisible(): void {
    const visible = this.filteredNotes();
    if (visible.length === 0) {
      return;
    }
    const allSelected = this.allVisibleSelected();
    this.selectedIds.update((prev) => {
      const next = new Set(prev);
      for (const note of visible) {
        if (allSelected) {
          next.delete(note.id);
        } else {
          next.add(note.id);
        }
      }
      return next;
    });
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
    this.selectionMode.set(false);
    this.showBulkDeleteModal.set(false);
  }

  startRenameNote(note: Note, event?: Event): void {
    event?.stopPropagation();
    this.renamingNoteId.set(note.id);
    this.renamingTitle.set(note.title);
  }

  cancelRenameNote(): void {
    this.renamingNoteId.set(null);
    this.renamingTitle.set('');
  }

  onRenameNoteKeyDown(event: KeyboardEvent, note: Note): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.saveRenameNote(note);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelRenameNote();
    }
  }

  saveRenameNote(note: Note): void {
    const nextTitle = this.renamingTitle().trim();
    if (!nextTitle || nextTitle === note.title || this.savingRename()) {
      this.cancelRenameNote();
      return;
    }

    this.savingRename.set(true);
    this.notesApi.update(note.id, { title: nextTitle }).subscribe({
      next: (updated) => {
        this.notes.update((list) => list.map((n) => (n.id === updated.id ? updated : n)));
        if (this.openedNote()?.id === updated.id) {
          this.openedNote.set(updated);
        }
        if (this.activeNoteId() === updated.id) {
          this.draftTitle.set(updated.title);
        }
        this.savingRename.set(false);
        this.cancelRenameNote();
        this.toast.success('Note renamed');
      },
      error: (err) => {
        this.savingRename.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not rename note.'));
      }
    });
  }

  onNoteCardClick(note: Note): void {
    if (this.selectionMode()) {
      this.toggleSelectNote(note.id);
      return;
    }
    this.selectNote(note);
  }

  confirmBulkDelete(): void {
    const ids = [...this.selectedIds()];
    if (ids.length === 0 || this.bulkDeleting()) {
      return;
    }

    this.bulkDeleting.set(true);
    this.notesApi.bulkDelete(ids).subscribe({
      next: (deletedCount) => {
        const deletedSet = new Set(ids);
        if (this.activeNoteId() && deletedSet.has(this.activeNoteId()!)) {
          this.activeNoteId.set(null);
          this.openedNote.set(null);
          if (this.route.snapshot.paramMap.get('id')) {
            void this.router.navigate(['/notes'], { replaceUrl: true });
          }
        }
        this.bulkDeleting.set(false);
        this.clearSelection();
        this.toast.success(
          deletedCount === 1 ? '1 note deleted' : `${deletedCount} notes deleted`
        );

        const currentPage = this.pagination().page;
        const remainingOnPage = this.notes().filter((n) => !deletedSet.has(n.id)).length;
        const targetPage = remainingOnPage === 0 && currentPage > 1 ? currentPage - 1 : currentPage;
        this.loadNotes(true, targetPage);
      },
      error: (err) => {
        this.bulkDeleting.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not delete selected notes.'));
      }
    });
  }

  requestDeleteNote(note: Note, event?: Event): void {
    event?.stopPropagation();
    this.pendingDeleteNoteId.set(note.id);
    this.showDeleteModal.set(true);
  }

  confirmDelete(): void {
    const id = this.pendingDeleteNoteId() ?? this.activeNoteId();
    if (!id || this.deleting()) {
      return;
    }

    this.deleting.set(true);
    this.notesApi.delete(id).subscribe({
      next: () => {
        const remaining = this.notes().filter((n) => n.id !== id);
        this.notes.set(remaining);
        this.pagination.update((p) => ({ ...p, total: Math.max(0, p.total - 1) }));
        this.deleting.set(false);
        this.showDeleteModal.set(false);
        this.pendingDeleteNoteId.set(null);
        this.toast.info('Note deleted');

        if (this.activeNoteId() === id) {
          if (remaining.length > 0) {
            this.selectNote(remaining[0]);
          } else {
            this.activeNoteId.set(null);
            this.openedNote.set(null);
            this.isCreatingNew.set(false);
            if (this.route.snapshot.paramMap.get('id')) {
              void this.router.navigate(['/notes'], { replaceUrl: true });
            }
          }
        }
      },
      error: (err) => {
        this.deleting.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not delete note.'));
      }
    });
  }

  onTagKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addTag();
    } else if (event.key === 'Backspace' && !this.tagInput() && this.draftTags().length > 0) {
      this.draftTags.update((tags) => tags.slice(0, -1));
    }
  }

  addTag(): void {
    const cleaned = this.tagInput()
      .replace(/,/g, '')
      .trim()
      .toLowerCase()
      .slice(0, this.maxTagLength);
    if (!cleaned) {
      this.tagInput.set('');
      return;
    }

    if (this.draftTags().length >= this.maxTags) {
      this.toast.info(`Maximum ${this.maxTags} tags per note`);
      this.tagInput.set('');
      return;
    }

    if (!this.draftTags().includes(cleaned)) {
      this.draftTags.update((tags) => [...tags, cleaned]);
    }
    this.tagInput.set('');
  }

  removeTag(tag: string): void {
    this.draftTags.update((tags) => tags.filter((t) => t !== tag));
  }

  toggleTheme(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light');
    try {
      localStorage.setItem(THEME_KEY, next ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }

  logout(): void {
    this.realtime.disconnect();
    this.auth.logout(true);
  }

  statusLabel(status: IndexingStatus): string {
    switch (status) {
      case 'completed':
        return 'AI Ready';
      case 'processing':
        return 'Indexing...';
      case 'failed':
        return 'Index failed';
      default:
        return 'Queued for AI';
    }
  }

  typeLabel(type: ContentType): string {
    switch (type) {
      case 'markdown':
        return 'Markdown';
      case 'code_snippet':
        return 'Code';
      case 'document':
        return 'Doc';
      default:
        return 'Text';
    }
  }

  relativeTime(iso: string): string {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay}d ago`;
    return new Date(iso).toLocaleDateString();
  }

  private initTheme(): void {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      const isDark = saved === 'dark';
      this.darkMode.set(isDark);
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }

  onDocumentUploaded(note: Note): void {
    this.showUploadModal.set(false);
    this.isCreatingNew.set(false);
    this.notes.update((list) => [note, ...list.filter((n) => n.id !== note.id)]);
    this.pagination.update((p) => ({ ...p, total: p.total + 1 }));
    this.selectNote(note);
    this.toast.success(
      note.contentType === 'markdown'
        ? 'Markdown note imported & queued for AI indexing.'
        : 'Document uploaded — extracting text & indexing for AI.'
    );
  }

  private applyIndexingStatus(event: NoteIndexingStatusEvent): void {
    const target =
      this.notes().find((n) => n.id === event.noteId) ??
      (this.openedNote()?.id === event.noteId ? this.openedNote() : null);

    this.notes.update((list) =>
      list.map((note) =>
        note.id === event.noteId && note.indexingStatus !== event.indexingStatus
          ? { ...note, indexingStatus: event.indexingStatus }
          : note
      )
    );

    this.openedNote.update((opened) =>
      opened && opened.id === event.noteId && opened.indexingStatus !== event.indexingStatus
        ? { ...opened, indexingStatus: event.indexingStatus }
        : opened
    );

    // For document notes, hydrate the newly extracted text and pageCount as soon as indexing finishes.
    if (
      target?.contentType === 'document' &&
      (event.indexingStatus === 'completed' || event.indexingStatus === 'failed')
    ) {
      this.notesApi.getOne(event.noteId).subscribe({
        next: (fresh) => {
          const wasActive = this.activeNoteId() === fresh.id;
          const hadUnsaved = this.hasUnsavedChanges();
          this.notes.update((list) => list.map((n) => (n.id === fresh.id ? fresh : n)));
          this.openedNote.update((opened) => (opened?.id === fresh.id ? fresh : opened));
          if (wasActive && !hadUnsaved) {
            this.draftContent.set(fresh.content);
          }
        },
        error: () => {
          // Silent: user can still refresh manually if offline.
        }
      });
    }
  }

  // Reloads the current page without the loading spinner, to pick up anything missed while offline.
  private refreshSilently(): void {
    const { page } = this.pagination();
    this.notesApi.list(page, this.pageSize(), this.currentListFilters()).subscribe({
      next: ({ notes, pagination }) => {
        this.notes.set(notes);
        this.pagination.set(pagination);
      },
      error: () => {
        // Silent: the next reconnect or user action will try again.
      }
    });
  }

  private sameTags(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    return a.every((val, idx) => val === b[idx]);
  }
}

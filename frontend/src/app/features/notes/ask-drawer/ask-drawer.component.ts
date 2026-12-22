import { Component, EventEmitter, HostListener, Output, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Note } from '../../../core/models/note.model';
import { AiService, AskCitation } from '../../../core/services/ai.service';
import { extractErrorMessage } from '../../../shared/utils/error.util';
import { renderMarkdown } from '../../../shared/utils/markdown.util';

export type AskScope = 'all' | 'note';

// Note-level card shown under an answer, built from that answer's citations.
export interface AskNoteCard {
  noteId: string;
  title: string;
  snippet: string;
  similarity: number;
}

export interface AskMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  citations?: AskCitation[];
  // Rendered once when the answer arrives, so change detection doesn't rebuild it.
  html?: SafeHtml;
}

@Component({
  selector: 'app-ask-drawer',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './ask-drawer.component.html',
  styleUrl: './ask-drawer.component.css'
})
export class AskDrawerComponent {
  readonly notes = input<Note[]>([]);
  readonly activeNoteId = input<string | null>(null);
  @Output() selectNoteId = new EventEmitter<string>();
  // Opens the cited note and highlights the cited passage (or page, for PDFs).
  @Output() openCitation = new EventEmitter<AskCitation>();

  private readonly aiService = inject(AiService);
  private readonly sanitizer = inject(DomSanitizer);
  private nextId = 1;

  readonly isOpen = signal(false);
  readonly sessionId = signal<string | null>(null);
  readonly query = signal('');
  readonly loading = signal(false);
  readonly messages = signal<AskMessage[]>([]);
  readonly activeCitation = signal<AskCitation | null>(null);
  readonly scope = signal<AskScope>('all');
  readonly selectedScopeNoteId = signal<string>('');
  readonly noteMenuOpen = signal(false);

  // Draggable Ask AI button position (null = default bottom-right CSS position)
  readonly fabPos = signal<{ x: number; y: number } | null>(this.readSavedFabPos());
  readonly fabDragging = signal(false);
  private dragStartX = 0;
  private dragStartY = 0;
  private dragOriginX = 0;
  private dragOriginY = 0;
  private dragWidth = 110;
  private dragHeight = 42;
  private dragPointerId: number | null = null;
  private movedDuringDrag = false;
  private suppressNextClick = false;

  readonly selectedScopeNoteTitle = computed(() => {
    const id = this.selectedScopeNoteId();
    const note = this.notes().find((n) => n.id === id);
    return note?.title?.trim() || (this.notes().length === 0 ? 'No notes available' : 'Select a note');
  });

  readonly canSend = computed(() => {
    if (!this.query().trim() || this.loading()) {
      return false;
    }
    if (this.scope() === 'note') {
      return Boolean(this.selectedScopeNoteId());
    }
    return true;
  });

  readonly samplePrompts = [
    'Summarize my latest architecture notes',
    'Find code snippets about authentication',
    'What did I write about databases?'
  ];

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.noteMenuOpen()) {
      this.noteMenuOpen.set(false);
      return;
    }
    if (this.activeCitation()) {
      this.closeCitation();
      return;
    }
    if (this.isOpen()) {
      this.close();
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.noteMenuOpen()) {
      this.noteMenuOpen.set(false);
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    const pos = this.fabPos();
    if (pos) {
      this.fabPos.set(this.clampFabPos(pos.x, pos.y, this.dragWidth, this.dragHeight));
    }
  }

  onFabPointerDown(event: PointerEvent): void {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    this.dragPointerId = event.pointerId;
    this.dragStartX = event.clientX;
    this.dragStartY = event.clientY;
    this.dragOriginX = rect.left;
    this.dragOriginY = rect.top;
    this.dragWidth = rect.width;
    this.dragHeight = rect.height;
    this.movedDuringDrag = false;
    target.setPointerCapture(event.pointerId);
  }

  onFabPointerMove(event: PointerEvent): void {
    if (this.dragPointerId !== event.pointerId) {
      return;
    }
    const dx = event.clientX - this.dragStartX;
    const dy = event.clientY - this.dragStartY;
    if (!this.movedDuringDrag && Math.hypot(dx, dy) < 6) {
      return;
    }
    this.movedDuringDrag = true;
    this.fabDragging.set(true);
    const next = this.clampFabPos(
      this.dragOriginX + dx,
      this.dragOriginY + dy,
      this.dragWidth,
      this.dragHeight
    );
    this.fabPos.set(next);
  }

  onFabPointerUp(event: PointerEvent): void {
    if (this.dragPointerId !== event.pointerId) {
      return;
    }
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }
    this.dragPointerId = null;
    this.fabDragging.set(false);
    if (this.movedDuringDrag) {
      this.suppressNextClick = true;
      const pos = this.fabPos();
      if (pos) {
        try {
          localStorage.setItem('savenotes_ask_fab_pos', JSON.stringify(pos));
        } catch {
          // ignore storage errors
        }
      }
    }
  }

  onFabClick(): void {
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      return;
    }
    this.open();
  }

  private clampFabPos(x: number, y: number, width: number, height: number): { x: number; y: number } {
    const pad = 8;
    const bottomSafe = window.innerWidth <= 820 ? 68 : 12;
    const maxX = Math.max(pad, window.innerWidth - width - pad);
    const maxY = Math.max(pad, window.innerHeight - height - bottomSafe);
    return {
      x: Math.round(Math.min(Math.max(x, pad), maxX)),
      y: Math.round(Math.min(Math.max(y, pad), maxY))
    };
  }

  private readSavedFabPos(): { x: number; y: number } | null {
    try {
      const raw = localStorage.getItem('savenotes_ask_fab_pos');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return this.clampFabPos(parsed.x, parsed.y, 110, 42);
      }
    } catch {
      // ignore storage errors
    }
    return null;
  }

  open(): void {
    this.isOpen.set(true);
    const activeId = this.activeNoteId();
    if (activeId && this.notes().some((n) => n.id === activeId)) {
      this.scope.set('note');
      this.selectedScopeNoteId.set(activeId);
    } else {
      this.scope.set('all');
    }
  }

  setScope(nextScope: AskScope): void {
    const changed = nextScope !== this.scope();
    this.scope.set(nextScope);
    this.noteMenuOpen.set(false);
    if (nextScope === 'note') {
      this.syncDefaultScopeNote();
    }
    if (changed && this.sessionId()) {
      this.clearChat();
    }
  }

  toggleNoteMenu(event: Event): void {
    event.stopPropagation();
    if (this.notes().length === 0) {
      return;
    }
    this.noteMenuOpen.update((v) => !v);
  }

  selectScopeNote(noteId: string): void {
    const changed = noteId !== this.selectedScopeNoteId();
    this.selectedScopeNoteId.set(noteId);
    this.noteMenuOpen.set(false);
    if (changed && this.sessionId()) {
      this.clearChat();
    }
  }

  private syncDefaultScopeNote(): void {
    const notes = this.notes();
    const current = this.selectedScopeNoteId();
    if (current && notes.some((n) => n.id === current)) {
      return;
    }
    const active = this.activeNoteId();
    if (active && notes.some((n) => n.id === active)) {
      this.selectedScopeNoteId.set(active);
      return;
    }
    this.selectedScopeNoteId.set(notes[0]?.id ?? '');
  }

  close(): void {
    this.isOpen.set(false);
    this.activeCitation.set(null);
  }

  toggle(): void {
    this.isOpen.update((v) => !v);
  }

  clearChat(): void {
    this.sessionId.set(null);
    this.messages.set([]);
    this.activeCitation.set(null);
  }

  usePrompt(prompt: string): void {
    this.query.set(prompt);
    this.send();
  }

  onComposerKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  send(): void {
    const text = this.query().trim();
    const targetNoteId = this.scope() === 'note' ? this.selectedScopeNoteId() : undefined;
    if (!text || this.loading() || (this.scope() === 'note' && !targetNoteId)) {
      return;
    }

    this.messages.update((list) => [
      ...list,
      { id: this.nextId++, role: 'user', text }
    ]);
    this.query.set('');
    this.loading.set(true);

    const dispatch = (id: string) => {
      this.aiService.sendMessage(id, text, targetNoteId).subscribe({
        next: ({ assistantMessage }) => {
          const message: AskMessage = {
            id: this.nextId++,
            role: 'assistant',
            text: assistantMessage.content,
            citations: assistantMessage.citations
          };
          message.html = this.buildAnswerHtml(message);

          this.messages.update((list) => [...list, message]);
          this.loading.set(false);
        },
        error: (err) => {
          this.messages.update((list) => [
            ...list,
            {
              id: this.nextId++,
              role: 'assistant',
              text: `Sorry, I couldn't complete that request: ${extractErrorMessage(err)}`
            }
          ]);
          this.loading.set(false);
        }
      });
    };

    const existingSessionId = this.sessionId();
    if (existingSessionId) {
      dispatch(existingSessionId);
      return;
    }

    this.aiService.createChat(undefined, targetNoteId ?? null).subscribe({
      next: (created) => {
        this.sessionId.set(created.id);
        dispatch(created.id);
      },
      error: (err) => {
        this.messages.update((list) => [
          ...list,
          {
            id: this.nextId++,
            role: 'assistant',
            text: `Sorry, I couldn't start a saved chat: ${extractErrorMessage(err)}`
          }
        ]);
        this.loading.set(false);
      }
    });
  }

  // Markdown is escaped before formatting (see markdown.util.ts), so trusting the output is safe.
  // Each [n] that matches a citation becomes a clickable badge.
  private buildAnswerHtml(msg: AskMessage): SafeHtml {
    const labels = new Set((msg.citations ?? []).map((c) => c.label));
    const html = renderMarkdown(msg.text).replace(/\[(\d+)\]/g, (match, num: string) =>
      labels.has(Number(num))
        ? `<button type="button" class="cite-badge" data-label="${num}">${num}</button>`
        : match
    );
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  // Event delegation: the badges live inside innerHTML, so Angular bindings can't reach them.
  onAnswerClick(event: Event, msg: AskMessage): void {
    const badge = (event.target as HTMLElement).closest('.cite-badge');
    if (!badge) {
      return;
    }
    const label = Number(badge.getAttribute('data-label'));
    this.activeCitation.set(msg.citations?.find((c) => c.label === label) ?? null);
  }

  selectCitation(citation: AskCitation): void {
    this.activeCitation.set(citation);
  }

  closeCitation(): void {
    this.activeCitation.set(null);
  }

  noteCards(msg: AskMessage): AskNoteCard[] {
    const byNote = new Map<string, AskNoteCard>();
    for (const citation of msg.citations ?? []) {
      const existing = byNote.get(citation.noteId);
      if (!existing) {
        byNote.set(citation.noteId, {
          noteId: citation.noteId,
          title: citation.noteTitle,
          snippet: this.snippetOf(citation.text),
          similarity: citation.similarity
        });
      } else if (citation.similarity > existing.similarity) {
        existing.similarity = citation.similarity;
      }
    }
    return [...byNote.values()];
  }

  private snippetOf(text: string, max = 180): string {
    const collapsed = text.replace(/\s+/g, ' ').trim();
    return collapsed.length <= max ? collapsed : `${collapsed.slice(0, max - 1).trimEnd()}…`;
  }

  onComposerInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  openSource(noteId: string): void {
    this.selectNoteId.emit(noteId);
    this.close();
  }

  openCitationSource(citation: AskCitation): void {
    this.openCitation.emit(citation);
    this.close();
  }
}

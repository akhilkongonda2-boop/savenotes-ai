import {
  Component,
  ElementRef,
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
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  AiService,
  AskCitation,
  ChatMessage,
  ChatSession,
  ExpandMode
} from '../../core/services/ai.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AppRailComponent } from '../../shared/components/app-rail/app-rail.component';
import { extractErrorMessage } from '../../shared/utils/error.util';
import { renderMarkdown } from '../../shared/utils/markdown.util';

const THEME_KEY = 'savenotes_theme';

interface RenderedChatMessage extends ChatMessage {
  html?: SafeHtml;
}

@Component({
  selector: 'app-chats-workspace',
  standalone: true,
  imports: [FormsModule, AppRailComponent],
  templateUrl: './chats-workspace.component.html',
  styleUrl: './chats-workspace.component.css'
})
export class ChatsWorkspaceComponent implements OnInit, OnDestroy {
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly subscriptions = new Subscription();

  readonly user = this.auth.user;
  readonly darkMode = signal(false);
  readonly sidebarCollapsed = signal(typeof window !== 'undefined' && window.innerWidth <= 820);

  readonly chats = signal<ChatSession[]>([]);
  readonly loadingList = signal(true);
  readonly searchQuery = signal('');

  readonly activeChatId = signal<string | null>(null);
  readonly messages = signal<RenderedChatMessage[]>([]);
  readonly loadingMessages = signal(false);
  readonly sending = signal(false);
  readonly expandingMessageId = signal<string | null>(null);
  readonly query = signal('');
  readonly activeCitation = signal<AskCitation | null>(null);

  // Inline rename state (shared by sidebar & header)
  readonly editingChatId = signal<string | null>(null);
  readonly editingTitle = signal('');
  readonly savingRename = signal(false);

  // Delete confirmation modal state
  readonly pendingDeleteChat = signal<ChatSession | null>(null);
  readonly deletingChat = signal(false);

  readonly samplePrompts = [
    'Summarize my key notes',
    'What did I write about architecture?',
    'List action items from my notes'
  ];

  readonly expandOptions: { mode: ExpandMode; label: string }[] = [
    { mode: 'simple', label: 'Explain simply' },
    { mode: 'examples', label: 'Give examples' },
    { mode: 'detail', label: 'Explain in detail' }
  ];

  // The latest notes answer, if it found something. Expansions below it don't change the target.
  readonly expandTarget = computed(() => {
    const latest = this.messages()
      .filter((m) => m.sourceType !== 'general')
      .at(-1);
    return latest && this.isGrounded(latest) ? latest : null;
  });

  readonly activeChat = computed(() => {
    const id = this.activeChatId();
    return id ? (this.chats().find((c) => c.id === id) ?? null) : null;
  });

  readonly filteredChats = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) {
      return this.chats();
    }
    return this.chats().filter((c) => c.title.toLowerCase().includes(q));
  });

  ngOnInit(): void {
    this.initTheme();
    const initialId = this.route.snapshot.paramMap.get('id');
    const startFresh = Boolean(history.state?.['newChat']);
    this.loadChats(initialId, !startFresh);

    this.subscriptions.add(
      this.route.paramMap.subscribe((params) => {
        const id = params.get('id');
        if (id && id !== this.activeChatId()) {
          this.openChat(id, false);
        } else if (!id && this.activeChatId()) {
          this.activeChatId.set(null);
          this.messages.set([]);
          this.activeCitation.set(null);
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  loadChats(initialId: string | null, autoOpenFirst = true): void {
    this.loadingList.set(true);
    this.ai.listChats().subscribe({
      next: (list) => {
        this.chats.set(list);
        this.loadingList.set(false);
        if (initialId) {
          this.openChat(initialId, false);
        } else if (autoOpenFirst && list.length > 0) {
          this.openChat(list[0].id, true);
        }
      },
      error: (err) => {
        this.loadingList.set(false);
        this.toast.error(extractErrorMessage(err, 'Failed to load chats.'));
      }
    });
  }

  openChat(chatId: string, syncUrl = true): void {
    this.activeChatId.set(chatId);
    this.activeCitation.set(null);
    this.loadingMessages.set(true);
    if (typeof window !== 'undefined' && window.innerWidth <= 820) {
      this.sidebarCollapsed.set(true);
    }

    if (syncUrl && this.route.snapshot.paramMap.get('id') !== chatId) {
      void this.router.navigate(['/chats', chatId]);
    }

    this.ai.getChat(chatId).subscribe({
      next: ({ chat, messages }) => {
        this.upsertChat(chat);
        this.messages.set(messages.map((m) => this.decorateMessage(m)));
        this.loadingMessages.set(false);
        this.scrollToBottom();
      },
      error: (err) => {
        this.loadingMessages.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not load chat.'));
        if (this.route.snapshot.paramMap.get('id') === chatId) {
          void this.router.navigate(['/chats'], { replaceUrl: true });
        }
      }
    });
  }

  startNewChat(): void {
    this.activeChatId.set(null);
    this.messages.set([]);
    this.activeCitation.set(null);
    this.cancelRename();
    if (typeof window !== 'undefined' && window.innerWidth <= 820) {
      this.sidebarCollapsed.set(true);
    }
    if (this.route.snapshot.paramMap.get('id')) {
      void this.router.navigate(['/chats'], { state: { newChat: true } });
    }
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
    if (!text || this.sending()) {
      return;
    }

    this.sending.set(true);
    this.query.set('');
    this.activeCitation.set(null);

    const existingId = this.activeChatId();
    if (existingId) {
      this.dispatchMessage(existingId, text);
      return;
    }

    this.ai.createChat().subscribe({
      next: (created) => {
        this.chats.update((list) => [created, ...list]);
        this.activeChatId.set(created.id);
        void this.router.navigate(['/chats', created.id]);
        this.dispatchMessage(created.id, text);
      },
      error: (err) => {
        this.sending.set(false);
        this.query.set(text);
        this.toast.error(extractErrorMessage(err, 'Could not start chat.'));
      }
    });
  }

  private dispatchMessage(sessionId: string, text: string): void {
    const optimisticId = `temp-${Date.now()}`;
    const optimisticUser: RenderedChatMessage = {
      id: optimisticId,
      sessionId,
      role: 'user',
      content: text,
      citations: [],
      createdAt: new Date().toISOString()
    };
    this.messages.update((list) => [...list, optimisticUser]);
    this.scrollToBottom();

    this.ai.sendMessage(sessionId, text).subscribe({
      next: ({ chat, userMessage, assistantMessage }) => {
        this.upsertChat(chat, true);
        this.messages.update((list) => [
          ...list.filter((m) => m.id !== optimisticId),
          this.decorateMessage(userMessage),
          this.decorateMessage(assistantMessage)
        ]);
        this.sending.set(false);
        this.scrollToLast('.msg-user');
      },
      error: (err) => {
        this.messages.update((list) => list.filter((m) => m.id !== optimisticId));
        this.query.set(text);
        this.sending.set(false);
        this.toast.error(extractErrorMessage(err, 'Failed to get AI response.'));
      }
    });
  }

  startRename(chat: ChatSession, event?: Event): void {
    event?.stopPropagation();
    this.editingChatId.set(chat.id);
    this.editingTitle.set(chat.title);
  }

  cancelRename(event?: Event): void {
    event?.stopPropagation();
    this.editingChatId.set(null);
    this.editingTitle.set('');
  }

  onRenameKeyDown(event: KeyboardEvent, chatId: string): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.saveRename(chatId);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelRename();
    }
  }

  saveRename(chatId: string, event?: Event): void {
    event?.stopPropagation();
    const nextTitle = this.editingTitle().trim();
    if (!nextTitle || this.savingRename()) {
      this.cancelRename();
      return;
    }

    const current = this.chats().find((c) => c.id === chatId);
    if (current && current.title === nextTitle) {
      this.cancelRename();
      return;
    }

    this.savingRename.set(true);
    this.ai.renameChat(chatId, nextTitle).subscribe({
      next: (updated) => {
        this.upsertChat(updated);
        this.savingRename.set(false);
        this.cancelRename();
        this.toast.success('Chat renamed');
      },
      error: (err) => {
        this.savingRename.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not rename chat.'));
      }
    });
  }

  deleteChat(chat: ChatSession, event?: Event): void {
    event?.stopPropagation();
    this.pendingDeleteChat.set(chat);
  }

  confirmDeleteChat(): void {
    const chat = this.pendingDeleteChat();
    if (!chat || this.deletingChat()) {
      return;
    }

    this.deletingChat.set(true);
    this.ai.deleteChat(chat.id).subscribe({
      next: () => {
        const remaining = this.chats().filter((c) => c.id !== chat.id);
        this.chats.set(remaining);
        this.deletingChat.set(false);
        this.pendingDeleteChat.set(null);
        if (this.activeChatId() === chat.id) {
          if (remaining.length > 0) {
            this.openChat(remaining[0].id, true);
          } else {
            this.startNewChat();
          }
        }
        this.toast.info('Chat deleted');
      },
      error: (err) => {
        this.deletingChat.set(false);
        this.toast.error(extractErrorMessage(err, 'Could not delete chat.'));
      }
    });
  }

  onAnswerClick(event: MouseEvent, msg: RenderedChatMessage): void {
    const target = (event.target as HTMLElement | null)?.closest('.cite-badge') as HTMLElement | null;
    if (!target) {
      return;
    }
    const label = Number(target.dataset['label']);
    const match = msg.citations.find((c) => c.label === label);
    if (match) {
      this.activeCitation.set(match);
    }
  }

  selectCitation(cite: AskCitation): void {
    this.activeCitation.set(cite);
  }

  expandMessage(msg: RenderedChatMessage, mode: ExpandMode): void {
    const sessionId = this.activeChatId();
    if (!sessionId || this.expandingMessageId() || this.sending()) {
      return;
    }

    this.expandingMessageId.set(msg.id);
    this.scrollToBottom();
    this.ai.expandMessage(sessionId, msg.id, mode).subscribe({
      next: (res) => {
        this.expandingMessageId.set(null);
        this.upsertChat(res.chat);
        // The user may have opened another chat while this was loading.
        if (this.activeChatId() !== sessionId) {
          return;
        }
        this.messages.update((list) => [...list, this.decorateMessage(res.assistantMessage)]);
        this.scrollToLast('.msg-assistant');
      },
      error: (err) => {
        this.expandingMessageId.set(null);
        this.toast.error(extractErrorMessage(err, 'Could not generate explanation.'));
      }
    });
  }

  openNote(noteId: string): void {
    void this.router.navigate(['/notes', noteId]);
  }

  openCitationInNotes(cite: AskCitation): void {
    void this.router.navigate(['/notes', cite.noteId], { state: { citation: cite } });
  }

  // Requires a citation, so older "not found" messages saved without a status are excluded too.
  isGrounded(msg: RenderedChatMessage): boolean {
    return (
      msg.role === 'assistant' &&
      msg.sourceType !== 'general' &&
      msg.status !== 'not_found' &&
      msg.citations.length > 0
    );
  }

  private scrollToBottom(): void {
    afterNextRender(
      () => {
        const el = this.scroller()?.nativeElement;
        if (el) {
          el.scrollTop = el.scrollHeight;
        }
      },
      { injector: this.injector }
    );
  }

  // Puts the start of the newest matching message at the top, so long answers read from the beginning.
  private scrollToLast(selector: string): void {
    afterNextRender(
      () => {
        const rows = this.scroller()?.nativeElement.querySelectorAll(selector);
        rows?.[rows.length - 1]?.scrollIntoView({ block: 'start' });
      },
      { injector: this.injector }
    );
  }

  formatMessageTime(iso: string): string {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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

  toggleTheme(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light');
    try {
      localStorage.setItem(THEME_KEY, next ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }

  logout(): void {
    this.auth.logout(true);
  }

  private upsertChat(chat: ChatSession, moveToTop = false): void {
    this.chats.update((list) => {
      const rest = list.filter((c) => c.id !== chat.id);
      if (moveToTop) {
        return [chat, ...rest];
      }
      const idx = list.findIndex((c) => c.id === chat.id);
      if (idx === -1) {
        return [chat, ...list];
      }
      const copy = [...list];
      copy[idx] = chat;
      return copy;
    });
  }

  private decorateMessage(msg: ChatMessage): RenderedChatMessage {
    if (msg.role !== 'assistant') {
      return msg;
    }
    const labels = new Set(msg.citations.map((c) => c.label));
    const rendered = renderMarkdown(msg.content).replace(/\[(\d+)\]/g, (full, num) => {
      const n = Number(num);
      return labels.has(n)
        ? `<button type="button" class="cite-badge" data-label="${n}">${n}</button>`
        : full;
    });
    return {
      ...msg,
      html: this.sanitizer.bypassSecurityTrustHtml(rendered)
    };
  }

  private initTheme(): void {
    try {
      const isDark = localStorage.getItem(THEME_KEY) === 'dark';
      this.darkMode.set(isDark);
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }
}

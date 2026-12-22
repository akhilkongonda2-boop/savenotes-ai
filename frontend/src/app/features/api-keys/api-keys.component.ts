import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MCP_URL } from '../../core/config/api.config';
import { ApiKeyItem, ApiKeysService } from '../../core/services/api-keys.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AppRailComponent } from '../../shared/components/app-rail/app-rail.component';
import { extractErrorMessage } from '../../shared/utils/error.util';

const THEME_KEY = 'savenotes_theme';

export type KeyStatus = 'active' | 'expired' | 'revoked';

interface ExpiryOption {
  label: string;
  days: number | null;
}

@Component({
  selector: 'app-api-keys',
  standalone: true,
  imports: [FormsModule, AppRailComponent],
  templateUrl: './api-keys.component.html',
  styleUrl: './api-keys.component.css'
})
export class ApiKeysComponent implements OnInit {
  private readonly apiKeysApi = inject(ApiKeysService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly user = this.auth.user;
  readonly darkMode = signal(this.readStoredTheme());

  readonly keys = signal<ApiKeyItem[]>([]);
  readonly loading = signal(true);
  readonly creating = signal(false);
  readonly revokingId = signal<string | null>(null);
  readonly confirmingRevokeId = signal<string | null>(null);

  readonly keyName = signal('');
  readonly selectedExpiryDays = signal<number | null>(30);

  readonly newlyCreatedKey = signal<string | null>(null);
  readonly newlyCreatedKeyName = signal<string>('');
  readonly selectedClientTab = signal<'cursor' | 'codex'>('cursor');
  readonly copiedKey = signal(false);
  readonly copiedSnippet = signal(false);

  readonly expiryOptions: ExpiryOption[] = [
    { label: '7 days', days: 7 },
    { label: '30 days', days: 30 },
    { label: '90 days', days: 90 },
    { label: '1 year', days: 365 },
    { label: 'Never', days: null }
  ];

  readonly activeCount = computed(
    () => this.keys().filter((k) => this.getStatus(k) === 'active').length
  );

  readonly mcpConfigSnippet = computed(() => {
    const key = this.newlyCreatedKey() ?? 'sn_your_api_key_here';
    return JSON.stringify(
      {
        mcpServers: {
          savenotes: {
            type: 'http',
            url: MCP_URL,
            headers: {
              Authorization: `Bearer ${key}`
            }
          }
        }
      },
      null,
      2
    );
  });

  readonly codexConfigSnippet = computed(() => {
    const key = this.newlyCreatedKey() ?? 'sn_your_api_key_here';
    return `[mcp_servers.savenotes]\nurl = "${MCP_URL}"\nhttp_headers = { Authorization = "Bearer ${key}" }`;
  });

  readonly activeSnippet = computed(() =>
    this.selectedClientTab() === 'cursor' ? this.mcpConfigSnippet() : this.codexConfigSnippet()
  );

  ngOnInit(): void {
    this.applyTheme(this.darkMode());
    this.loadKeys();
  }

  loadKeys(): void {
    this.loading.set(true);
    this.apiKeysApi.list().subscribe({
      next: (items) => {
        this.keys.set(items);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(extractErrorMessage(err, 'Failed to load API keys'));
      }
    });
  }

  createKey(): void {
    const name = this.keyName().trim();
    if (!name || this.creating()) {
      return;
    }

    this.creating.set(true);
    this.apiKeysApi
      .create({
        name,
        expiresInDays: this.selectedExpiryDays()
      })
      .subscribe({
        next: (res) => {
          this.creating.set(false);
          this.keyName.set('');
          this.newlyCreatedKey.set(res.key);
          this.newlyCreatedKeyName.set(res.apiKey.name);
          this.copiedKey.set(false);
          this.copiedSnippet.set(false);
          this.keys.update((list) => [res.apiKey, ...list]);
          this.toast.success('API key generated');
        },
        error: (err) => {
          this.creating.set(false);
          this.toast.error(extractErrorMessage(err, 'Failed to generate API key'));
        }
      });
  }

  requestRevoke(id: string): void {
    this.confirmingRevokeId.set(id);
  }

  cancelRevoke(): void {
    this.confirmingRevokeId.set(null);
  }

  confirmRevoke(id: string): void {
    if (this.revokingId()) {
      return;
    }

    this.revokingId.set(id);
    this.apiKeysApi.revoke(id).subscribe({
      next: () => {
        const now = new Date().toISOString();
        this.keys.update((list) =>
          list.map((item) => (item.id === id ? { ...item, revokedAt: now } : item))
        );
        this.revokingId.set(null);
        this.confirmingRevokeId.set(null);
        this.toast.success('API key revoked');
      },
      error: (err) => {
        this.revokingId.set(null);
        this.toast.error(extractErrorMessage(err, 'Failed to revoke API key'));
      }
    });
  }

  dismissNewKey(): void {
    this.newlyCreatedKey.set(null);
    this.newlyCreatedKeyName.set('');
  }

  async copyText(value: string, kind: 'key' | 'snippet'): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      if (kind === 'key') {
        this.copiedKey.set(true);
        setTimeout(() => this.copiedKey.set(false), 2000);
      } else {
        this.copiedSnippet.set(true);
        setTimeout(() => this.copiedSnippet.set(false), 2000);
      }
      this.toast.success(
        kind === 'key'
          ? 'API key copied'
          : this.selectedClientTab() === 'cursor'
            ? 'Cursor mcp.json snippet copied'
            : 'Codex config.toml snippet copied'
      );
    } catch {
      this.toast.error('Unable to copy to clipboard');
    }
  }

  getStatus(item: ApiKeyItem): KeyStatus {
    if (item.revokedAt) {
      return 'revoked';
    }
    if (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()) {
      return 'expired';
    }
    return 'active';
  }

  formatDate(value: string | null, fallback = 'Never'): string {
    if (!value) {
      return fallback;
    }
    return new Date(value).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }

  toggleTheme(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    this.applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }

  logout(): void {
    this.auth.logout();
  }

  private applyTheme(dark: boolean): void {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }

  private readStoredTheme(): boolean {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  }
}

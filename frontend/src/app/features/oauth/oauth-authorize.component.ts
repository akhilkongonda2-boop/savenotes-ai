import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { API_BASE_URL } from '../../core/config/api.config';
import { AuthService } from '../../core/services/auth.service';
import { extractErrorMessage } from '../../shared/utils/error.util';

interface ClientInfoResponse {
  clientId: string;
  clientName: string;
}

@Component({
  selector: 'app-oauth-authorize',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="oauth-page">
      <div class="oauth-card">
        <div class="brand-row">
          <span class="brand-mark">S</span>
          <span class="brand-name">SaveNotes AI</span>
        </div>

        @if (loadingClient()) {
          <p class="muted">Verifying connection request...</p>
        } @else if (error()) {
          <h1>Invalid authorization request</h1>
          <p class="error-box">{{ error() }}</p>
        } @else if (!auth.isAuthenticated()) {
          <h1>Sign in to connect {{ clientName() }}</h1>
          <p class="muted">
            Sign in to your SaveNotes AI account to review and approve this connection.
          </p>

          @if (loginError()) {
            <p class="error-box">{{ loginError() }}</p>
          }

          <form class="login-form" (ngSubmit)="submitLogin()">
            <label>
              <span>Email</span>
              <input
                type="email"
                name="email"
                required
                [ngModel]="email()"
                (ngModelChange)="email.set($event)"
                placeholder="you@example.com"
              />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password"
                name="password"
                required
                [ngModel]="password()"
                (ngModelChange)="password.set($event)"
                placeholder="Your password"
              />
            </label>
            <button type="submit" class="primary-btn" [disabled]="loggingIn()">
              {{ loggingIn() ? 'Signing in...' : 'Sign in & continue' }}
            </button>
          </form>
        } @else {
          <h1>{{ clientName() }} wants to access your notes</h1>
          <p class="muted">
            Signed in as <strong>{{ auth.user()?.email }}</strong>
          </p>

          <ul class="perm-list">
            <li>Search and read your saved notes &amp; documents</li>
            <li>Create, update, or delete notes when you ask</li>
            <li>Ask questions grounded in your notes</li>
          </ul>

          <div class="actions">
            <button type="button" class="ghost-btn" [disabled]="approving()" (click)="deny()">
              Deny
            </button>
            <button type="button" class="primary-btn" [disabled]="approving()" (click)="approve()">
              {{ approving() ? 'Connecting...' : 'Allow access' }}
            </button>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .oauth-page {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 20px;
      background: var(--bg-app);
    }

    .oauth-card {
      width: 100%;
      max-width: 420px;
      padding: 28px;
      border-radius: var(--radius-lg);
      border: 1px solid var(--border);
      background: var(--bg-surface);
      box-shadow: var(--shadow-md);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .brand-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .brand-mark {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: var(--accent);
      color: #fff;
      display: grid;
      place-items: center;
      font-weight: 700;
      font-size: 0.9rem;
    }

    .brand-name {
      font-weight: 700;
      font-size: 1rem;
    }

    h1 {
      margin: 4px 0 0;
      font-size: 1.25rem;
      line-height: 1.3;
    }

    .muted {
      margin: 0;
      font-size: 0.9rem;
      color: var(--text-secondary);
      line-height: 1.5;
    }

    .error-box {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--danger-soft);
      color: var(--danger);
      font-size: 0.85rem;
    }

    .perm-list {
      margin: 4px 0;
      padding: 12px 14px 12px 28px;
      border-radius: var(--radius-md);
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      font-size: 0.88rem;
      color: var(--text-primary);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .login-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .login-form label {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 0.84rem;
      font-weight: 500;
    }

    .login-form input {
      padding: 9px 11px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-strong);
      background: var(--bg-app);
      font-size: 0.92rem;
      outline: none;
    }

    .login-form input:focus {
      border-color: var(--accent);
      background: var(--bg-surface);
    }

    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 6px;
    }

    .primary-btn,
    .ghost-btn {
      padding: 9px 16px;
      border-radius: var(--radius-sm);
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
    }

    .primary-btn {
      border: none;
      background: var(--accent);
      color: #fff;
    }

    .primary-btn:hover:not(:disabled) {
      background: var(--accent-hover);
    }

    .ghost-btn {
      border: 1px solid var(--border-strong);
      background: transparent;
      color: var(--text-secondary);
    }

    .ghost-btn:hover:not(:disabled) {
      background: var(--bg-hover);
    }

    button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  `
})
export class OAuthAuthorizeComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);

  readonly loadingClient = signal(true);
  readonly error = signal<string | null>(null);
  readonly clientName = signal('MCP Client');
  readonly approving = signal(false);

  readonly email = signal('');
  readonly password = signal('');
  readonly loggingIn = signal(false);
  readonly loginError = signal<string | null>(null);

  private clientId = '';
  private redirectUri = '';
  private codeChallenge = '';
  private codeChallengeMethod = 'S256';
  private scope = 'mcp:tools';
  private state = '';

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.clientId = params.get('client_id') ?? '';
    this.redirectUri = params.get('redirect_uri') ?? '';
    this.codeChallenge = params.get('code_challenge') ?? '';
    this.codeChallengeMethod = params.get('code_challenge_method') ?? 'S256';
    this.scope = params.get('scope') ?? 'mcp:tools';
    this.state = params.get('state') ?? '';

    if (!this.clientId || !this.redirectUri || !this.codeChallenge) {
      this.loadingClient.set(false);
      this.error.set('Missing required OAuth parameters (client_id, redirect_uri, or code_challenge).');
      return;
    }

    this.http
      .get<ClientInfoResponse>(`${API_BASE_URL}/oauth/client-info`, {
        params: { client_id: this.clientId, redirect_uri: this.redirectUri }
      })
      .subscribe({
        next: (info) => {
          this.clientName.set(info.clientName);
          this.loadingClient.set(false);
        },
        error: (err) => {
          this.loadingClient.set(false);
          this.error.set(extractErrorMessage(err, 'Could not verify the requesting application.'));
        }
      });
  }

  submitLogin(): void {
    if (this.loggingIn() || !this.email().trim() || !this.password()) {
      return;
    }
    this.loggingIn.set(true);
    this.loginError.set(null);

    this.auth.login({ email: this.email().trim(), password: this.password() }).subscribe({
      next: () => {
        this.loggingIn.set(false);
      },
      error: (err) => {
        this.loggingIn.set(false);
        this.loginError.set(extractErrorMessage(err, 'Invalid email or password.'));
      }
    });
  }

  approve(): void {
    if (this.approving()) return;
    this.approving.set(true);

    this.http
      .post<{ redirectUrl: string }>(`${API_BASE_URL}/oauth/approve`, {
        clientId: this.clientId,
        redirectUri: this.redirectUri,
        codeChallenge: this.codeChallenge,
        codeChallengeMethod: this.codeChallengeMethod,
        scope: this.scope,
        state: this.state || undefined
      })
      .subscribe({
        next: ({ redirectUrl }) => {
          window.location.href = redirectUrl;
        },
        error: (err) => {
          this.approving.set(false);
          this.error.set(extractErrorMessage(err, 'Could not authorize access.'));
        }
      });
  }

  deny(): void {
    try {
      const target = new URL(this.redirectUri);
      target.searchParams.set('error', 'access_denied');
      if (this.state) {
        target.searchParams.set('state', this.state);
      }
      window.location.href = target.toString();
    } catch {
      this.error.set('Authorization denied.');
    }
  }
}

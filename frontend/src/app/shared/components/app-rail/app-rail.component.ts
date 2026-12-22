import { Component, HostListener, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-rail',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="app-rail" aria-label="Primary navigation">
      <div class="rail-top">
        <a class="rail-brand" routerLink="/notes" title="SaveNotes AI">S</a>

        <a
          class="rail-item"
          routerLink="/notes"
          routerLinkActive="active"
          title="Notes"
        >
          <span class="rail-icon" aria-hidden="true">▤</span>
          <span class="rail-label">Notes</span>
        </a>

        <a
          class="rail-item"
          routerLink="/chats"
          routerLinkActive="active"
          title="Saved Chats"
        >
          <span class="rail-icon" aria-hidden="true">✦</span>
          <span class="rail-label">Chats</span>
        </a>

        <a
          class="rail-item"
          routerLink="/api-keys"
          routerLinkActive="active"
          title="API Keys & MCP"
        >
          <span class="rail-icon" aria-hidden="true">⌘</span>
          <span class="rail-label">MCP</span>
        </a>
      </div>

      <div class="rail-bottom">
        <button
          type="button"
          class="rail-item"
          (click)="toggleTheme.emit()"
          [title]="darkMode() ? 'Switch to light mode' : 'Switch to dark mode'"
        >
          <span class="rail-icon" aria-hidden="true">{{ darkMode() ? '☀' : '☾' }}</span>
          <span class="rail-label">{{ darkMode() ? 'Light' : 'Dark' }}</span>
        </button>

        <div class="account-wrap" (click)="$event.stopPropagation()">
          <button
            type="button"
            class="rail-profile-btn"
            [class.open]="menuOpen()"
            (click)="toggleMenu()"
            [attr.aria-expanded]="menuOpen()"
            aria-haspopup="menu"
            title="Account & Log out"
          >
            <span class="rail-avatar">
              {{ userEmail() ? userEmail()!.charAt(0).toUpperCase() : 'U' }}
            </span>
            <span class="rail-label">Account</span>
          </button>

          @if (menuOpen()) {
            <div class="account-menu" role="menu">
              @if (userEmail()) {
                <div class="account-header">
                  <span class="account-caption">Signed in as</span>
                  <span class="account-email">{{ userEmail() }}</span>
                </div>
              }

              <button
                type="button"
                class="account-menu-item"
                role="menuitem"
                (click)="onToggleTheme()"
              >
                <span>{{ darkMode() ? '☀' : '☾' }}</span>
                <span>{{ darkMode() ? 'Switch to light mode' : 'Switch to dark mode' }}</span>
              </button>

              <button
                type="button"
                class="account-menu-item danger"
                role="menuitem"
                (click)="onLogout()"
              >
                <span>⎋</span>
                <span>Log out</span>
              </button>
            </div>
          }
        </div>
      </div>
    </nav>
  `,
  styles: `
    .app-rail {
      width: 68px;
      height: 100%;
      background: var(--bg-surface);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 12px 6px;
      flex-shrink: 0;
      position: relative;
      z-index: 650;
    }

    .rail-top,
    .rail-bottom {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      width: 100%;
    }

    .rail-brand {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: var(--accent);
      color: #fff;
      display: grid;
      place-items: center;
      font-weight: 700;
      font-size: 0.95rem;
      text-decoration: none;
      margin-bottom: 8px;
    }

    .rail-item,
    .rail-profile-btn {
      width: 54px;
      padding: 7px 4px;
      border-radius: 10px;
      border: none;
      background: transparent;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      text-decoration: none;
      color: var(--text-secondary);
      font-size: 0.68rem;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .rail-item:hover,
    .rail-profile-btn:hover,
    .rail-profile-btn.open {
      background: var(--bg-subtle);
      color: var(--text-primary);
    }

    .rail-item.active {
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .rail-icon {
      font-size: 1rem;
      line-height: 1;
    }

    .account-wrap {
      position: relative;
    }

    .rail-avatar {
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background: var(--accent-soft);
      border: 1.5px solid var(--accent);
      color: var(--accent-text);
      display: grid;
      place-items: center;
      font-size: 0.78rem;
      font-weight: 700;
    }

    .account-menu {
      position: absolute;
      left: calc(100% + 10px);
      bottom: 0;
      width: 230px;
      padding: 6px;
      border-radius: var(--radius-md);
      border: 1px solid var(--border);
      background: var(--bg-surface);
      box-shadow: var(--shadow-lg);
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 800;
    }

    .account-header {
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 4px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .account-caption {
      font-size: 0.7rem;
      color: var(--text-muted);
    }

    .account-email {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .account-menu-item {
      width: 100%;
      padding: 8px 10px;
      border: none;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text-primary);
      font-size: 0.84rem;
      font-weight: 500;
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      text-align: left;
    }

    .account-menu-item:hover {
      background: var(--bg-subtle);
    }

    .account-menu-item.danger {
      color: var(--danger);
    }

    .account-menu-item.danger:hover {
      background: var(--danger-soft);
    }

    @media (max-width: 820px) {
      .app-rail {
        width: 100%;
        height: 58px;
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 4px;
        padding: 4px 8px;
        border-right: none;
        border-top: 1px solid var(--border);
        z-index: 600;
      }

      /* Lets Notes, Chats, MCP and Account share one four-column grid. */
      .rail-top,
      .rail-bottom {
        display: contents;
      }

      /* The theme switch is in the Account menu on mobile. */
      .rail-brand,
      .rail-bottom > .rail-item {
        display: none;
      }

      .rail-item,
      .rail-profile-btn {
        width: 100%;
        height: 48px;
        justify-content: center;
        padding: 4px;
      }

      .rail-avatar {
        width: 22px;
        height: 22px;
        font-size: 0.7rem;
      }

      .account-menu {
        left: auto;
        right: 0;
        bottom: calc(100% + 10px);
      }
    }
  `
})
export class AppRailComponent {
  readonly darkMode = input(false);
  readonly userEmail = input<string | null>(null);
  readonly toggleTheme = output<void>();
  readonly logout = output<void>();

  readonly menuOpen = signal(false);

  toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  onToggleTheme(): void {
    this.toggleTheme.emit();
    this.menuOpen.set(false);
  }

  onLogout(): void {
    this.menuOpen.set(false);
    this.logout.emit();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
    }
  }
}

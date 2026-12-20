import { Component, input, output } from '@angular/core';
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
          class="rail-action"
          (click)="toggleTheme.emit()"
          [title]="darkMode() ? 'Switch to light mode' : 'Switch to dark mode'"
        >
          {{ darkMode() ? '☀' : '☾' }}
        </button>

        @if (userEmail()) {
          <span class="rail-avatar" [title]="userEmail()!">
            {{ userEmail()!.charAt(0).toUpperCase() }}
          </span>
        }

        <button
          type="button"
          class="rail-action"
          (click)="logout.emit()"
          title="Log out"
          aria-label="Log out"
        >
          ⎋
        </button>
      </div>
    </nav>
  `,
  styles: `
    .app-rail {
      width: 64px;
      height: 100%;
      background: var(--bg-surface);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 12px 6px;
      flex-shrink: 0;
    }

    .rail-top,
    .rail-bottom {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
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

    .rail-item {
      width: 50px;
      padding: 8px 4px;
      border-radius: 10px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      text-decoration: none;
      color: var(--text-secondary);
      font-size: 0.68rem;
      font-weight: 600;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .rail-item:hover {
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

    .rail-action {
      width: 36px;
      height: 36px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      display: grid;
      place-items: center;
      font-size: 0.95rem;
    }

    .rail-action:hover {
      background: var(--bg-subtle);
      color: var(--text-primary);
    }

    .rail-avatar {
      width: 30px;
      height: 30px;
      border-radius: 999px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      color: var(--text-primary);
      display: grid;
      place-items: center;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: default;
    }

    @media (max-width: 820px) {
      .app-rail {
        width: 100%;
        height: 58px;
        flex-direction: row;
        justify-content: space-between;
        padding: 4px 10px env(safe-area-inset-bottom, 4px);
        border-right: none;
        border-top: 1px solid var(--border);
        z-index: 600;
      }

      .rail-top,
      .rail-bottom {
        flex-direction: row;
        width: auto;
        gap: 6px;
      }

      .rail-brand,
      .rail-avatar {
        display: none;
      }

      .rail-item {
        width: auto;
        min-width: 56px;
        padding: 6px 10px;
      }
    }
  `
})
export class AppRailComponent {
  readonly darkMode = input(false);
  readonly userEmail = input<string | null>(null);
  readonly toggleTheme = output<void>();
  readonly logout = output<void>();
}

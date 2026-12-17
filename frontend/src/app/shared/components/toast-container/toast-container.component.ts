import { Component, inject } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  template: `
    <div class="toast-stack" aria-live="polite">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class]="'toast toast-' + toast.type" (click)="toastService.dismiss(toast.id)">
          <span class="toast-dot"></span>
          <span class="toast-msg">{{ toast.message }}</span>
        </div>
      }
    </div>
  `,
  styles: `
    .toast-stack {
      position: fixed;
      right: 24px;
      bottom: 84px;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-width: 340px;
    }

    .toast {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 11px 14px;
      border-radius: var(--radius-md);
      background: var(--bg-surface);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-md);
      font-size: 0.875rem;
      color: var(--text-primary);
      cursor: pointer;
    }

    .toast-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .toast-success .toast-dot {
      background: var(--status-completed);
    }

    .toast-error .toast-dot {
      background: var(--status-failed);
    }

    .toast-info .toast-dot {
      background: var(--accent);
    }
  `
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
}

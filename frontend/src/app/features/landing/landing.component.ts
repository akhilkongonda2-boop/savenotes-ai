import { Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AskCitation } from '../../core/services/ai.service';
import { DemoService } from '../../core/services/demo.service';
import { extractErrorMessage } from '../../shared/utils/error.util';
import { renderMarkdown } from '../../shared/utils/markdown.util';

interface DemoAnswer {
  id: number;
  question: string;
  html: SafeHtml;
  citations: AskCitation[];
}

// Mirrors DEMO_SAMPLE_QUESTIONS in the backend. Keep both lists in sync.
const SAMPLE_QUESTIONS = [
  'What is the difference between cache-aside and write-through?',
  'When should I use a B-tree index in Postgres?',
  'Which status code should a validation error return?',
  'What are the steps in an incident response?'
];

const SIGNUP_NUDGE_AFTER = 2;

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css'
})
export class LandingComponent {
  private readonly demo = inject(DemoService);
  private readonly sanitizer = inject(DomSanitizer);
  private nextAnswerId = 1;

  readonly sampleQuestions = SAMPLE_QUESTIONS;
  readonly maxLength = 300;

  readonly question = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly answers = signal<DemoAnswer[]>([]);
  readonly expandedKey = signal<string | null>(null);

  readonly canAsk = computed(() => !this.loading() && this.question().trim().length > 0);
  readonly showSignupNudge = computed(() => this.answers().length >= SIGNUP_NUDGE_AFTER);

  ask(text?: string): void {
    const query = (text ?? this.question()).trim();
    if (!query || this.loading()) {
      return;
    }

    this.question.set(query);
    this.loading.set(true);
    this.error.set(null);

    this.demo.ask(query).subscribe({
      next: (response) => {
        const answer: DemoAnswer = {
          id: this.nextAnswerId++,
          question: query,
          html: this.buildAnswerHtml(response.answer, response.citations),
          citations: response.citations
        };

        // Newest answer first, right under the input.
        this.answers.update((list) => [answer, ...list]);
        this.question.set('');
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(
          extractErrorMessage(err, 'The demo is unavailable right now. Please try again in a moment.')
        );
        this.loading.set(false);
      }
    });
  }

  // Markdown is escaped before formatting (see markdown.util.ts), so trusting the output is safe.
  // Each [n] that matches a source becomes a badge; the source chips below the answer open the excerpt.
  private buildAnswerHtml(answer: string, citations: AskCitation[]): SafeHtml {
    const labels = new Set(citations.map((c) => c.label));
    const html = renderMarkdown(answer).replace(/\[(\d+)\]/g, (match, num: string) =>
      labels.has(Number(num)) ? `<span class="cite-badge">${num}</span>` : match
    );
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  toggleSource(answerId: number, label: number): void {
    const key = `${answerId}-${label}`;
    this.expandedKey.set(this.expandedKey() === key ? null : key);
  }

  expandedCitation(answer: DemoAnswer): AskCitation | null {
    const key = this.expandedKey();
    if (!key) {
      return null;
    }

    const [answerId, label] = key.split('-').map(Number);
    if (answerId !== answer.id) {
      return null;
    }

    return answer.citations.find((cite) => cite.label === label) ?? null;
  }
}

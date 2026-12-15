import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n.service';
import { OfflineService } from '../../core/offline/offline.service';
import { APP_VERSION_VALUE } from '../../core/version/app-version';
import { buildBody, draftProblem, FeedbackKind, MAX_CONTACT, MAX_MESSAGE, MIN_MESSAGE, pageOf } from './feedback';

export const FEEDBACK_ENDPOINT = '/api/feedback';

@Component({
  selector: 'app-feedback-page',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './feedback-page.html',
  styleUrl: './feedback-page.scss',
})
export class FeedbackPage {
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);
  protected readonly offline = inject(OfflineService);
  /** The page the person came from, so a bug report says where it happened. Only the first path segment is kept. */
  private readonly from = pageOf(this.router.getCurrentNavigation()?.previousNavigation?.finalUrl?.toString());

  protected readonly kind = signal<FeedbackKind>('bug');
  protected readonly message = signal('');
  protected readonly contact = signal('');
  protected readonly trap = signal('');
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly max = MAX_MESSAGE;
  protected readonly maxContact = MAX_CONTACT;
  protected readonly left = computed(() => MAX_MESSAGE - this.message().length);
  protected readonly ready = computed(() => this.message().trim().length >= MIN_MESSAGE);
  protected readonly placeholder = computed(() =>
    this.kind() === 'bug'
      ? 'What did you do, what did you expect, and what happened instead? Which browser and device?'
      : 'What would you like Morph to do, and what would you use it for?');

  protected setKind(k: FeedbackKind): void { this.kind.set(k); }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    const draft = { kind: this.kind(), message: this.message(), contact: this.contact() };
    const problem = draftProblem(draft);
    if (problem) { this.error.set(problem); return; }
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await fetch(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(buildBody(draft, APP_VERSION_VALUE, this.from, this.trap())),
      });
      if (res.status === 202) { this.sent.set(true); this.message.set(''); this.contact.set(''); setTimeout(() => this.doc.getElementById('done-h')?.focus()); }
      else if (res.status === 429) this.error.set('You have sent a few messages already. Please try again in an hour.');
      else if (res.status === 400) this.error.set('The server could not accept this text. Please check it and try again.');
      else this.error.set('Could not send right now. Your text is still here, so you can try again in a moment.');
    } catch {
      this.error.set('Could not reach the server. Check your connection; your text is still here.');
    } finally {
      this.busy.set(false);
    }
  }

  protected another(): void {
    this.sent.set(false);
    this.error.set(null);
    setTimeout(() => this.doc.querySelector<HTMLTextAreaElement>('textarea[name=message]')?.focus());
  }
}

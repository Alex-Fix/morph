import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { isReentry } from '../handoff/enter-tool';
import { I18n } from '../i18n/i18n.service';
import { formatBytes } from '../offline/offline';
import { TOOLS } from '../tools/tool-registry';
import { ExtensionArrival } from './extension-arrival';
import { ResultOffer } from './result-offer';
import { SuggestTag } from './suggest-tag';
import { PickerRow, pickerRows, rowName } from './tool-map';

/** The route the router is on, without a language prefix, query or fragment. */
const pathOf = (url: string) => url.split(/[?#]/)[0].replace(/^\/(pl|uk|de|es|fr|pt|it|tr)(?=\/|$)/, '') || '/';

/**
 * "From the page you were on. Nothing was uploaded" (or "From the extension", for what was typed or pasted there): shown above a tool while content from the browser extension is in it
 * (mockup 04). "Choose another tool" hands the same content to a different tool; Dismiss forgets it.
 * Leaving for a tool of your own choosing also forgets it, and so does giving the tool something else.
 */
@Component({
  selector: 'app-extension-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SuggestTag],
  styleUrl: './extension-banner.scss',
  template: `
    <!-- Always in the page, so a screen reader announces it when it is filled (a region that appears already full is often missed). -->
    <div class="sr" role="status">{{ announcement() }}</div>
    @if (shown(); as h) {
      <div class="banner">
        <div class="top">
          <span class="shield" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.8l5 2v4c0 3.2-2.4 5-5 6.2C5.4 12.8 3 11 3 7.8v-4z" /></svg>
          </span>
          <b class="tx">{{ title() }}</b>
          <button type="button" class="x" [attr.aria-label]="i18n.t('Dismiss')" (click)="dismiss()">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </div>
        <div class="sub">
          <small class="meta">{{ meta() }}</small>
          @if (h.opened && !onOpenPage()) {
          <div class="acts">
            @if (canPutBack()) {
              <button type="button" id="putback-btn" class="btn primary" aria-describedby="putback-hint" [attr.aria-disabled]="status().s === 'sending' ? 'true' : null" (click)="putBack()">{{ i18n.t('Put result back') }}</button>
            }
            <button type="button" class="btn" (click)="show()">{{ i18n.t('Choose another tool') }}</button>
          </div>
          }
        </div>
        @if (h.opened && !onOpenPage()) {
          @if (canPutBack()) { <small id="putback-hint" class="hint">{{ i18n.t('Replaces the text you selected in the page with the result.') }}</small> }
        }
        @if (putbackMessage(); as m) {
          <p id="putback-msg" class="put" tabindex="-1" [class.bad]="status().s === 'error'" [attr.role]="status().s === 'error' ? 'alert' : null">{{ m }}</p>
        }
      </div>
    }
    <dialog #dlg [attr.aria-label]="i18n.t('Choose another tool')" (close)="onClose()" (click)="onBackdrop($event)">
      <div class="sheet">
        <h2>{{ i18n.t('Choose another tool') }}</h2>
        <ul>
          @for (r of rows(); track r.tool + (r.mode ?? '')) {
            <li>
              <button type="button" class="row" (click)="pick(r)">
                <span class="glyph" [style.background]="info(r).color" aria-hidden="true">{{ info(r).glyph }}</span>
                <span class="txt"><span class="name">{{ i18n.t(name(r)) }}</span>@if (r.hint) { <span class="tag"><app-suggest-tag [kind]="r.hint" /></span> }</span>
              </button>
            </li>
          }
        </ul>
        <button type="button" class="close" (click)="close()">{{ i18n.t('Close') }}</button>
      </div>
    </dialog>
  `,
})
export class ExtensionBanner {
  protected readonly i18n = inject(I18n);
  private readonly arrival = inject(ExtensionArrival);
  private readonly offers = inject(ResultOffer);
  private readonly router = inject(Router);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  protected readonly held = this.arrival.held;
  protected readonly shown = computed(() => (this.arrival.bannerClosed() ? null : this.held()));
  private readonly path = signal(pathOf(this.router.url));
  protected readonly onOpenPage = computed(() => this.path() === '/open');

  protected readonly title = computed(() => this.i18n.t(this.held()?.via === 'entered' ? 'From the extension. Nothing was uploaded' : 'From the page you were on. Nothing was uploaded'));

  protected readonly meta = computed(() => {
    const h = this.held();
    if (!h) return '';
    // An address: no character count, and for a link not the page's host (the link may go elsewhere).
    if (h.via === 'link') return this.i18n.t('Link address');
    if (h.via === 'page') return h.host ? `${this.i18n.t('Page address')} · ${h.host}` : this.i18n.t('Page address');
    // The amount of an answer comes in fixed words that nobody typed: their length says nothing.
    if (h.via === 'entered' && h.opened?.mode === 'units') return '';
    if (h.via === 'entered' && h.kind === 'text') return this.i18n.t('Characters: {n}', { n: h.size });
    const what = h.kind === 'text'
      ? this.i18n.t('Selection · {n} characters', { n: h.size })
      : this.i18n.t('Image · {name} · {type} · {size}', { name: h.name, type: h.mime.slice(6).toUpperCase(), size: formatBytes(h.size) });
    return h.host ? `${what} · ${h.host}` : what;
  });

  protected readonly status = this.arrival.putbackStatus;
  /** The tool's current result, when the text came from an editable field and the tool offers one. */
  private readonly result = computed(() => {
    const h = this.held();
    return h?.putback && h.opened ? (this.offers.resultOf(h.opened.tool)?.() ?? '') : '';
  });
  protected readonly canPutBack = computed(() => this.result() !== '');
  protected readonly putbackMessage = computed(() => {
    const st = this.status();
    if (st.s === 'sending') return this.i18n.t('Putting back…');
    if (st.s === 'done') return this.i18n.t('Put back into the page.');
    if (st.s !== 'error') return '';
    switch (st.error) {
      case 'gone': return this.i18n.t('The field is no longer on the page, so nothing was changed. Copy the result instead.');
      case 'changed': return this.i18n.t('The text in the field changed since you selected it, so nothing was replaced.');
      case 'inactive': return this.i18n.t('Go back to the tab you selected the text in, then try again.');
      case 'too_large': return this.i18n.t('The result is too large to put back.');
      default: return this.i18n.t('Putting the result back did not work. Nothing was changed.');
    }
  });

  protected readonly announcement = computed(() => {
    // On the Open page the page's own live region says what the text looks like, so this one stays quiet there.
    if (!this.held() || this.onOpenPage()) return '';
    const st = this.status().s;
    const done = st === 'done' || st === 'sending' ? ` ${this.putbackMessage()}` : '';
    return `${this.title()}. ${this.meta()}${done}`;
  });

  protected readonly rows = computed<PickerRow[]>(() => {
    const h = this.held();
    if (!h) return [];
    return pickerRows(h.kind === 'text' ? { kind: 'text', text: h.text ?? '' } : { kind: 'image', mime: h.mime, name: h.name }, h.opened ?? undefined);
  });

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe((e) => {
      if (isReentry(this.router)) {
        // The same tool starts again: with this content (another tab was chosen here), or with something else, which this has nothing to do with.
        if (!isReentry(this.router, this.arrival)) this.arrival.supersede();
        return;
      }
      const path = pathOf(e.urlAfterRedirects);
      this.path.set(path);
      const h = this.arrival.held();
      // Gone to somewhere else (not the tool it was handed to, not the Open page): the content is forgotten.
      if (h && path !== '/open' && (!h.opened || path !== `/${h.opened.tool}`)) this.arrival.dismiss();
    });
    effect(() => { if (!this.held() && this.dlg().nativeElement.open) this.close(); });
  }

  protected info(r: PickerRow) { return TOOLS.find((t) => t.id === r.tool)!; }
  protected name(r: PickerRow) { return rowName(r); }

  protected show() {
    const d = this.dlg().nativeElement;
    if (d.open) return;
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    // The first row, not the scrolling list the browser would pick, so the focus ring frames one row.
    d.querySelector<HTMLElement>('button.row')?.focus();
  }

  protected close() {
    const d = this.dlg().nativeElement;
    if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
  }

  protected onClose() { /* focus returns to the button that opened the dialog by itself */ }

  protected onBackdrop(ev: MouseEvent) {
    if (ev.target === this.dlg().nativeElement) this.close();
  }

  protected pick(r: PickerRow) {
    this.close();
    this.arrival.open({ tool: r.tool, mode: r.mode }, false, r.hint);
  }

  protected async putBack() {
    // aria-disabled keeps focus on the button while sending, so a click then is ignored here.
    if (this.status().s === 'sending') return;
    await this.arrival.putBack(this.result());
    // Wrong tab: the button stays, so focus stays on it. Otherwise the button is gone once the id is used up; keep keyboard
    // and screen reader users on the outcome, not on <body>.
    const st = this.status();
    const keep = st.s === 'error' && (st.error === 'inactive' || st.error === 'too_large');
    setTimeout(() => document.getElementById(keep ? 'putback-btn' : 'putback-msg')?.focus({ preventScroll: true }));
  }

  protected dismiss() {
    // On the Open page the list of tools under the banner still needs the content, so only the banner goes.
    if (this.onOpenPage() && !this.held()?.opened) {
      this.arrival.closeBanner();
      document.querySelector<HTMLElement>('#main h1[tabindex]')?.focus({ preventScroll: true });
      return;
    }
    this.arrival.dismiss();
    // The button that had focus is gone with the chip; keep keyboard and screen reader users in the page, not on <body>.
    const main = document.getElementById('main');
    if (main) main.focus({ preventScroll: true });
  }
}

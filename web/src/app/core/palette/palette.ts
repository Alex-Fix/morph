import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { I18n } from '../i18n/i18n.service';
import { ThemeService } from '../theme/theme.service';
import { TourService } from '../tour/tour.service';
import { ToolPrefs } from '../tools/tool-prefs';
import { FileHandoff, MAX_TEXT_FILE } from '../files/file-handoff';
import { rejectedFileText } from '../files/rejected-file';
import { fileProblemText, readTextFile } from '../files/text-file';
import { Entered } from '../handoff/enter-tool';
import { Handoff, MAX_HANDOFF } from '../handoff/handoff';
import { formatBytes } from '../offline/offline';
import { Piece, highlight } from '../search/highlight';
import { queryWords } from '../search/match';
import { samePage } from '../search/search';
import { ToolSearch } from '../search/tool-search';
import type { UnitAnswer } from '../units/unit-answers';
import { fileItems, textItems } from './palette-held';
import { PaletteItem, answerItem, search } from './palette-items';
import { Pasted, PastedKind, onlyNames, readPasted } from './pasted-text';

/** What was dropped, pasted or chosen in the window, until a row is picked. In memory only. */
type Held = { files: readonly File[] } | Extract<Pasted, { do: 'hold' }>;

/** What was done in the box that stands in while this window is loading (see `QuickOpen`). */
export interface Early {
  text: string;
  /** The cursor, or the selection. */
  start: number;
  end: number;
  /** What was pasted or dropped last, where, and whether something was typed after it. */
  pasted: { text: string; files: File[]; at: number; typed: boolean } | null;
  /** The arrow keys, Home, End and Enter pressed since the text last changed. */
  keys: readonly string[];
}

/** Browsers repeat `dragover` at least every 350 ms while a file is over the page. When it stops, the file has left. */
const DRAG_GONE_MS = 600;
/** A tool that opens faster than this needs no "Opening…". */
const SLOW_MS = 300;

const hasFiles = (dt: DataTransfer | null): dt is DataTransfer => !!dt && Array.from(dt.types).includes('Files');

/**
 * Quick open: a search box over the whole app, loaded and opened by `QuickOpen` (Ctrl+K or ⌘K). Type to find a tool, page or action, arrows to choose, Enter to go.
 * A file that is chosen ("Open a file"), dropped or pasted here is held, and so is pasted text that is not a search; the rows then say
 * what can be done with it. Typing, Remove and closing forget it. It is never stored or put in an address, and pasted text is not shown.
 * It is a native modal dialog with the combobox pattern, so focus is trapped, Escape closes it and the page behind is inert.
 */
@Component({
  selector: 'app-palette',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './palette.scss',
  template: `
    <dialog #dlg [attr.aria-label]="i18n.t('Quick open')" (close)="onClose()" (click)="onBackdrop($event)">
      <div class="box" [class.drop-over]="dragging()">
        <input #box type="text" role="combobox" [attr.aria-label]="i18n.t('Search tools, pages and actions')" aria-autocomplete="list" aria-controls="pal-list"
          [attr.aria-expanded]="results().length > 0" [attr.aria-activedescendant]="results().length ? 'pal-' + active() : null"
          [placeholder]="i18n.t('Search tools, pages and actions')" autocomplete="off" autocapitalize="off" spellcheck="false"
          [ngModel]="query()" (ngModelChange)="onType($event)" (keydown)="onKey($event)" />
        @if (heldText(); as h) {
          <div class="held">
            <p id="pal-held"><b>{{ h.name }}</b>&ngsp;<span>{{ h.detail }}</span></p>
            <button type="button" aria-describedby="pal-held" (click)="remove()" (keydown)="onRemoveKey($event)"><span aria-hidden="true">✕</span><span class="word">{{ i18n.t('Remove') }}</span></button>
          </div>
        }
        @if (problem(); as p) { <p class="problem" role="alert">{{ p }}</p> }
        @if (corrected(); as c) { <p class="corrected" aria-hidden="true">{{ c }}</p> }
        <div id="pal-list" class="list" [class.for-held]="held() || answerText()" role="listbox" tabindex="-1" [attr.aria-label]="i18n.t('Results')">
          @for (g of groups(); track g.name; let k = $index) {
            <div role="group" [attr.aria-labelledby]="'pal-group-' + k">
              <div class="cap" [class.sr-only]="held() || g.name === 'Answer'" role="presentation" [id]="'pal-group-' + k">{{ i18n.t(g.name) }}</div>
              <ul role="presentation">
                @for (r of g.rows; track r.id) {
                  <li role="option" [id]="'pal-' + r.at" [attr.aria-selected]="r.at === active()" [class.on]="r.at === active()" [class.job]="r.kind === 'Job'" (pointermove)="hover($event, r.at)" (click)="choose(r)">
                    <span class="icon" [class.sign]="r.glyph.length === 1" [style.background]="r.color" aria-hidden="true">{{ r.glyph }}</span>
                    <span class="kind">{{ i18n.t(r.kind) }}</span><span class="text"><span class="label" [class.plain]="typing()">@for (p of r.pieces; track $index) {@if (p.bold) {<b>{{ p.text }}</b>} @else {{{ p.text }}}}</span> <span class="hint">{{ opening() === r.id ? i18n.t('Opening…') : r.hint }}</span></span>
                  </li>
                }
              </ul>
            </div>
          }
        </div>
        @if (!results().length) { <p class="none">{{ i18n.t('Nothing matches "{q}".', { q: query() }) }}</p> }
        <p class="keys" aria-hidden="true">{{ i18n.t('↑ ↓ to move · Enter to open · Esc to close') }}</p>
        <p class="sr-only" role="status">@if (opening()) { {{ i18n.t('Opening…') }} } @else { @if (heldText(); as h) { {{ h.name }}, {{ h.detail }}. }@if (answerText(); as a) {{{ a }}{{ a.endsWith('.') ? '' : '.' }} }@if (corrected(); as c) {{{ c }}. }@if (jobCount(); as j) { {{ j }}, }{{ results().length === 1 ? i18n.t('1 result') : i18n.t('{n} results', { n: results().length }) }} }</p>
      </div>
      <!-- Opened by the "Open a file" row, which is what people see and use. -->
      <input #picker type="file" multiple hidden (change)="onPick()" />
    </dialog>
  `,
})
export class Palette {
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly prefs = inject(ToolPrefs);
  private readonly files = inject(FileHandoff);
  private readonly handoff = inject(Handoff);
  private readonly theme = inject(ThemeService);
  private readonly tour = inject(TourService);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  private readonly picker = viewChild.required<ElementRef<HTMLInputElement>>('picker');
  protected readonly i18n = inject(I18n);
  protected readonly tools = inject(ToolSearch);
  private opener: HTMLElement | null = null;

  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly held = signal<Held | null>(null);
  /** Why something could not be held or opened. */
  protected readonly problem = signal<string | null>(null);
  /** A file is being dragged over the open window. */
  protected readonly dragging = signal(false);
  private gone: ReturnType<typeof setTimeout> | undefined;
  /** The row whose tool takes a while to open. */
  protected readonly opening = signal<string | null>(null);
  private slow: ReturnType<typeof setTimeout> | undefined;
  /** What is on its way to a tool, so that a second Enter does not send it twice. */
  private sending: { held: Held; row: string; stop: AbortController } | null = null;
  protected readonly typing = computed(() => this.query().trim() !== '');
  /** The closest words Morph knows, when nothing fits what was typed. */
  private readonly better = computed(() => this.tools.correct(this.query()));
  protected readonly corrected = computed(() => { const b = this.better(); return b === null ? null : this.tools.correctedText(b); });
  protected readonly results = computed(() => {
    const h = this.held();
    const t = this.tools.index().t;
    if (h) return 'files' in h ? fileItems(t, h.files) : textItems(t, h.targets);
    const answer = this.tools.answer(this.query());
    const found = search(this.tools.index(), this.better() ?? this.query(), { recent: this.prefs.recent(), favorites: this.prefs.favorites(), actions: this.prefs.recentActions() });
    return answer ? [answerItem(t, answer), ...found] : found;
  });
  /** The results under their headings, each with its place in the whole list and the letters that match. */
  protected readonly groups = computed(() => {
    const words = this.typing() ? queryWords(this.better() ?? this.query(), this.tools.index().filler) : [];
    const groups: { name: PaletteItem['group']; rows: (PaletteItem & { at: number; pieces: Piece[] })[] }[] = [];
    this.results().forEach((r, at) => {
      if (groups.at(-1)?.name !== r.group) groups.push({ name: r.group, rows: [] });
      groups.at(-1)!.rows.push({ ...r, at, pieces: r.answer ? [{ text: r.label, bold: true }] : highlight(r.label, words) });
    });
    return groups;
  });

  /** The name and size of a file; for pasted text only what it looks like and how long it is, because it can be a password. */
  protected readonly heldText = computed(() => {
    const h = this.held();
    if (!h) return null;
    if ('files' in h) {
      const more = h.files.length - 1;
      return { name: h.files[0].name, detail: formatBytes(h.files[0].size, this.i18n.shown()) + (more ? ` · ${this.i18n.t('and {n} more', { n: more })}` : '') };
    }
    const kind = this.kindName(h.kind);
    return { name: this.i18n.t('Pasted text'), detail: `${kind ? `${kind} · ` : ''}${this.i18n.t('Characters: {n}', { n: this.number(h.text.length) })}` };
  });

  protected readonly answerText = computed(() => this.results()[0]?.answer?.text ?? null);
  protected readonly jobCount = computed(() => this.held() ? null : this.tools.jobCount(this.results().filter((r) => r.kind === 'Job').length));

  constructor() {
    effect(() => {
      // Keep the highlighted row in view while moving with the arrow keys.
      const i = this.active();
      this.results();
      queueMicrotask(() => this.doc.getElementById('pal-' + i)?.scrollIntoView?.({ block: 'nearest' }));
    });
    // Before anything else on the page: tools listen for paste and drop on the document and the window, and must not get what is meant for this window.
    // The focus can also be outside the box, for example after a click on the text at the bottom.
    const win = this.doc.defaultView;
    const listeners = { paste: (e: Event) => this.onPaste(e as ClipboardEvent), dragover: (e: Event) => this.onDrag(e as DragEvent), drop: (e: Event) => this.onDrop(e as DragEvent) };
    for (const [name, f] of Object.entries(listeners)) win?.addEventListener(name, f, true);
    inject(DestroyRef).onDestroy(() => {
      for (const [name, f] of Object.entries(listeners)) win?.removeEventListener(name, f, true);
      clearTimeout(this.gone);
      this.cancel();
    });
  }

  /** One literal per text, so the dictionary test sees every key. */
  private kindName(kind: PastedKind): string {
    switch (kind) {
      case null: return '';
      case 'json': return 'JSON';
      case 'jwt': return 'JWT';
      case 'base64': return 'Base64';
      case 'csv': return 'CSV';
      case 'xml': return 'XML';
      case 'link': return this.i18n.t('Link');
      case 'urlencoded': return this.i18n.t('URL-encoded text');
      case 'timestamp': return this.i18n.t('Unix timestamp');
      case 'color': return this.i18n.t('Color code');
      case 'cron': return this.i18n.t('Cron expression');
      case 'regex': return this.i18n.t('Regular expression');
      case 'units': return ''; // goes into the box, see readPasted
    }
  }

  private number(n: number): string { return n.toLocaleString(this.i18n.shown()); }

  /** With `early`: carries on with what was typed and pasted while this window was loading. */
  open(early?: Early) {
    const d = this.dlg().nativeElement;
    if (d.open) return;
    this.opener = this.doc.activeElement instanceof HTMLElement ? this.doc.activeElement : null;
    this.clear();
    d.showModal();
    const box = this.box().nativeElement;
    box.value = ''; // the bound value is written a tick later; typing right away must not append to the old text
    box.focus();
    if (early) this.carryOn(early, box);
  }

  private carryOn({ text, start, end, pasted, keys }: Early, box: HTMLInputElement) {
    const what = pasted && this.judge(pasted.text, pasted.files);
    if (pasted && what === 'type') {
      // Where it was pasted; what was typed after it follows it.
      const more = pasted.text.replace(/[\r\n]+/g, '');
      const moved = (n: number) => (n >= pasted.at ? n + more.length : n);
      text = text.slice(0, pasted.at) + more + text.slice(pasted.at);
      [start, end] = [moved(start), moved(end)];
    }
    // Typing after it forgets it, as always. What is held takes the place of the text.
    const held = pasted && !pasted.typed && what && what !== 'type' && what !== 'too-long';
    if (held) this.take(what);
    else {
      box.value = text;
      this.query.set(text);
      box.setSelectionRange(start, end);
    }
    if (what === 'too-long') { this.take(what); return; }
    const press = () => { for (const key of keys) this.onKey(new KeyboardEvent('keydown', { key })); };
    // The rows are complete only with the answer to an amount.
    const wait = held || !keys.length ? null : this.tools.pendingAnswer(text);
    if (wait) void wait.then(() => { if (this.dlg().nativeElement.open && !this.held() && this.query() === text) press(); }); else press();
  }

  toggle() {
    const d = this.dlg().nativeElement;
    if (d.open) d.close(); else this.open();
  }

  protected onClose() {
    // What was typed, dropped or pasted does not stay behind a closed window.
    this.clear();
    // Give focus back to where it was, unless choosing an item already moved the user on.
    if (this.doc.activeElement === this.doc.body) {
      this.opener?.focus();
      // The opener may be hidden now (phone menu closed): fall back to the menu button, then the page.
      if (this.doc.activeElement === this.doc.body) (this.doc.querySelector<HTMLElement>('.topbar .menu:not([hidden])') ?? this.doc.getElementById('main'))?.focus();
    }
    this.opener = null;
  }

  /** Starts over: no text in the box, nothing held, nothing on its way. */
  private clear(held: Held | null = null) {
    this.cancel();
    this.query.set('');
    this.active.set(0);
    this.problem.set(null);
    this.dragging.set(false);
    this.held.set(held);
  }

  protected onType(text: string) {
    this.clear();
    this.query.set(text);
  }

  private hold(held: Held) {
    this.clear(held);
    // On a touch screen the keyboard would cover the rows.
    const box = this.box().nativeElement;
    if (this.doc.defaultView?.matchMedia?.('(hover: none) and (pointer: coarse)').matches) box.blur(); else box.focus();
  }

  protected remove() {
    this.clear();
    this.box().nativeElement.focus(); // the button is gone
  }

  /** The arrow keys move through the rows from here too. */
  protected onRemoveKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    this.box().nativeElement.focus();
    this.onKey(e);
  }

  private onPaste(e: ClipboardEvent) {
    if (!this.dlg().nativeElement.open) return;
    e.stopPropagation();
    const dt = e.clipboardData;
    const text = dt?.getData('text/plain') ?? '';
    const what = this.judge(text, Array.from(dt?.files ?? []));
    if (what === null) return;
    if (what === 'type') {
      const box = this.box().nativeElement;
      if (e.target === box) return; // the browser puts it at the cursor
      e.preventDefault();
      this.onType(text.trim());
      box.focus();
      return;
    }
    e.preventDefault();
    this.take(what);
  }

  /** What pasted content is for: to be held, to go into the box, or nothing. */
  private judge(text: string, files: File[]): Held | 'type' | 'too-long' | null {
    // Other text wins over a file: a copy from a spreadsheet has a picture of the cells as well.
    if (!text.trim() || onlyNames(text, files)) return files.length ? { files } : null;
    const p = readPasted(text);
    return p.do === 'hold' ? p : p.do;
  }

  private take(what: Held | 'too-long') {
    if (what !== 'too-long') this.hold(what);
    else this.problem.set(this.i18n.t('The new text is too long to paste here (limit {n} characters).', { n: this.number(MAX_HANDOFF) }));
  }

  private onDrag(e: DragEvent) {
    if (!this.dlg().nativeElement.open || !hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    this.dragging.set(true);
    clearTimeout(this.gone);
    this.gone = setTimeout(() => this.dragging.set(false), DRAG_GONE_MS);
  }

  private onDrop(e: DragEvent) {
    if (!this.dlg().nativeElement.open || !hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    this.dragging.set(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) this.hold({ files });
  }

  protected onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.dlg().nativeElement.close();
  }

  protected onKey(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return; // Enter that confirms IME text must not pick a result
    const n = this.results().length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) this.active.set((this.active() + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) this.active.set((this.active() - 1 + n) % n); }
    else if (e.key === 'Home' && n) { e.preventDefault(); this.active.set(0); }
    else if (e.key === 'End' && n) { e.preventDefault(); this.active.set(n - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); this.enter(); }
  }

  /** Right after the first digit the units may still be on their way: the answer they give is what Enter is for. */
  private enter() {
    const q = this.query();
    const pick = () => { const r = this.results()[this.active()]; if (r) this.choose(r); };
    const wait = this.held() ? null : this.tools.pendingAnswer(q);
    if (wait) void wait.then(() => { if (this.dlg().nativeElement.open && !this.held() && this.query() === q) pick(); }); else pick();
  }

  /** Only a real mouse move selects a row; the scrolling done by the arrow keys must not steal the selection. */
  protected hover(e: PointerEvent, i: number) {
    if (e.movementX !== 0 || e.movementY !== 0) this.active.set(i);
  }

  protected onPick() {
    const el = this.picker().nativeElement;
    const list = Array.from(el.files ?? []);
    el.value = ''; // so the same file can be chosen again
    if (list.length) this.hold({ files: list });
  }

  /**
   * Hands what is held to the tool of a row. The window stays until the tool has opened, so nothing is lost when a page with unsaved
   * changes is not left, a file is not text or the tool cannot be loaded. Until then `clear` cancels it, and so does another row.
   */
  private async give(h: Held, row: string, to: NonNullable<PaletteItem['take']>) {
    if (this.sending?.held === h && this.sending.row === row) return;
    this.cancel();
    const stop = new AbortController();
    const signal = stop.signal;
    this.sending = { held: h, row, stop };
    this.slow = setTimeout(() => this.opening.set(row), SLOW_MS);
    this.problem.set(null);
    let end: Entered;
    if ('files' in h && !to.text) end = await this.files.deliver(h.files, to.tool, to.mode, false, undefined, signal);
    else {
      let text: string;
      try {
        text = 'text' in h ? h.text : await readTextFile(h.files[0], MAX_TEXT_FILE);
      } catch (e) {
        if (signal.aborted) return;
        this.settled();
        this.problem.set(rejectedFileText(this.i18n, (h as { files: readonly File[] }).files[0].name, fileProblemText(this.i18n, e)));
        return;
      }
      if (signal.aborted) return;
      end = await this.handoff.deliver(text, to, false, MAX_HANDOFF, undefined, signal);
    }
    if (signal.aborted) return;
    this.settled();
    if (end === 'failed') this.problem.set(this.i18n.t('This tool could not be opened. Check your connection and try again.'));
    if (end !== 'opened') return;
    if (to.job) this.prefs.visitAction(to.job);
    this.clear();
    this.opener = null;
    this.dlg().nativeElement.close();
    this.doc.getElementById('main')?.focus();
  }

  /** Like `give`: the window stays until the converter has opened. */
  private async giveAnswer(a: UnitAnswer) {
    const end = await this.tools.openAnswer(a);
    if (end === 'failed') this.problem.set(this.i18n.t('This tool could not be opened. Check your connection and try again.'));
    if (end !== 'opened') return;
    this.opener = null;
    this.dlg().nativeElement.close();
    this.doc.getElementById('main')?.focus();
  }

  /** Stops a hand-over that is under way: nothing may arrive in a tool afterwards. */
  private cancel() {
    this.sending?.stop.abort();
    this.settled();
  }

  private settled() {
    this.sending = null;
    clearTimeout(this.slow);
    this.opening.set(null);
  }

  protected choose(it: PaletteItem) {
    const h = this.held();
    if (it.take) { if (h) void this.give(h, it.id, it.take); return; }
    if (it.action === 'open-file') {
      this.picker().nativeElement.click();
      return;
    }
    if (it.answer) { void this.giveAnswer(it.answer); return; }
    this.opener = null;
    this.dlg().nativeElement.close();
    if (it.kind === 'Job') this.prefs.visitAction(it.id.slice(4));
    if (it.url) { void this.router.navigateByUrl(it.url, { replaceUrl: it.kind === 'Job' && samePage(it.url, this.router.url) }).then(() => this.doc.getElementById('main')?.focus()); return; }
    if (it.action === 'tour') void this.tour.start();
    else if (it.action?.startsWith('theme-')) this.theme.set(it.action.slice(6) as Parameters<ThemeService['set']>[0]);
  }
}

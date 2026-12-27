import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FileAction, fileActions } from '../../core/files/file-actions';
import { FileHandoff, MAX_TEXT_FILE } from '../../core/files/file-handoff';
import { readTextFile } from '../../core/files/text-file';
import { DetectKind } from '../../core/detect/detect';
import { Handoff, MAX_HANDOFF } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { FileDrop } from '../../shared/file-drop';
import { FilePick } from '../../shared/file-pick';
import { ToolPrefs } from '../../core/tools/tool-prefs';
import { TOOLS } from '../../core/tools/tool-registry';
import { formatBytes } from '../../core/offline/offline';
import { ExtensionArrival } from '../../core/extension/extension-arrival';
import { ExtensionBridge } from '../../core/extension/extension-bridge';
import { MAX_IMAGE_BYTES, MAX_TEXT_BYTES, ExtensionError, Fragment, hasBrokenId, parseFragment, withoutFragment } from '../../core/extension/extension-protocol';
import { takeBrokenFragment, takeCapturedFragment } from '../../core/extension/fragment';
import { SuggestTag } from '../../core/extension/suggest-tag';
import { PickerRow, pickerRows, resolveTool, rowName } from '../../core/extension/tool-map';

/** What the page shows while or after asking the browser extension for content. */
type Ask = { state: 'loading' } | { state: 'error'; error: ExtensionError | 'no-extension' | 'bad-link' };

/**
 * "Open with…": shows the files chosen or dropped on the home page or opened from the installed app with what can be done with
 * them, or what was shared to Morph (a link or text) with the tools that can take it. Nothing is read until a row is picked, and
 * nothing leaves the device.
 */
@Component({
  selector: 'app-open-page',
  imports: [RouterLink, SuggestTag, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './open-page.html',
  styleUrl: './open-page.scss',
})
export class OpenPage {
  protected readonly i18n = inject(I18n);
  private readonly files = inject(FileHandoff);
  private readonly handoff = inject(Handoff);
  private readonly prefs = inject(ToolPrefs);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly bridge = inject(ExtensionBridge);
  private readonly arrival = inject(ExtensionArrival);
  protected readonly bytes = formatBytes;
  /** The caps are decimal (5,000,000 and 25,000,000 bytes), so they are shown as 5 MB and 25 MB (formatBytes would say 4.8 and 24). */
  protected readonly limits = { text: `${MAX_TEXT_BYTES / 1_000_000} MB`, image: `${MAX_IMAGE_BYTES / 1_000_000} MB` };
  /** Set while content from the browser extension is being fetched, or when that did not work. */
  protected readonly ask = signal<Ask | null>(null);
  /** The "Choose a file" button of the drop zone, which takes focus when the error card appears. */
  private readonly choose = viewChild<ElementRef<HTMLElement>>('choose');
  /** The tool the extension suggested, kept for the "drop the image here" fallback. */
  private suggested: string | undefined;
  /** A picture of an image that came over, shown while the person picks a tool. Revoked when the page is left. */
  protected readonly preview = signal<string | null>(null);
  /** Content from the extension that still needs a tool. */
  protected readonly waiting = computed(() => {
    const h = this.arrival.held();
    return h && !h.opened ? h : null;
  });

  protected readonly held = this.files.held;
  protected readonly shared = signal('');
  /** The check of a file that goes on as text, and why it was refused. */
  protected readonly pick = new FilePick();
  protected readonly first = computed(() => this.held()[0] ?? null);
  protected readonly rows = computed<(PickerRow & { info: (typeof TOOLS)[number] })[]>(() => {
    const w = this.waiting();
    if (w) return pickerRows(w.kind === 'text' ? { kind: 'text', text: w.text ?? '' } : { kind: 'image', mime: w.mime, name: w.name }).map((r) => ({ ...r, info: TOOLS.find((t) => t.id === r.tool)! }));
    return this.shared() && !this.first() ? pickerRows({ kind: 'text', text: this.shared() }).map((r) => ({ ...r, info: TOOLS.find((t) => t.id === r.tool)! })) : [];
  });

  /** What can be done with the files, best first. */
  protected readonly actions = computed(() => (this.waiting() ? [] : fileActions(this.held())).map((a) => ({ ...a, info: TOOLS.find((t) => t.id === a.tool)! })));

  /** The row Morph suggests for what arrived, if the text looks like something. */
  protected readonly suggestion = computed(() => this.rows().find((r) => r.hint) ?? null);

  /** The line under the title: only when there is something to pick a tool for, and not when the banner above says the same. */
  protected readonly intro = computed(() => !this.ask() && this.rows().length > 0 && (!this.waiting() || this.arrival.bannerClosed()));

  private focusedFor: string | null = null;

  constructor() {
    effect(() => { this.choose()?.nativeElement.focus(); });
    effect(() => {
      // Once the suggestion appears, move focus to its row (the first one), unless the person has already moved focus somewhere.
      const key = this.suggestion() ? `${this.suggestion()!.tool}:${this.suggestion()!.mode ?? ''}:${this.suggestion()!.hint}` : null;
      if (key === this.focusedFor) return;
      this.focusedFor = key;
      if (!key) return;
      setTimeout(() => {
        const active = this.doc.activeElement;
        if (active && active !== this.doc.body && active.id !== 'main') return;
        this.host.nativeElement.querySelector<HTMLElement>('ul.tools button.tool')?.focus();
      });
    });
    effect(() => {
      // Files opened or dropped while older content from the extension waits, or is in a tool: the newer ones are what the person wants now.
      if (this.held().length) untracked(() => this.superseded());
    });
    // Leaving the page forgets the files. A tool that was picked already has its own copy.
    inject(DestroyRef).onDestroy(() => {
      this.files.hold([]);
      this.revokePreview();
    });
    effect(() => {
      // A picture of the arrived image, as a Blob object URL (never a data address); replaced or revoked as the content changes.
      const w = this.waiting();
      untracked(() => {
        this.revokePreview();
        if (w?.file) this.preview.set(URL.createObjectURL(w.file));
      });
    });
    const frag = takeCapturedFragment() ?? this.readFragment();
    if (frag) void this.fetchFromExtension(frag);
    else if (this.broken || takeBrokenFragment()) this.ask.set({ state: 'error', error: 'bad-link' });
    // A second share while this page is open arrives as new query parameters on the same page.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(() => this.fromAddress());
  }

  private broken = false;

  private superseded() {
    this.pick.reset();
    this.arrival.supersede();
    if (this.ask()?.state === 'error') this.ask.set(null);
  }

  /** Fallback when the app was not started through main.ts: read and remove the fragment here. */
  private readFragment(): Fragment | null {
    const win = this.doc.defaultView;
    const f = win ? parseFragment(win.location.hash) : null;
    this.broken = !!win && !f && hasBrokenId(win.location.hash);
    if (win && (f || this.broken)) { try { win.history.replaceState(win.history.state, '', withoutFragment(win.location)); } catch { /* ignore */ } }
    return f;
  }

  private revokePreview() {
    const url = this.preview();
    if (url) URL.revokeObjectURL(url);
    this.preview.set(null);
  }

  private async fetchFromExtension(frag: Fragment) {
    this.suggested = frag.tool;
    this.ask.set({ state: 'loading' });
    const r = await this.bridge.take(frag.id);
    if (r.status === 'no-extension') { this.ask.set({ state: 'error', error: 'no-extension' }); return; }
    if (!r.parsed.ok) { this.ask.set({ state: 'error', error: r.parsed.error }); return; }
    const a = r.parsed.arrival;
    this.ask.set(null);
    this.arrival.receive(a, r.extId);
    // The tool the extension named (in its answer, else in the address) opens at once; with none, or one that cannot take this, the person picks.
    const target = resolveTool(a.kind === 'text' ? { kind: 'text' } : { kind: 'image', mime: a.mime, name: a.name }, a.tool ?? frag.tool);
    if (target) this.arrival.open(target, true);
  }

  /** The drop zone for an image the extension could not read: the person gives the file themselves. */
  protected pickImage(files: FileList | File[] | null | undefined) {
    const f = Array.from(files ?? []).find((x) => x.type.startsWith('image/'));
    if (!f) return;
    this.ask.set(null);
    this.files.hold([f]);
    const target = this.suggested ? resolveTool({ kind: 'image', mime: f.type, name: f.name }, this.suggested) : null;
    if (target) this.files.send(target.tool, target.mode, true);
  }

  protected onPickImage(ev: Event) {
    const input = ev.target as HTMLInputElement;
    this.pickImage(input.files);
    input.value = '';
  }

  protected onDropImage(ev: DragEvent) {
    ev.preventDefault();
    this.pickImage(ev.dataTransfer?.files);
  }

  protected rowName = rowName;

  private fromAddress() {
    const q = this.route.snapshot.queryParamMap;
    const text = [q.get('text'), q.get('url'), q.get('title')].filter((v, i, a): v is string => !!v && a.indexOf(v) === i).join('\n').slice(0, MAX_HANDOFF);
    if (!text) return;
    this.files.hold([]);
    this.superseded();
    this.shared.set(text);
    // The text came in the address; take it out so it is not kept in the history or a bookmark.
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  /** Other files, chosen here or dropped on the page, take the place of these. */
  protected onFiles(files: File[]) {
    void this.files.choose(files);
    this.focusPage();
  }

  /** The row that was pressed goes away with this page. The page area stays, so keyboard and screen reader users are not left on nothing. */
  private focusPage() {
    this.doc.getElementById('main')?.focus({ preventScroll: true });
  }

  /** Hands shared text, or what came from the browser extension, to a tool. */
  protected open(row: PickerRow) {
    if (this.waiting()) this.arrival.open({ tool: row.tool, mode: row.mode }, true, row.hint);
    else if (this.shared()) this.handoff.send(this.shared(), { tool: row.tool, label: row.tool, mode: row.mode });
    this.focusPage();
  }

  /** Hands the files to the tool of an action: as they are, or as text for a tool with a text box. */
  protected run(a: FileAction) {
    this.pick.reset();
    const f = this.first();
    if (!f) return;
    if (!a.text) {
      if (a.job) this.prefs.visitAction(a.job);
      this.files.send(a.tool, a.mode);
      this.focusPage();
      return;
    }
    void this.pick.open(f, () => readTextFile(f, MAX_TEXT_FILE), (text) => {
      if (this.first() !== f) return; // another file arrived in the meantime
      if (!this.handoff.send(text, { tool: a.tool, label: a.tool, mode: a.mode })) void this.router.navigate(['/', a.tool]);
      this.focusPage();
    });
  }
}

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FileHandoff, MAX_TEXT_FILE, matchToolsForAll } from '../../core/files/file-handoff';
import { Handoff, MAX_HANDOFF } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { TOOLS } from '../../core/tools/tool-registry';
import { formatBytes } from '../../core/offline/offline';

/** Tools that take a piece of shared text. */
const TEXT_TOOLS: readonly { tool: string; mode?: string }[] = [
  { tool: 'json' }, { tool: 'yaml' }, { tool: 'data' }, { tool: 'query' }, { tool: 'format' }, { tool: 'types' }, { tool: 'encode' }, { tool: 'hash', mode: 'hash' }, { tool: 'qr' }, { tool: 'text', mode: 'count' },
];

/**
 * "Open with…": shows what was dropped on the home page, opened from the installed app or shared to Morph
 * (a link or text), and lists the tools that can take it. Nothing is read until a tool is picked, and nothing leaves the device.
 */
@Component({
  selector: 'app-open-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './open-page.html',
  styleUrl: './open-page.scss',
})
export class OpenPage {
  protected readonly i18n = inject(I18n);
  private readonly files = inject(FileHandoff);
  private readonly handoff = inject(Handoff);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly bytes = formatBytes;

  protected readonly held = this.files.held;
  protected readonly shared = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly first = computed(() => this.held()[0] ?? null);
  protected readonly rows = computed(() => {
    const f = this.first();
    if (f) return matchToolsForAll(this.held()).map((m) => ({ ...m, info: TOOLS.find((t) => t.id === m.tool)! }));
    return this.shared() ? TEXT_TOOLS.map((m) => ({ tool: m.tool, text: true, info: TOOLS.find((t) => t.id === m.tool && t.ready)! })).filter((r) => r.info) : [];
  });

  constructor() {
    // Leaving the page forgets the files. A tool that was picked already has its own copy.
    inject(DestroyRef).onDestroy(() => this.files.hold([]));
    // A second share while this page is open arrives as new query parameters on the same page.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(() => this.fromAddress());
  }

  private fromAddress() {
    const q = this.route.snapshot.queryParamMap;
    const text = [q.get('text'), q.get('url'), q.get('title')].filter((v, i, a): v is string => !!v && a.indexOf(v) === i).join('\n').slice(0, MAX_HANDOFF);
    if (!text) return;
    this.shared.set(text);
    // The text came in the address; take it out so it is not kept in the history or a bookmark.
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  protected async open(row: { tool: string; text: boolean }) {
    this.error.set(null);
    const tool = TEXT_TOOLS.find((t) => t.tool === row.tool);
    const f = this.first();
    if (!f) {
      const text = this.shared();
      if (!text) return;
      this.handoff.send(text, { tool: row.tool, label: row.tool, mode: tool?.mode });
      return;
    }
    if (row.text) {
      if (f.size > MAX_TEXT_FILE) { this.error.set('This file is too large to open as text here.'); return; }
      let text: string;
      try {
        text = await f.text();
      } catch {
        this.error.set('This file could not be read.');
        return;
      }
      const mode = row.tool === 'yaml' && /\.json$/i.test(f.name) ? 'json-to-yaml' : tool?.mode;
      if (!this.handoff.send(text, { tool: row.tool, label: row.tool, mode })) void this.router.navigate(['/', row.tool]);
      return;
    }
    this.files.send(row.tool);
  }
}

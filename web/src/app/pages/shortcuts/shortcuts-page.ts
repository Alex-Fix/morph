import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EDITOR_KEYS } from '../../core/code-editor/code-keys';
import { I18n } from '../../core/i18n/i18n.service';
import { isMac } from '../../core/palette/palette';
import { NOT_A_SHORTCUT, comboOf, showKeys } from '../../core/shortcuts/shortcut-keys';
import { Shortcuts } from '../../core/shortcuts/shortcuts.service';

/** `id` marks a shortcut people can change (see core/shortcuts/shortcut-keys.ts); its keys come from there. */
export interface Shortcut { keys: readonly string[]; what: string; id?: string; macKeys?: readonly string[] }
export interface ShortcutGroup { title: string; rows: readonly Shortcut[] }

/**
 * Every keyboard shortcut in Morph. The texts are English keys, translated when shown. Keep in step with the code that
 * handles each key. Esc inside the code editor (Python, SQLite) never reaches the window, tour or menu handlers: it only
 * closes the editor's find panel or lets the next Tab leave the editor (see the code editor group, from EDITOR_KEYS).
 */
export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  { title: 'Anywhere', rows: [
    { keys: ['Ctrl+K'], what: 'Open quick open: find any tool, page or action', id: 'quick-open' },
    { keys: ['Esc'], what: 'Close the open window, the tour or the phone menu' },
    { keys: ['Tab', 'Shift+Tab'], what: 'Move between buttons, links and fields' },
  ] },
  { title: 'Menu and search', rows: [
    { keys: ['Enter'], what: 'Open the first result of the search on the home page or in the menu: a job link if there is one, otherwise a tool' },
    { keys: ['Esc'], what: 'Clear the menu search' },
  ] },
  { title: 'Quick open window', rows: [
    { keys: ['↑', '↓'], what: 'Move through the results' },
    { keys: ['Home', 'End'], what: 'Jump to the first or last result' },
    { keys: ['Enter'], what: 'Open the highlighted result' },
    { keys: ['Ctrl+V'], what: 'Paste a file or text to see what you can do with it' },
  ] },
  { title: 'Guided tour', rows: [{ keys: ['Esc'], what: 'Stop the tour' }] },
  { title: 'Markdown editor', rows: [
    { keys: ['Ctrl+B'], what: 'Bold the selected text', id: 'md-bold' },
    { keys: ['Ctrl+I'], what: 'Italic for the selected text', id: 'md-italic' },
  ] },
  { title: 'Edit a CSV file', rows: [
    { keys: ['Ctrl+Z'], what: 'Undo the last table edit', id: 'csv-undo' },
    { keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], what: 'Redo the table edit', id: 'csv-redo' },
    { keys: ['Ctrl+V'], what: 'Open the CSV text you pasted' },
  ] },
  { title: 'Code editor (Python, JavaScript, C# and SQLite)', rows: EDITOR_KEYS },
];

export { showKeys };

@Component({
  selector: 'app-shortcuts-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shortcuts-page.html',
  styleUrl: './shortcuts-page.scss',
})
export class ShortcutsPage {
  protected readonly i18n = inject(I18n);
  protected readonly store = inject(Shortcuts);
  private readonly doc = inject(DOCUMENT);
  protected readonly groups = SHORTCUT_GROUPS;
  protected readonly mac = isMac();
  protected readonly show = (k: string) => showKeys(k, this.mac);

  /** The shortcut waiting for a new key press. */
  protected readonly capturing = signal<string | null>(null);
  /** The last result, for screen readers: a problem (alert) or "Saved". */
  protected readonly note = signal<{ id: string; text: string; params?: Record<string, string>; bad: boolean } | null>(null);

  protected keysOf(r: Shortcut): readonly string[] { return r.id ? this.store.keys(r.id) : this.mac && r.macKeys ? r.macKeys : r.keys; }

  protected startCapture(id: string): void {
    this.note.set(null);
    this.capturing.set(this.capturing() === id ? null : id);
    this.focus(this.capturing() ? '.cap' : '#chg-' + id);
  }

  /** Leaving the button ends the capture without a change. */
  protected stopCapture(id: string): void {
    if (this.capturing() === id) this.capturing.set(null);
  }

  private focus(selector: string): void {
    setTimeout(() => this.doc.querySelector<HTMLElement>(selector)?.focus());
  }

  /** Takes the next key press for the shortcut being changed. Tab moves on and Esc cancels, like everywhere else. */
  protected onCapture(ev: KeyboardEvent, id: string): void {
    if (ev.key === 'Tab') return; // moves on as usual; leaving the button ends the capture
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.key === 'Escape') { this.capturing.set(null); this.focus('#chg-' + id); return; }
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(ev.key)) return; // wait for the real key
    const combo = comboOf(ev);
    const bad = combo ? this.store.set(id, combo) : { problem: NOT_A_SHORTCUT };
    this.capturing.set(null);
    this.focus('#chg-' + id);
    this.note.set(bad ? { id, text: bad.problem, params: bad.other ? { name: bad.other } : undefined, bad: true } : { id, text: 'Saved', bad: false });
  }

  protected reset(id: string): void {
    this.store.reset(id);
    this.note.set({ id, text: 'Back to the original key', bad: false });
    this.focus('#chg-' + id);
  }

  protected resetAll(): void {
    this.store.resetAll();
    this.note.set({ id: '', text: 'All shortcuts are back to the original keys', bad: false });
    this.focus('#chg-' + (this.groups[0].rows.find((r) => r.id)?.id ?? ''));
  }

  protected noteOf(bad: boolean): string {
    return this.note()?.bad === bad ? this.noteText() : '';
  }

  protected noteText(): string {
    const n = this.note();
    if (!n) return '';
    const p = n.params ? { name: this.i18n.t(n.params['name']) } : undefined;
    return this.i18n.t(n.text, p);
  }
}

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n.service';
import { shortcutLabel } from '../../core/palette/palette';

export interface Shortcut { keys: readonly string[]; what: string }
export interface ShortcutGroup { title: string; rows: readonly Shortcut[] }

/** Every keyboard shortcut in Morph. The texts are English keys, translated when shown. Keep in step with the code that handles each key. */
export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  { title: 'Anywhere', rows: [
    { keys: ['Ctrl+K'], what: 'Open quick open: find any tool, page or action' },
    { keys: ['Esc'], what: 'Close the open window, the tour or the phone menu' },
    { keys: ['Tab', 'Shift+Tab'], what: 'Move between buttons, links and fields' },
  ] },
  { title: 'Menu and search', rows: [
    { keys: ['Enter'], what: 'Open the first tool that matches what you typed in the menu search' },
    { keys: ['Esc'], what: 'Clear the menu search' },
  ] },
  { title: 'Quick open window', rows: [
    { keys: ['↑', '↓'], what: 'Move through the results' },
    { keys: ['Home', 'End'], what: 'Jump to the first or last result' },
    { keys: ['Enter'], what: 'Open the highlighted result' },
  ] },
  { title: 'Guided tour', rows: [{ keys: ['Esc'], what: 'Stop the tour' }] },
  { title: 'Markdown editor', rows: [
    { keys: ['Ctrl+B'], what: 'Bold the selected text' },
    { keys: ['Ctrl+I'], what: 'Italic for the selected text' },
  ] },
  { title: 'CSV viewer and editor', rows: [
    { keys: ['Ctrl+Z'], what: 'Undo the last table edit' },
    { keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], what: 'Redo the table edit' },
    { keys: ['Ctrl+V'], what: 'Open the CSV text you pasted' },
  ] },
];

/** "Ctrl+K" shown as "⌘K" on a Mac. */
export function showKeys(keys: string, mac: boolean): string {
  return mac ? keys.replace(/Ctrl\+Shift\+/g, '⇧⌘').replace(/Ctrl\+/g, '⌘') : keys;
}

@Component({
  selector: 'app-shortcuts-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shortcuts-page.html',
  styleUrl: './shortcuts-page.scss',
})
export class ShortcutsPage {
  protected readonly i18n = inject(I18n);
  protected readonly groups = SHORTCUT_GROUPS;
  protected readonly mac = shortcutLabel(typeof navigator === 'undefined' ? '' : navigator.platform) === '⌘K';
  protected readonly show = (k: string) => showKeys(k, this.mac);
}

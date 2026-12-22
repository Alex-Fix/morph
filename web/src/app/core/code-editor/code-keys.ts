/**
 * The keyboard hint under a code editor. Pure: no Angular, no DOM. The translator is passed in, and each text is a
 * literal call on the translator, so the dictionary test sees every key.
 */
export interface Translator {
  t(text: string): string;
}

export interface HintOptions {
  /** Show Cmd instead of Ctrl. */
  readonly mac: boolean;
  /** The tool binds Ctrl/Cmd+Enter to Run. */
  readonly run: boolean;
  /** A plain textarea is shown (chosen, still loading, or the editor failed): Tab moves focus. */
  readonly plain: boolean;
  /** A read-only editor: Tab is not taken, so only Find is worth a word. */
  readonly readonly?: boolean;
  /**
   * A touch screen without hover: only the way out of an editor that takes Tab (a tablet may have a keyboard), without
   * the Ctrl/Cmd keys; the toolbar has Find and Run is a button. Nothing when Tab is not taken.
   */
  readonly touch?: boolean;
}

/** The hint for one editor state. Every statement in it is true for the box that is on screen. */
export function editorHint(i18n: Translator, o: HintOptions): string {
  if (o.touch) return o.plain || o.readonly ? '' : i18n.t('Tab indents. To leave the editor, press Esc, then Tab.');
  if (o.plain) {
    if (!o.run) return i18n.t('Tab moves to the next control.');
    return o.mac ? i18n.t('Tab moves to the next control. Cmd+Enter runs.') : i18n.t('Tab moves to the next control. Ctrl+Enter runs.');
  }
  if (o.readonly) return o.mac ? i18n.t('Cmd+F finds.') : i18n.t('Ctrl+F finds.');
  if (o.run) {
    return o.mac
      ? i18n.t('Tab indents. To leave the editor, press Esc, then Tab. Cmd+Enter runs. Cmd+F finds.')
      : i18n.t('Tab indents. To leave the editor, press Esc, then Tab. Ctrl+Enter runs. Ctrl+F finds.');
  }
  return o.mac
    ? i18n.t('Tab indents. To leave the editor, press Esc, then Tab. Cmd+F finds.')
    : i18n.t('Tab indents. To leave the editor, press Esc, then Tab. Ctrl+F finds.');
}

/** True for Ctrl+Enter, or Cmd+Enter on a Mac (either modifier is accepted, like the pages did before). */
export function isRunKey(ev: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey;
}

/**
 * The editor's keys, as shown on the keyboard shortcuts page. Read-only: they are not changeable through
 * `morph.shortcuts`. Keep in step with the keymap in code-editor-host.ts. `macKeys` replaces `keys` on a Mac when the
 * Mac binding is not simply Cmd for Ctrl.
 */
export const EDITOR_KEYS: readonly { keys: readonly string[]; macKeys?: readonly string[]; what: string }[] = [
  { keys: ['Tab', 'Shift+Tab'], macKeys: ['⇥', '⇧⇥'], what: 'Indent or outdent the line or the selected lines' },
  { keys: ['Esc'], what: 'Close find, or let the next Tab or Shift+Tab leave the code editor' },
  { keys: ['Ctrl+M'], macKeys: ['⇧⌥M'], what: 'Switch Tab between indenting and moving to the next control' },
  { keys: ['Ctrl+Enter'], what: 'Run the code' },
  { keys: ['Ctrl+F'], what: 'Find and replace in the code' },
  { keys: ['Ctrl+Alt+G'], what: 'Go to a line' },
];

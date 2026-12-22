import { Component, Provider, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { undo } from '@codemirror/commands';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodeEditor, CodeEditorMode } from './code-editor';
import { CODE_LANGUAGE_LOADER } from './code-editor-host';
import { EDITOR_PREFS_KEY } from './editor-prefs';
import { EditorPrefs } from './editor-prefs.service';
import { CodeView, MAX_VIEW_CHARS } from './code-view';

@Component({
  imports: [CodeEditor],
  template: `<app-code-editor [(value)]="code" language="python" label="Python code" describedBy="extra" [runShortcut]="true" [readonly]="ro()" (run)="runs = runs + 1" (mode)="mode = $event" />`,
})
class Host {
  code = signal('print(1)\n');
  ro = signal(false);
  runs = 0;
  mode: CodeEditorMode | '' = '';
}

@Component({
  imports: [CodeEditor],
  template: `<app-code-editor [(value)]="a" language="python" label="A" /><app-code-editor [(value)]="b" language="sql" label="B" />`,
})
class TwoHost {
  a = signal('x = 1');
  b = signal('SELECT 1');
}

beforeAll(() => {
  // jsdom has no layout. CodeMirror measures with these; empty answers are enough for the tests.
  const empty = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
  const rect = () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) }) as DOMRect;
  Range.prototype.getClientRects ??= empty;
  Range.prototype.getBoundingClientRect ??= rect;
});

async function render<T>(type: new () => T, state: DeferBlockState | null = DeferBlockState.Complete, providers: Provider[] = []): Promise<ComponentFixture<T>> {
  TestBed.configureTestingModule({ imports: [type], deferBlockBehavior: DeferBlockBehavior.Manual, providers });
  const f = TestBed.createComponent(type);
  f.detectChanges();
  if (state !== null) {
    for (const b of await f.getDeferBlocks()) await b.render(state);
  }
  f.detectChanges();
  await f.whenStable();
  return f;
}

const q = <E extends Element>(f: ComponentFixture<unknown>, sel: string) => (f.nativeElement as HTMLElement).querySelector<E>(sel);
const qa = (f: ComponentFixture<unknown>, sel: string) => Array.from((f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(sel));
const btn = (f: ComponentFixture<unknown>, text: string) => qa(f, 'button').find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
const viewOf = (f: ComponentFixture<unknown>, i = 0) => EditorView.findFromDOM(qa(f, '.cm-editor')[i])!;
const ctrlEnter = () => new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, ctrlKey: true, bubbles: true, cancelable: true });

beforeEach(() => localStorage.removeItem(EDITOR_PREFS_KEY));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(EDITOR_PREFS_KEY);
  TestBed.resetTestingModule();
});

describe('code editor: loading (placeholder)', () => {
  it('shows a working textarea with the value, the label and the hint, and Ctrl+Enter runs', async () => {
    const f = await render(Host, DeferBlockState.Placeholder);
    const area = q<HTMLTextAreaElement>(f, 'textarea')!;
    expect(area.value).toBe('print(1)\n');
    expect(area.getAttribute('aria-label')).toBe('Python code');
    const ids = area.getAttribute('aria-describedby')!.split(' ');
    expect(ids[0]).toBe('extra');
    expect(q(f, '#' + ids[1])?.textContent).toBe('Tab moves to the next control. Ctrl+Enter runs.');
    expect(f.componentInstance.mode).toBe('loading');
    // Find is already there (so the toolbar does not shift) but does nothing until the editor has loaded.
    expect(btn(f, 'Find')?.getAttribute('aria-disabled')).toBe('true');

    area.value = 'print(2)';
    area.dispatchEvent(new Event('input'));
    expect(f.componentInstance.code()).toBe('print(2)');
    const ev = ctrlEnter();
    area.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(f.componentInstance.runs).toBe(1);
  });
});

describe('code editor: ready', () => {
  it('builds CodeMirror with the label, description, hint and the value', async () => {
    const f = await render(Host);
    expect(q(f, 'textarea')).toBeNull();
    const content = q<HTMLElement>(f, '.cm-content')!;
    expect(content.getAttribute('aria-label')).toBe('Python code');
    expect(content.getAttribute('role')).toBe('textbox');
    expect(content.getAttribute('aria-multiline')).toBe('true');
    expect(content.getAttribute('translate')).toBe('no');
    const ids = content.getAttribute('aria-describedby')!.split(' ');
    expect(ids[0]).toBe('extra');
    expect(q(f, '#' + ids[1])?.textContent).toContain('Tab indents. To leave the editor, press Esc, then Tab.');
    expect(q(f, '.cm-gutters')?.getAttribute('aria-hidden')).toBe('true');
    expect(viewOf(f).state.doc.toString()).toBe('print(1)\n');
    expect(f.componentInstance.mode).toBe('editor');
    expect(btn(f, 'Find')).toBeTruthy();
  });

  it('keeps the value in step both ways, puts outside changes in the undo history and does not loop', async () => {
    const f = await render(Host);
    const view = viewOf(f);
    view.dispatch({ changes: { from: 0, insert: '# hi\n' }, userEvent: 'input.type' });
    expect(f.componentInstance.code()).toBe('# hi\nprint(1)\n');

    f.componentInstance.code.set('x = 2');
    f.detectChanges();
    await f.whenStable();
    expect(view.state.doc.toString()).toBe('x = 2');
    expect(f.componentInstance.code()).toBe('x = 2');
    undo(view);
    expect(view.state.doc.toString()).toBe('# hi\nprint(1)\n');
    expect(f.componentInstance.code()).toBe('# hi\nprint(1)\n');

    // Setting the same value again changes nothing.
    const before = view.state;
    f.componentInstance.code.set('# hi\nprint(1)\n');
    f.detectChanges();
    expect(view.state).toBe(before);
  });

  it('runs on Ctrl+Enter inside the editor', async () => {
    const f = await render(Host);
    const ev = ctrlEnter();
    q<HTMLElement>(f, '.cm-content')!.dispatchEvent(ev);
    expect(f.componentInstance.runs).toBe(1);
    expect(viewOf(f).state.doc.toString()).toBe('print(1)\n');
  });

  it('is read-only when asked', async () => {
    const f = await render(Host);
    f.componentInstance.ro.set(true);
    f.detectChanges();
    await f.whenStable();
    expect(viewOf(f).state.readOnly).toBe(true);
    expect(q(f, '.cm-content')?.getAttribute('aria-readonly')).toBe('true');
  });

  it('blocks dropped files and inserts nothing', async () => {
    const f = await render(Host);
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { files: [new File(['evil'], 'a.py')], types: ['Files'], getData: () => '' } });
    q<HTMLElement>(f, '.cm-content')!.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(viewOf(f).state.doc.toString()).toBe('print(1)\n');
  });

  it('opens find from the toolbar button', async () => {
    const f = await render(Host);
    btn(f, 'Find')!.click();
    f.detectChanges();
    expect(q(f, '.cm-search input[name=search]')).toBeTruthy();
  });
});

describe('code editor: the swap from the placeholder keeps focus and selection', () => {
  // Chrome fires blur on the focused textarea while Angular removes it; the synthetic blur stands in for that.
  async function typeInPlaceholder() {
    const f = await render(Host, DeferBlockState.Placeholder);
    const area = q<HTMLTextAreaElement>(f, 'textarea')!;
    area.focus();
    area.value = 'print(1234567)\n';
    area.dispatchEvent(new Event('input'));
    area.setSelectionRange(5, 9);
    area.dispatchEvent(new Event('select'));
    area.dispatchEvent(new FocusEvent('blur'));
    return { f, area };
  }

  it('moves focus and the selection into the editor', async () => {
    const { f } = await typeInPlaceholder();
    for (const b of await f.getDeferBlocks()) await b.render(DeferBlockState.Complete);
    f.detectChanges();
    await f.whenStable();
    expect(document.activeElement).toBe(q(f, '.cm-content'));
    const view = viewOf(f);
    expect(view.state.doc.toString()).toBe('print(1234567)\n');
    expect([view.state.selection.main.from, view.state.selection.main.to]).toEqual([5, 9]);
  });

  it('moves focus and the selection into the fallback textarea when the editor fails to load', async () => {
    const { f, area } = await typeInPlaceholder();
    for (const b of await f.getDeferBlocks()) await b.render(DeferBlockState.Error);
    f.detectChanges();
    await f.whenStable();
    const next = q<HTMLTextAreaElement>(f, 'textarea')!;
    expect(next).not.toBe(area);
    expect(document.activeElement).toBe(next);
    expect([next.selectionStart, next.selectionEnd]).toEqual([5, 9]);
    expect(next.value).toBe('print(1234567)\n');
  });

  it('does not take focus when focus really moved elsewhere before the editor loaded', async () => {
    const f = await render(Host, DeferBlockState.Placeholder);
    const area = q<HTMLTextAreaElement>(f, 'textarea')!;
    area.focus();
    const other = document.createElement('button');
    document.body.appendChild(other);
    try {
      other.focus(); // a real blur: the textarea stays in the page
      await Promise.resolve();
      for (const b of await f.getDeferBlocks()) await b.render(DeferBlockState.Complete);
      f.detectChanges();
      await f.whenStable();
      expect(q(f, '.cm-content')).toBeTruthy();
      expect(document.activeElement).toBe(other);
    } finally {
      other.remove();
    }
  });

  it('does nothing when the editor is destroyed while its focused textarea goes away', async () => {
    const f = await render(Host, DeferBlockState.Placeholder);
    const area = q<HTMLTextAreaElement>(f, 'textarea')!;
    area.focus();
    const editor = f.debugElement.query(By.directive(CodeEditor)).componentInstance as unknown as { cdr: { detectChanges(): void } };
    const cd = vi.spyOn(editor.cdr, 'detectChanges');
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    const errors = vi.spyOn(console, 'error');
    area.dispatchEvent(new FocusEvent('blur')); // Chrome's blur during removal
    const root = f.nativeElement as HTMLElement;
    f.destroy();
    root.remove(); // the page went away with it
    expect(area.isConnected).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(cd).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    spy.mockRestore();
    errors.mockRestore();
  });

  it('does not steal focus when the textarea was not focused', async () => {
    const f = await render(Host, DeferBlockState.Placeholder);
    for (const b of await f.getDeferBlocks()) await b.render(DeferBlockState.Complete);
    f.detectChanges();
    expect(document.activeElement).not.toBe(q(f, '.cm-content'));
  });
});

describe('code editor: Esc and the find panel', () => {
  it('keeps Esc inside the editor (the tour and the phone menu never see it), in the content and in find', async () => {
    const f = await render(Host);
    const seen = vi.fn();
    document.addEventListener('keydown', seen);
    try {
      q<HTMLElement>(f, '.cm-content')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      btn(f, 'Find')!.click();
      const field = q<HTMLInputElement>(f, '.cm-search input[name=search]')!;
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      expect(q(f, '.cm-search')).toBeNull();
      expect(seen).not.toHaveBeenCalled();
      // Other keys still bubble.
      q<HTMLElement>(f, '.cm-content')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      expect(seen).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', seen);
    }
  });

  it('runs on Ctrl+Enter inside the find panel instead of finding the next match', async () => {
    const f = await render(Host);
    btn(f, 'Find')!.click();
    q<HTMLInputElement>(f, '.cm-search input[name=search]')!.dispatchEvent(ctrlEnter());
    expect(f.componentInstance.runs).toBe(1);
  });
});

describe('code editor: failure paths', () => {
  it('falls back to the textarea and the note when CodeMirror throws while starting', async () => {
    vi.spyOn(EditorState, 'create').mockImplementation(() => { throw new Error('no editor here'); });
    const f = await render(Host);
    expect(q(f, '.cm-editor')).toBeNull();
    expect(q<HTMLTextAreaElement>(f, 'textarea')?.value).toBe('print(1)\n');
    expect((f.nativeElement as HTMLElement).textContent).toContain('The code editor could not load');
    expect(f.componentInstance.mode).toBe('failed');
    expect(btn(f, 'Plain text box')).toBeUndefined();
  });

  it('keeps a working editor without colours and says nothing when the language pack fails', async () => {
    const f = await render(Host, DeferBlockState.Complete, [{ provide: CODE_LANGUAGE_LOADER, useValue: () => Promise.reject(new Error('offline')) }]);
    await new Promise((r) => setTimeout(r, 0));
    f.detectChanges();
    expect(q(f, '.cm-editor')).toBeTruthy();
    expect(qa(f, '[class^=tok-]')).toHaveLength(0);
    expect((f.nativeElement as HTMLElement).textContent).not.toContain('could not load');
    expect(f.componentInstance.mode).toBe('editor');
  });
});

describe('code editor: failed to load', () => {
  it('keeps the textarea with the value, shows the note, hides the plain toggle, and still runs', async () => {
    const f = await render(Host, DeferBlockState.Error);
    const area = q<HTMLTextAreaElement>(f, 'textarea')!;
    expect(area.value).toBe('print(1)\n');
    expect((f.nativeElement as HTMLElement).textContent).toContain('The code editor could not load, so this is a plain text box. Your code runs the same.');
    expect(btn(f, 'Plain text box')).toBeUndefined();
    expect(f.componentInstance.mode).toBe('failed');
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    area.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    area.dispatchEvent(ctrlEnter());
    expect(f.componentInstance.runs).toBe(1);
  });
});

describe('code editor: plain mode and wrap', () => {
  it('shows only the textarea and never creates the editor; switching back restores it with the same value', async () => {
    localStorage.setItem(EDITOR_PREFS_KEY, '{"wrap":false,"plain":true}');
    const f = await render(Host, null);
    expect(await f.getDeferBlocks()).toHaveLength(0);
    expect(q(f, 'app-code-editor-host')).toBeNull();
    const area = q<HTMLTextAreaElement>(f, 'textarea')!;
    expect(area.value).toBe('print(1)\n');
    expect(f.componentInstance.mode).toBe('plain');
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    area.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    const toggle = btn(f, 'Plain text box')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    toggle.click();
    f.detectChanges();
    for (const b of await f.getDeferBlocks()) await b.render(DeferBlockState.Complete);
    f.detectChanges();
    expect(viewOf(f).state.doc.toString()).toBe('print(1)\n');
    expect(btn(f, 'Plain text box')!.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem(EDITOR_PREFS_KEY)).toBe('{"wrap":false,"plain":false}');
  });

  it('wraps lines on request, remembers it, and a second editor on the page follows', async () => {
    const f = await render(TwoHost);
    expect(qa(f, '.cm-content.cm-lineWrapping')).toHaveLength(0);
    const wrap = qa(f, 'button').filter((b) => b.textContent?.trim() === 'Wrap lines');
    expect(wrap[0].getAttribute('aria-pressed')).toBe('false');
    wrap[0].click();
    f.detectChanges();
    await f.whenStable();
    expect(wrap.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'true']);
    expect(qa(f, '.cm-content.cm-lineWrapping')).toHaveLength(2);
    expect(localStorage.getItem(EDITOR_PREFS_KEY)).toBe('{"wrap":true,"plain":false}');
    expect(TestBed.inject(EditorPrefs).wrap()).toBe(true);
  });
});

describe('code editor: privacy', () => {
  it('stores no code: typing 10,000 characters writes nothing; a toggle writes only morph.editor with two booleans', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const idb = globalThis.indexedDB ? vi.spyOn(globalThis.indexedDB, 'open') : null;
    const cacheOpen = globalThis.caches ? vi.spyOn(globalThis.caches, 'open') : null;
    const f = await render(Host);
    const view = viewOf(f);
    for (let i = 0; i < 100; i++) view.dispatch({ changes: { from: view.state.doc.length, insert: 'x'.repeat(99) + '\n' }, userEvent: 'input.type' });
    f.detectChanges();
    expect(f.componentInstance.code().length).toBeGreaterThan(10_000);
    expect(set).not.toHaveBeenCalled();
    if (idb) expect(idb).not.toHaveBeenCalled();
    if (cacheOpen) expect(cacheOpen).not.toHaveBeenCalled();

    btn(f, 'Wrap lines')!.click();
    expect(set).toHaveBeenCalledTimes(1);
    const [key, value] = set.mock.calls[0];
    expect(key).toBe(EDITOR_PREFS_KEY);
    const parsed = JSON.parse(value) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(['wrap', 'plain']);
    expect(Object.values(parsed).every((v) => typeof v === 'boolean')).toBe(true);
  });
});

@Component({
  imports: [CodeView],
  template: `<pre><app-code-view [code]="code()" language="python-traceback" /></pre>`,
})
class ViewHost {
  code = signal('Traceback (most recent call last):\n  File "<main>", line 1, in <module>\nNameError: name \'x\' is not defined');
}

describe('code view', () => {
  const settle = async (f: ComponentFixture<unknown>) => {
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 0));
      f.detectChanges();
      await f.whenStable();
    }
  };

  it('renders spans by class, as text only', async () => {
    TestBed.configureTestingModule({ imports: [ViewHost] });
    const f = TestBed.createComponent(ViewHost);
    f.detectChanges();
    await vi.waitFor(async () => {
      await settle(f);
      expect(qa(f, 'span.tok-invalid').length).toBe(1);
    });
    const pre = q<HTMLElement>(f, 'pre')!;
    expect(pre.textContent).toBe(f.componentInstance.code());
    expect(qa(f, 'span.tok-number')[0].textContent).toBe('1');
    // Only text nodes inside the spans: nothing was parsed as markup.
    for (const s of qa(f, 'app-code-view span')) expect(Array.from(s.childNodes).every((n) => n.nodeType === Node.TEXT_NODE)).toBe(true);
  });

  it('shows long text plain, and markup-like text stays text', async () => {
    TestBed.configureTestingModule({ imports: [ViewHost] });
    const f = TestBed.createComponent(ViewHost);
    f.componentInstance.code.set('<img src=x onerror=alert(1)>\n' + 'x'.repeat(MAX_VIEW_CHARS));
    f.detectChanges();
    await settle(f);
    expect(qa(f, '[class^=tok-]')).toHaveLength(0);
    expect(q(f, 'img')).toBeNull();
    expect(q<HTMLElement>(f, 'pre')!.textContent).toBe(f.componentInstance.code());
  });
});

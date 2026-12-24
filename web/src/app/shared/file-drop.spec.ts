import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileCheck } from '../core/files/file-check';
import { FileDrop } from './file-drop';

@Component({
  selector: 'app-host',
  imports: [FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (two()) {
      <app-file-drop id="a" [ownDropsOnly]="true" heading="A" button="Choose" again="Another" (chosen)="got.push(['a', $event])" />
      <app-file-drop id="b" [ownDropsOnly]="true" heading="B" button="Choose" again="Another" (chosen)="got.push(['b', $event])" />
    } @else if (compact()) {
      <app-file-drop compact button="Open file" [name]="name()" [check]="check" [disabled]="disabled()" [error]="error()" (chosen)="got.push(['small', $event])" />
    } @else {
      <app-file-drop heading="Drop it" button="Choose" again="Another" hint="Any file" [multiple]="multiple()" [name]="name()" detail="3 KB"
        [check]="check" [disabled]="disabled()" [error]="error()" (chosen)="got.push(['one', $event])" />
    }
    <p id="else">Elsewhere</p>`,
})
class Host {
  readonly two = signal(false);
  readonly compact = signal(false);
  readonly multiple = signal(false);
  readonly name = signal<string | null>(null);
  readonly check = new FileCheck();
  readonly disabled = signal(false);
  readonly error = signal<string | null>(null);
  readonly got: [string, File[]][] = [];
}

describe('FileDrop', () => {
  let f: ReturnType<typeof TestBed.createComponent<Host>>;
  let el: HTMLElement;
  let page: Host;
  const file = (name: string) => new File(['x'], name);
  const names = () => page.got.map(([zone, files]) => [zone, ...files.map((x) => x.name)]);
  const drag = (type: string, target: EventTarget, files: File[] = [file('a.png')], types = ['Files']) => {
    const ev = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { types, files, dropEffect: 'copy' } });
    target.dispatchEvent(ev);
    return ev;
  };
  const elsewhere = () => el.querySelector('#else')!;
  const over = (at = el) => at.querySelector('.zone')!.classList.contains('over');

  beforeEach(async () => {
    f = TestBed.createComponent(Host);
    el = f.nativeElement;
    page = f.componentInstance;
    document.body.append(el);
    await f.whenStable();
  });
  afterEach(() => { el.remove(); vi.useRealTimers(); });

  it('takes a drop anywhere on the page, also with a file open, and keeps the browser from opening it', async () => {
    expect(drag('dragover', elsewhere()).defaultPrevented).toBe(true);
    expect(drag('drop', elsewhere()).defaultPrevented).toBe(true);
    page.name.set('a.png');
    await f.whenStable();
    drag('drop', document.body, [file('b.png')]);
    expect(names()).toEqual([['one', 'a.png'], ['one', 'b.png']]);
  });

  it('shows the zone while empty, and one row with the name and size afterwards', async () => {
    const text = () => [...el.querySelectorAll('.zone :is(p, label)')].map((p) => p.textContent!.trim());
    expect(text()).toEqual(['Drop it', 'Choose', 'Any file']);
    const input = el.querySelector('input')!;
    input.focus();
    page.name.set('a.png');
    await f.whenStable();
    expect(text()).toEqual(['a.png', '3 KB', 'Another']);
    expect(document.activeElement).toBe(input);
  });

  it('says that it is opening a file and keeps the old name', async () => {
    page.name.set('a.png');
    page.check.running.set(true);
    await f.whenStable();
    expect(el.querySelector('.name')!.textContent).toBe('a.png');
    expect(el.querySelector('[role=status]')!.textContent).toBe('Opening…');
  });

  it('ignores a dropped file while busy or with a dialog open, but does not leave it to the browser', async () => {
    const refused = () => {
      const ev = drag('dragover', elsewhere());
      expect([ev.defaultPrevented, ev.dataTransfer.dropEffect, drag('drop', elsewhere()).defaultPrevented]).toEqual([true, 'none', true]);
    };
    page.disabled.set(true);
    await f.whenStable();
    refused();
    expect(el.querySelector('input')!.disabled).toBe(true);
    page.disabled.set(false);
    await f.whenStable();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    refused();
    dialog.remove();
    expect(page.got).toEqual([]);
  });

  it('gives the focus back to the button after a job that disabled it, unless the person went on', async () => {
    const input = el.querySelector('input')!;
    const job = async (during: () => void) => {
      input.focus();
      page.disabled.set(true);
      await f.whenStable();
      during();
      page.disabled.set(false);
      await f.whenStable();
      return document.activeElement;
    };
    expect(await job(() => input.blur())).toBe(input);
    const other = document.createElement('button');
    el.append(other);
    expect(await job(() => other.focus())).toBe(other);
  });

  it('does not cancel presses and drags on the page, so cards and sliders still move', () => {
    for (const type of ['pointerdown', 'dragstart', 'dragend']) {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      document.body.dispatchEvent(ev);
      expect([type, ev.defaultPrevented]).toEqual([type, false]);
    }
  });

  it('leaves drags without files and drops that something else took alone', () => {
    expect(drag('dragover', elsewhere(), [], ['text/plain']).defaultPrevented).toBe(false);
    expect(drag('drop', elsewhere(), [], ['text/plain']).defaultPrevented).toBe(false);
    elsewhere().addEventListener('drop', (e) => e.preventDefault());
    drag('drop', elsewhere());
    expect(page.got).toEqual([]);
  });

  it('does not open a picture of the page itself that is dragged and let go', () => {
    elsewhere().dispatchEvent(new Event('dragstart', { bubbles: true }));
    drag('dragover', elsewhere());
    drag('drop', elsewhere());
    expect(page.got).toEqual([]);
    drag('drop', elsewhere());
    expect(names()).toEqual([['one', 'a.png']]);
  });

  it('ends the highlight on a drop, and when the file leaves the page', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    drag('dragover', elsewhere());
    f.detectChanges();
    expect(over()).toBe(true);
    vi.advanceTimersByTime(1000);
    f.detectChanges();
    expect(over()).toBe(false);
    drag('dragover', elsewhere());
    drag('drop', elsewhere());
    f.detectChanges();
    expect(over()).toBe(false);
  });

  it('says that only one file fits when several are dropped', async () => {
    drag('drop', elsewhere(), [file('a'), file('b')]);
    await f.whenStable();
    expect(el.textContent).toContain('Only one file can be open here.');
    page.multiple.set(true);
    await f.whenStable();
    drag('drop', elsewhere(), [file('a'), file('b')]);
    await f.whenStable();
    expect(el.textContent).not.toContain('Only one file');
    expect(names().at(-1)).toEqual(['one', 'a', 'b']);
  });

  it('with two zones, each takes only its own drops, and a drop between them opens nothing', async () => {
    page.two.set(true);
    await f.whenStable();
    const zone = (id: string) => el.querySelector<HTMLElement>(`#${id}`)!;
    drag('dragover', zone('b').querySelector('.zone')!);
    f.detectChanges();
    expect([over(zone('a')), over(zone('b'))]).toEqual([false, true]);
    drag('drop', zone('b').querySelector('.zone')!);
    const miss = drag('dragover', elsewhere());
    expect([miss.defaultPrevented, miss.dataTransfer.dropEffect, drag('drop', elsewhere()).defaultPrevented]).toEqual([true, 'none', true]);
    expect(names()).toEqual([['b', 'a.png']]);
  });

  it('takes that message away when it is no longer true', async () => {
    const said = async () => { await f.whenStable(); return el.textContent!.includes('Only one file can be open here.'); };
    const two = () => drag('drop', elsewhere(), [file('a'), file('b')]);
    two();
    page.name.set('a'); // the load it is about ends
    expect(await said()).toBe(true);
    void page.check.check(async () => null); // a paste
    expect(await said()).toBe(false);
    two();
    expect(await said()).toBe(true);
    page.check.cancel(); // Remove
    expect(await said()).toBe(false);
    two();
    page.multiple.set(true); // Images to PDF
    expect(await said()).toBe(false);
  });

  describe('compact', () => {
    const said = async () => { await f.whenStable(); return el.querySelector('[role=status]')!.textContent; };
    beforeEach(async () => { page.compact.set(true); await f.whenStable(); });

    it('is one button that the keyboard reaches, and takes a drop anywhere', async () => {
      expect(el.querySelector('.zone')).toBeNull();
      const input = el.querySelector('input')!;
      input.focus();
      expect(document.activeElement).toBe(input);
      expect(input.closest('label')!.textContent!.trim()).toBe('Open file');
      drag('drop', elsewhere());
      expect(names()).toEqual([['small', 'a.png']]);
      page.name.set('a.png');
      await f.whenStable();
      expect(input.closest('label')!.textContent!.trim()).toBe('Open file');
    });

    it('takes the same file twice', () => {
      const input = el.querySelector('input')!;
      const set = vi.spyOn(input, 'value', 'set');
      Object.defineProperty(input, 'files', { value: [file('a.txt')], configurable: true });
      input.dispatchEvent(new Event('change'));
      expect(names()).toEqual([['small', 'a.txt']]);
      expect(set).toHaveBeenCalledWith('');
    });

    it('says what opened and why a file did not', async () => {
      await page.check.check(async () => null);
      page.name.set('a.txt');
      expect(await said()).toBe('“a.txt” opened.');
      page.error.set('No.');
      await f.whenStable();
      expect(el.querySelector('[role=alert]')!.textContent).toBe('No.');
    });

    it('does not announce the open file again when it comes back with its tab', async () => {
      page.name.set('a.txt');
      page.compact.set(false);
      await f.whenStable();
      page.compact.set(true);
      expect(await said()).toBe('');
    });

    it('works when it starts disabled, and refuses files behind a full-screen pane', async () => {
      page.compact.set(false);
      page.disabled.set(true);
      await f.whenStable();
      page.compact.set(true);
      await f.whenStable();
      expect(drag('drop', elsewhere()).defaultPrevented).toBe(true);
      page.disabled.set(false);
      await f.whenStable();
      el.querySelector('app-file-drop')!.setAttribute('inert', '');
      expect(drag('dragover', elsewhere()).dataTransfer.dropEffect).toBe('none');
      expect(page.got).toEqual([]);
    });
  });

  describe('for a screen reader', () => {
    const said = async () => { await f.whenStable(); return el.querySelector('[role=status]')!.textContent; };
    const described = (at: Element) => document.getElementById(at.querySelector('input')!.getAttribute('aria-describedby')!)!.textContent;
    const load = async (name: string | null, error: string | null = null) => {
      page.error.set(null);
      await page.check.check(async () => { await f.whenStable(); });
      if (name) page.name.set(name);
      page.error.set(error);
    };

    it('describes the button with the open file, or with what the zone is for', async () => {
      expect(described(el)).toContain('Drop it');
      page.name.set('a.png');
      await f.whenStable();
      expect(described(el)).toContain('a.png');
      page.two.set(true);
      await f.whenStable();
      expect(['a', 'b'].map((id) => described(el.querySelector(`#${id}`)!)!.trim())).toEqual(['A', 'B']);
    });

    it('says which file opened, also a second one with the same name', async () => {
      expect(await said()).toBe('');
      await load('a.png');
      expect(await said()).toBe('“a.png” opened.');
      page.check.running.set(true);
      expect(await said()).toBe('Opening…');
      page.check.running.set(false);
      expect(await said()).toBe('“a.png” opened.');
      page.name.set(null);
      expect(await said()).toBe('');
    });

    it('does not say that after a refused or a cancelled file', async () => {
      await load('a.png');
      await said();
      await load(null, '“b.png” was not opened.');
      expect(await said()).toBe('');
      page.error.set(null);
      void page.check.check(() => new Promise(() => undefined));
      expect(await said()).toBe('Opening…');
      page.check.cancel();
      expect(await said()).toBe('');
    });

    it('says how many files a list has', async () => {
      page.multiple.set(true);
      page.name.set('3 images');
      expect(await said()).toBe('3 images');
    });

    it('has the line about left-out files in the page before it is needed, and brings it into view', async () => {
      const proto = Element.prototype as { scrollIntoView?: unknown };
      const old = proto.scrollIntoView;
      const seen: Element[] = [];
      proto.scrollIntoView = function (this: Element) { seen.push(this); };
      try {
        const line = el.querySelector('.extra')!;
        expect([line.getAttribute('role'), line.textContent]).toEqual(['status', '']);
        drag('drop', elsewhere(), [file('a'), file('b')]);
        await f.whenStable();
        expect(el.querySelector('.extra')).toBe(line);
        expect(line.textContent).toContain('Only one file');
        expect(seen).toEqual([line]);
      } finally { proto.scrollIntoView = old; }
    });
  });
});

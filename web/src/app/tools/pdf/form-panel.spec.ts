import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormPanel } from './form-panel';
import { FormFieldInfo } from './pdf-form-model';
import { PdfToolService } from './pdf-tool.service';

const field = (id: number, over: Partial<FormFieldInfo> = {}): FormFieldInfo => ({
  id, name: `f${id}`, kind: 'text', page: 1, readOnly: false, value: '', options: [], multiline: false, password: false, maxLength: 0, multiSelect: false, editable: false, ...over,
});

describe('FormPanel', () => {
  let el: HTMLElement;
  let stable: () => Promise<unknown>;
  const edited = vi.fn();
  const type = async (id: number, text: string) => {
    const box = el.querySelector<HTMLInputElement>(`#ff-${id}`)!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await stable();
  };

  async function render(fields: FormFieldInfo[]) {
    edited.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: PdfToolService, useValue: { readForm: () => Promise.resolve({ fields, xfa: false }) } }] });
    const f = TestBed.createComponent(FormPanel);
    f.componentRef.setInput('file', new Blob(['x']));
    f.componentInstance.edited.subscribe(edited);
    el = f.nativeElement;
    document.body.append(el);
    stable = () => f.whenStable();
    await stable();
    await stable();
  }
  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => el.remove());

  it('announces every change, so an earlier result can be taken away', async () => {
    await render([field(0)]);
    expect(edited).not.toHaveBeenCalled();
    await type(0, 'a');
    expect(edited).toHaveBeenCalledTimes(1);
    el.querySelector<HTMLInputElement>('.flatten input')!.click();
    await stable();
    expect(edited).toHaveBeenCalledTimes(2);
  });

  it('says next to the button how many fields to fix, and goes to the first one', async () => {
    await render([field(0), field(1), field(2)]);
    expect(el.querySelector('.fix')).toBeNull();
    await type(1, 'Оле');
    expect(el.querySelector('.fix')?.textContent).toContain('Fix 1 field to save');
    expect(el.querySelector('#ff-1-hint')?.textContent).toContain('О, л, е.');
    await type(2, 'Я');
    const fix = el.querySelector<HTMLButtonElement>('.fix')!;
    expect(fix.textContent).toContain('Fix 2 fields to save');
    fix.click();
    expect(document.activeElement?.id).toBe('ff-1');
    await type(1, 'Ole');
    await type(2, 'Ya');
    expect(el.querySelector('.fix')).toBeNull();
  });

  it('states the letter limit up front, only for forms with text fields', async () => {
    await render([field(0)]);
    expect(el.textContent).toContain('Text fields take Western European letters only');
    el.remove();
    TestBed.resetTestingModule();
    await render([field(0, { kind: 'checkbox', value: false })]);
    expect(el.textContent).not.toContain('Text fields take Western European letters only');
  });
});

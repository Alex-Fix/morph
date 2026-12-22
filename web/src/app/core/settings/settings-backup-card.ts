import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { I18n } from '../i18n/i18n.service';
import { applyBackup, makeBackup, MAX_BACKUP_BYTES, parseBackup } from './settings-backup';

/** Export and import of the few things Morph remembers in this browser. The file is made and read here; nothing is sent anywhere. */
@Component({
  selector: 'app-settings-backup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <button type="button" class="btn" (click)="save()">{{ i18n.t('Save settings file') }}</button>
      <label class="btn">{{ i18n.t('Load settings file') }}<input type="file" accept=".json,application/json" (change)="load($event)" hidden /></label>
    </div>
    @if (message(); as m) { <p [class.err]="failed()" [attr.role]="failed() ? 'alert' : 'status'">{{ i18n.t(m.text, m.params) }}</p> }`,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn { display: inline-flex; align-items: center; min-height: 36px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--control-border); background: var(--surface); font: 14px var(--font); color: var(--text); cursor: pointer; }
    p { margin: 0; font-size: 13px; color: var(--text-2); }
    .err { color: var(--bad); }`,
})
export class SettingsBackupCard {
  private readonly doc = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);
  protected readonly message = signal<{ text: string; params?: Record<string, number> } | null>(null);
  protected readonly failed = signal(false);

  protected save() {
    const text = JSON.stringify(makeBackup(this.doc.defaultView!.localStorage), null, 2);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = this.doc.createElement('a');
    a.href = url;
    a.download = 'morph-settings.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.say('Settings file saved. It holds your favorites, recent tools, theme, language, guide progress and other choices about how Morph looks and works.', false);
  }

  protected async load(ev: Event) {
    const el = ev.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) return this.say('This file is too large to be a Morph settings file.', true);
    const r = parseBackup(await file.text().catch(() => ''));
    if (!r.ok) return this.say(r.error, true);
    let n: number;
    try {
      n = applyBackup(this.doc.defaultView!.localStorage, r.settings);
    } catch {
      return this.say('The settings could not be saved: this browser blocks storage for the site.', true);
    }
    this.say(n === 1 ? 'Loaded {n} setting. Reloading…' : 'Loaded {n} settings. Reloading…', false, { n });
    setTimeout(() => this.doc.defaultView!.location.reload(), 600);
  }

  private say(text: string, failed: boolean, params?: Record<string, number>) {
    this.failed.set(failed);
    this.message.set({ text, params });
  }
}

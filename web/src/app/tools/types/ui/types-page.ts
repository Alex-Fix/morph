import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../../core/platform/clipboard';
import { StatsService } from '../../../core/stats/stats.service';
import { jsonToTypes, Lang, TypesError } from '../domain/types';

@Component({
  selector: 'app-types-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './types-page.html',
  styleUrl: '../../../shared/tool-page.scss',
})
export class TypesPage {
  private readonly stats = inject(StatsService);

  protected readonly lang = signal<Lang>('ts');
  protected readonly root = signal('Root');
  protected readonly input = signal('{\n  "id": 1,\n  "name": "Ada",\n  "tags": ["a", "b"],\n  "address": { "city": "London", "zip": null }\n}');
  protected readonly copied = signal(false);

  protected readonly result = computed(() => {
    try {
      return { text: jsonToTypes(this.input(), this.lang(), this.root()), error: null as string | null };
    } catch (e) {
      return { text: '', error: e instanceof TypesError ? e.message : 'Something went wrong.' };
    }
  });

  protected async copy() {
    await copyText(this.result().text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'types', converter: `json-to-${this.lang()}`, inputExt: 'json', sizeBytes: this.input().length });
  }
}

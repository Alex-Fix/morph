import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../../core/platform/clipboard';
import { StatsService } from '../../../core/stats/stats.service';
import { ConvertError, jsonToYaml, YamlDirection, yamlToJson } from '../domain/yaml-json';

const SAMPLE_YAML = 'name: Morph\nprivate: true\ntools:\n  - json\n  - yaml\n  - hash\n';
const SAMPLE_JSON = '{\n  "name": "Morph",\n  "private": true,\n  "tools": ["json", "yaml", "hash"]\n}';

@Component({
  selector: 'app-yaml-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './yaml-page.html',
  styleUrl: '../../../shared/tool-page.scss',
})
export class YamlPage {
  private readonly stats = inject(StatsService);

  protected readonly direction = signal<YamlDirection>('yaml-to-json');
  protected readonly input = signal(SAMPLE_YAML);
  protected readonly copied = signal(false);

  protected readonly result = computed(() => {
    const text = this.input();
    if (!text.trim()) return { text: '', documents: 0, error: null as string | null };
    try {
      const r = this.direction() === 'yaml-to-json' ? yamlToJson(text) : jsonToYaml(text);
      return { ...r, error: null as string | null };
    } catch (e) {
      return { text: '', documents: 0, error: e instanceof ConvertError ? e.message : 'Could not convert that.' };
    }
  });

  protected setDirection(d: YamlDirection) {
    if (d === this.direction()) return;
    // Carry the current result over as the new input so flipping the switch round-trips.
    const r = this.result();
    this.direction.set(d);
    this.input.set(r.text || (this.input().trim() ? this.input() : d === 'yaml-to-json' ? SAMPLE_YAML : SAMPLE_JSON));
  }

  protected async copy() {
    await copyText(this.result().text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'yaml', converter: this.direction(), inputExt: this.direction() === 'yaml-to-json' ? 'yaml' : 'json', sizeBytes: this.input().length });
  }
}

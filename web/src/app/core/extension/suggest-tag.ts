import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DetectKind } from '../detect/detect';
import { I18n } from '../i18n/i18n.service';

/** The small "Looks like ..." label on the suggested tool of the picker. One literal per text, so the translations are checked. */
@Component({
  selector: 'app-suggest-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ text() }}`,
})
export class SuggestTag {
  private readonly i18n = inject(I18n);
  readonly kind = input.required<DetectKind>();
  /** One literal per text, so the dictionary test sees every key. */
  protected readonly text = computed(() => {
    switch (this.kind()) {
      case 'json': return this.i18n.t('Looks like JSON');
      case 'jwt': return this.i18n.t('Looks like a JWT');
      case 'base64': return this.i18n.t('Looks like Base64');
      case 'urlencoded': return this.i18n.t('Looks like URL-encoded text');
      case 'timestamp': return this.i18n.t('Looks like a Unix timestamp');
      case 'color': return this.i18n.t('Looks like a color code');
      case 'uuid': return this.i18n.t('Looks like a UUID');
      case 'cron': return this.i18n.t('Looks like a cron expression');
      case 'regex': return this.i18n.t('Looks like a regular expression');
      case 'csv': return this.i18n.t('Looks like CSV');
      case 'xml': return this.i18n.t('Looks like XML');
      case 'units': return this.i18n.t('Looks like a number with a unit');
    }
  });
}

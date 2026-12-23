import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import list from '../../../licences/components.json';
import { I18n } from '../../core/i18n/i18n.service';

export interface LicensedPart {
  id: string;
  name: string;
  /** Empty when the part has no version number (models, language data). */
  version: string;
  licence: string;
  /** Address of the licence text, always on this site. */
  text: string;
  source: string;
}

/** Everything Morph serves that is not its own code. The same file feeds the notices and the build check (scripts/licences.mjs). */
export const LICENSED_PARTS: readonly LicensedPart[] = list.components;

@Component({
  selector: 'app-licences-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './licences-page.html',
  styleUrl: './licences-page.scss',
})
export class LicencesPage {
  protected readonly i18n = inject(I18n);
  protected readonly ffmpeg = LICENSED_PARTS.find((p) => p.id === 'ffmpeg')!;
  protected readonly parts = LICENSED_PARTS.filter((p) => p !== this.ffmpeg);
}

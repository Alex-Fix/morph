import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n.service';
import { SettingsBackupCard } from '../../core/settings/settings-backup-card';
import { StatsToggle } from '../../core/stats/stats-toggle';

/** What each statistics field is. Mirrors the allowlist in core/stats/stats-event.ts and the server. */
export const STATS_FIELDS: readonly { name: string; what: string }[] = [
  { name: 'Tool and conversion', what: 'Which tool you used and the formats, for example "mov to mp4".' },
  { name: 'File size', what: 'The size of the file in bytes. Never its name or content.' },
  { name: 'Result', what: 'Whether it worked, and if not the kind of error, from a fixed list.' },
  { name: 'Time zone and language', what: 'For example Europe/Warsaw and pl-PL. We use it to see roughly which countries use Morph.' },
  { name: 'App version and time', what: 'Which version of Morph you ran and when.' },
  { name: 'Anonymous install ID', what: 'A random ID stored in this browser so repeat use can be counted. It is not linked to you and is deleted when you switch statistics off.' },
  { name: 'Theme choice', what: 'If you pick a theme other than Auto, that choice is kept in this browser only (key morph.theme). It is never sent to us.' },
  { name: 'Shortcut choice', what: 'If you change a keyboard shortcut, the new key is kept in this browser only (key morph.shortcuts). It is never sent to us.' },
  { name: 'Code editor choice', what: 'If you turn on line wrapping or the plain text box in a code editor, that choice is kept in this browser only (key morph.editor). Your code is never saved, and the choice is never sent to us.' },
  { name: 'Extension offer', what: 'If you hide the “Get the Morph extension” tip on the home page, that choice is kept in this browser only (key morph.extension-tip). It is never sent to us.' },
  { name: 'Language choice', what: 'If you pick an interface language, that choice is kept in this browser only (key morph.lang). It is never sent to us. This is separate from your browser language, which is part of the statistics above.' },
  { name: 'Language offer', what: 'If your browser is set to another language Morph has, a bar offers that language. Your browser’s languages are compared on this device. If you close the bar, that is kept in this browser only (key morph.lang-offer) and is never sent to us.' },
];

@Component({
  selector: 'app-privacy-page',
  imports: [RouterLink, StatsToggle, SettingsBackupCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './privacy-page.html',
  styleUrl: './privacy-page.scss',
})
export class PrivacyPage {
  protected readonly i18n = inject(I18n);
  protected readonly fields = STATS_FIELDS;
}

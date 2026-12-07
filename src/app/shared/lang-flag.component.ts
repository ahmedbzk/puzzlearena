import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { LANGUAGES, Lang } from '../core/i18n/i18n.service';
import { iconOverrides } from '../core/live/live.service';
import { GameIconComponent } from './game-icon.component';

/**
 * The drawn shield flag of a language (src/assets/icons/flag-<lang>.webp).
 * Emoji flags are not available on Windows (they show up as "TR", "GB"...), so these are pictures.
 */
@Component({
  selector: 'app-lang-flag',
  standalone: true,
  imports: [GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-icon [name]="flag" [size]="null" />`,
  styles: [
    `
      :host { display: inline-grid; place-items: center; width: 42px; aspect-ratio: 1; flex-shrink: 0; }
      app-icon { width: 100%; height: 100%; vertical-align: 0; }
      app-icon ::ng-deep img { width: 100% !important; height: 100% !important; }
    `,
  ],
})
export class LangFlagComponent {
  @Input({ required: true }) lang!: Lang;

  /** Built-in flag, or one uploaded in the panel as "flag-<code>"; else the world flag. */
  get flag(): string {
    const name = `flag-${this.lang}`;
    return LANGUAGES.some((l) => l.id === this.lang) || iconOverrides()[name] ? name : 'flag-world';
  }
}

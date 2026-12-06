import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { Lang } from '../core/i18n/i18n.service';

/**
 * Small drawn flag for a language. Emoji flags are not available on Windows
 * (they show up as the letters "TR", "GB"...), so they are inline SVG instead.
 */
@Component({
  selector: 'app-lang-flag',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (lang) {
      @case ('tr') {
        <svg viewBox="0 0 30 20" aria-hidden="true">
          <rect width="30" height="20" fill="#E30A17" />
          <circle cx="11" cy="10" r="5" fill="#fff" />
          <circle cx="12.25" cy="10" r="4" fill="#E30A17" />
          <polygon fill="#fff" points="14.7,10 17.9,8.95 15.9,11.7 15.9,8.3 17.9,11.05" />
        </svg>
      }
      @case ('en') {
        <svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="60" height="40" fill="#012169" />
          <path d="M0,0 L60,40 M60,0 L0,40" stroke="#fff" stroke-width="8" />
          <path d="M0,0 L60,40 M60,0 L0,40" stroke="#C8102E" stroke-width="3" />
          <path d="M30,0 V40 M0,20 H60" stroke="#fff" stroke-width="12" />
          <path d="M30,0 V40 M0,20 H60" stroke="#C8102E" stroke-width="7" />
        </svg>
      }
      @case ('de') {
        <svg viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true">
          <rect width="3" height="2" fill="#FFCE00" />
          <rect width="3" height="1.333" fill="#DD0000" />
          <rect width="3" height="0.667" fill="#000" />
        </svg>
      }
      @case ('es') {
        <svg viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true">
          <rect width="3" height="2" fill="#AA151B" />
          <rect y="0.5" width="3" height="1" fill="#F1BF00" />
        </svg>
      }
      @case ('it') {
        <svg viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true">
          <rect width="3" height="2" fill="#CE2B37" />
          <rect width="2" height="2" fill="#fff" />
          <rect width="1" height="2" fill="#009246" />
        </svg>
      }
      @case ('ru') {
        <svg viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true">
          <rect width="3" height="2" fill="#D52B1E" />
          <rect width="3" height="1.333" fill="#0039A6" />
          <rect width="3" height="0.667" fill="#fff" />
        </svg>
      }
    }
  `,
  styles: [
    `
      :host {
        display: inline-block;
        width: 42px;
        aspect-ratio: 3 / 2;
        border-radius: 6px;
        overflow: hidden;
        flex-shrink: 0;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.18), 0 3px 8px rgba(0, 0, 0, 0.35);
      }
      svg { display: block; width: 100%; height: 100%; }
    `,
  ],
})
export class LangFlagComponent {
  @Input({ required: true }) lang!: Lang;
}

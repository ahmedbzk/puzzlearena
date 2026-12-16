import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { AutoSizesDirective } from './auto-sizes.directive';
import { iconOverrides } from '../core/live/live.service';

/** Names of the drawn icons in src/assets/icons (no text in them, so they suit every language). */
export type GameIconName =
  | 'basket' | 'bulb' | 'calendar' | 'chest' | 'coin' | 'crown' | 'energy' | 'friends' | 'gear' | 'gem'
  | 'gift' | 'hourglass' | 'jigsaw' | 'memory' | 'scroll' | 'shieldlevel'
  | 'sudoku' | 'trophy'
  | 'close' | 'disp-full' | 'disp-monitor' | 'disp-window'
  | 'flag-world' | 'flag-tr' | 'flag-en' | 'flag-de' | 'flag-es' | 'flag-it' | 'flag-ru'
  | 'snd-master' | 'snd-game' | 'snd-ui' | 'snd-music' | 'snd-mute'
  | 'key' | 'bot' | 'swords' | 'clan' | 'learn' | 'profile'
  | 'tornado' | 'freeze' | 'picture' | 'ghost' | 'dice' | 'report' | 'block' | 'bell'
  | 'scale' | 'lock' | 'ruler' | 'toolbox' | 'puzzlemove'
  | 'tier-bronze' | 'tier-silver' | 'tier-gold' | 'tier-platinum' | 'tier-diamond'
  | 'login' | 'register' | 'forgot' | 'account' | 'announce' | 'chat' | 'copy' | 'invite'
  | 'arrow-left' | 'arrow-right' | 'plus' | 'minus'
  | 'support' | 'campaign' | 'seasonpass' | 'premium' | 'quickplay' | 'rooms' | 'todayrank' | 'matches' | 'wins' | 'winrate' | 'items' | 'rec-jigsaw' | 'rec-sudoku' | 'rec-memory'
  | 'mode-duel' | 'mode-royale' | 'mode-rush' | 'exit';

/** Every drawn icon, for the admin panel's icon list (keep in step with GameIconName). */
/** Icons whose file is 256 px (with -64 and -128 copies); the rest are 128 px. */
const BIG_ICONS = new Set([
  'hourglass', 'learn', 'profile', 'bot', 'key', 'swords', 'clan', 'tornado', 'freeze', 'picture', 'ghost', 'dice', 'report', 'block', 'bell',
  'scale', 'lock', 'ruler', 'toolbox', 'puzzlemove', 'tier-bronze', 'tier-silver', 'tier-gold', 'tier-platinum', 'tier-diamond',
  'login', 'register', 'forgot', 'account', 'announce', 'chat', 'copy', 'invite',
  'arrow-left', 'arrow-right', 'plus', 'minus',
  'support', 'campaign', 'seasonpass', 'premium', 'quickplay', 'rooms', 'todayrank', 'matches', 'wins', 'winrate', 'items', 'rec-jigsaw', 'rec-sudoku', 'rec-memory',
  'mode-duel', 'mode-royale', 'mode-rush', 'exit',
]);

export const ICON_NAMES: GameIconName[] = [
  'coin', 'gem', 'energy', 'chest', 'gift', 'basket', 'trophy', 'crown', 'shieldlevel', 'calendar', 'hourglass', 'scroll',
  'friends', 'gear', 'bulb', 'learn', 'profile', 'key', 'bot', 'swords', 'clan', 'jigsaw', 'sudoku', 'memory', 'close',
  'disp-full', 'disp-monitor', 'disp-window', 'snd-master', 'snd-game', 'snd-ui', 'snd-music', 'snd-mute',
  'flag-world', 'flag-tr', 'flag-en', 'flag-de', 'flag-es', 'flag-it', 'flag-ru',
  'tornado', 'freeze', 'picture', 'ghost', 'dice', 'report', 'block', 'bell',
  'scale', 'lock', 'ruler', 'toolbox', 'puzzlemove', 'tier-bronze', 'tier-silver', 'tier-gold', 'tier-platinum', 'tier-diamond',
  'login', 'register', 'forgot', 'account', 'announce', 'chat', 'copy', 'invite',
  'arrow-left', 'arrow-right', 'plus', 'minus',
  'support', 'campaign', 'seasonpass', 'premium', 'quickplay', 'rooms', 'todayrank', 'matches', 'wins', 'winrate', 'items', 'rec-jigsaw', 'rec-sudoku', 'rec-memory',
  'mode-duel', 'mode-royale', 'mode-rush', 'exit',
];

/**
 * A drawn game icon. Without `size` it is 1.25em, so it follows the font-size of the
 * place it sits in (the slots that used to hold an emoji keep working as they are).
 */
@Component({
  selector: 'app-icon',
  standalone: true,
  imports: [AutoSizesDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img [src]="src" [attr.srcset]="srcset" sizes="96px" autoSizes loading="lazy" decoding="async" [style.width]="dim" [style.height]="dim" alt="" draggable="false" />`,
  styles: [
    `
      /* centred on the capital letters of the text next to it (middle sits too low) */
      :host { display: inline-grid; place-items: center; line-height: 0; vertical-align: -0.24em; }
      img { display: block; object-fit: contain; filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.35)); user-select: none; }
    `,
  ],
})
export class GameIconComponent {
  @Input({ required: true }) name!: GameIconName | string;
  /** Pixels; leave out to size with the surrounding text. */
  @Input() size: number | null = null;

  /** A picture uploaded in the admin panel for this icon, if any. */
  private get override(): string | undefined {
    return iconOverrides()[this.name];
  }

  /** A plain name is one of src/assets/icons; a path ("art/emotes/laugh") points into src/assets. */
  get src(): string {
    const o = this.override;
    if (o) return o;
    return this.name.includes('/') ? `assets/${this.name}.webp` : `assets/icons/${this.name}.webp`;
  }

  get srcset(): string | null {
    if (this.override) return null;
    const base = this.src.replace(/\.webp$/, '');
    // art/... pictures are 192-256 px with a 128 px copy; the icons are 128 px.
    if (this.name.includes('/')) {
      // emotes are 192 px, avatars and frames 256 px (plus a 512 px copy)
      const w = this.name.startsWith('art/emotes/') ? 192 : 256;
      return `${base}-64.webp 64w, ${base}-128.webp 128w, ${this.src} ${w}w` + (/avatars|frames/.test(this.name) ? `, ${base}-512.webp 512w` : '');
    }
    // a few icons are drawn at 256 px and have a 128 px copy
    return BIG_ICONS.has(this.name) ? `${base}-64.webp 64w, ${base}-128.webp 128w, ${this.src} 256w` : `${base}-64.webp 64w, ${this.src} 128w`;
  }

  get dim(): string {
    return this.size ? `${this.size}px` : '1.25em';
  }
}

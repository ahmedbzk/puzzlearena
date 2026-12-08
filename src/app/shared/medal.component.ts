import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { GameIconComponent } from './game-icon.component';
import { MEDAL_ART } from '../core/tiers';

/**
 * A podium place: drawn gold / silver / bronze medal for 1-3 (the league art), and for
 * other places a 🏅 (`other="emoji"`), the bare number (`number`) or "4." (`dot`).
 */
@Component({
  selector: 'app-medal',
  standalone: true,
  imports: [GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (art) {<app-icon [name]="art" />} @else {{{ fallback }}}`,
  styles: [':host { display: inline; }'],
})
export class MedalComponent {
  @Input({ required: true }) place!: number;
  @Input() other: 'emoji' | 'number' | 'dot' = 'emoji';

  get art(): string | null {
    return MEDAL_ART[this.place - 1] ?? null;
  }

  get fallback(): string {
    return this.other === 'number' ? `${this.place}` : this.other === 'dot' ? `${this.place}.` : '🏅';
  }
}

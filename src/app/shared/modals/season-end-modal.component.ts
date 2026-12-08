import { Component, EventEmitter, Input, Output } from '@angular/core';
import { SeasonView } from '../../core/services/season.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { tierStyle } from '../../core/tiers';
import { MODAL_STYLES } from './modal.styles';
import { GameIconComponent } from '../game-icon.component';

/** Once per season: how the last season ended (league per game, gold paid out). */
@Component({
  selector: 'app-season-end-modal',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe],
  template: `
    @if (season.lastSeason; as ls) {
      <div class="backdrop" (click)="closed.emit()">
        <div class="panel-box" style="--w: 480px" (click)="$event.stopPropagation()">
          <div class="confetti" aria-hidden="true">
            @for (c of confetti; track $index) {
              <i [style.left.%]="c.x" [style.animation-delay.s]="c.d" [style.background]="c.c"></i>
            }
          </div>
          <h2 class="title">{{ 'seasonEnd.title' | t: { name: ls.name } }}</h2>
          <p class="subtitle">{{ 'seasonEnd.text' | t }}</p>
          <div class="rows">
            @for (r of ls.results; track r.gameType) {
              <div class="row" [style.--c]="style(r.tier).color">
                <span class="g"><app-icon [name]="r.gameType" /></span>
                <span class="tier"><app-icon [name]="style(r.tier).art" /> {{ style(r.tier).name }}</span>
                <span class="rt">{{ r.finalRating }}<small>{{ 'seasonEnd.peak' | t: { n: r.peakRating } }}</small></span>
                @if (r.rewardCoins) {
                  <span class="rw"><app-icon name="coin" /> {{ r.rewardCoins }}</span>
                }
              </div>
            }
          </div>
          <p class="next">{{ 'seasonEnd.next' | t: { name: season.name } }}</p>
          <button class="chunky gold go" (click)="closed.emit()">{{ 'seasonEnd.go' | t }}</button>
        </div>
      </div>
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      .panel-box { overflow: hidden; }
      .confetti { position: absolute; inset: 0; pointer-events: none; }
      .confetti i { position: absolute; top: -12px; width: 8px; height: 14px; border-radius: 2px; opacity: 0.5; animation: fall 2.6s linear infinite; }
      @keyframes fall { to { transform: translateY(560px) rotate(540deg); opacity: 0.2; } }
      .rows { display: flex; flex-direction: column; gap: 8px; position: relative; }
      .row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: rgba(255, 255, 255, 0.06); box-shadow: inset 4px 0 0 var(--c, #fff); }
      .g { font-size: 26px; }
      .tier { flex: 1; font-weight: 900; color: var(--c, #fff); }
      .rt { display: flex; flex-direction: column; align-items: flex-end; font-weight: 900; }
      .rt small { font-size: 11px; color: var(--text-dim); font-weight: 700; }
      .rw { font-weight: 900; color: #fde68a; white-space: nowrap; }
      .next { margin: 14px 0 0; text-align: center; color: var(--text-dim); font-size: 14px; position: relative; }
      .go { display: block; width: 100%; margin-top: 12px; padding: 14px; font-size: 17px; position: relative; }
    `,
  ],
})
export class SeasonEndModalComponent {
  @Input({ required: true }) season!: SeasonView;
  @Output() closed = new EventEmitter<void>();

  readonly style = tierStyle;
  readonly confetti = Array.from({ length: 36 }, (_, i) => ({
    x: (i * 37) % 100,
    d: ((i * 13) % 26) / 10,
    c: ['#facc15', '#38bdf8', '#f472b6', '#4ade80', '#a78bfa'][i % 5],
  }));
}

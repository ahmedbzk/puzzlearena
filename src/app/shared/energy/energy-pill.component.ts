import { Component, Input, inject } from '@angular/core';
import { EnergyService, clock } from '../../core/services/energy.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { FxTargetDirective } from '../currency-fx.component';
import { GameIconComponent } from '../game-icon.component';
import { CurrencyFxService } from '../../core/services/currency-fx.service';

/** HUD counter: ⚡ 3/5 and the time to the next point. Click opens the energy window. */
@Component({
  selector: 'app-energy-pill',
  standalone: true,
  imports: [TranslatePipe, FxTargetDirective, GameIconComponent],
  template: `
    @if (energy.view(); as v) {
      <button class="pill" fxTarget="energy" [class.big]="big" [class.empty]="v.current === 0" (click)="energy.open()" [title]="'energy.pillTitle' | t">
        <span class="bolt"><app-icon name="energy" /></span>
        <span class="txt">
          <b>{{ fx.value('energy') }}<small>/{{ v.max }}</small></b>
          @if (energy.nextIn(); as ms) {
            <em>+1 · {{ clock(ms) }}</em>
          } @else {
            <em>{{ 'energy.full' | t }}</em>
          }
        </span>
        <span class="plus">+</span>
      </button>
    }
  `,
  styles: [
    `
      .pill {
        display: flex;
        align-items: center;
        gap: 6px;
        height: 36px;
        padding: 0 4px 0 10px;
        border: none;
        border-radius: 99px;
        color: #fef08a;
        background: rgba(250, 204, 21, 0.14);
        cursor: pointer;
        font-weight: 900;
        transition: transform 0.12s;
        &:hover { transform: translateY(-1px); }
        &.big { height: 46px; padding: 0 6px 0 12px; border-radius: 14px; background: rgba(8, 11, 28, 0.75); font-size: 18px; }
        &.empty { color: #fca5a5; background: rgba(239, 68, 68, 0.18); animation: nudge 1.6s ease-in-out infinite; }
      }
      .bolt { font-size: 18px; filter: drop-shadow(0 0 6px rgba(250, 204, 21, 0.7)); }
      .txt { display: flex; flex-direction: column; line-height: 1.05; text-align: left; }
      b { font-size: 15px; small { font-size: 11px; opacity: 0.7; } }
      .big b { font-size: 18px; }
      em { font-style: normal; font-size: 10px; font-weight: 800; color: rgba(255, 255, 255, 0.65); }
      .plus { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; color: #fff; background: linear-gradient(135deg, #facc15, #f97316); font-size: 16px; }
      @keyframes nudge { 50% { transform: scale(1.06); } }
    `,
  ],
})
export class EnergyPillComponent {
  readonly fx = inject(CurrencyFxService);
  readonly energy = inject(EnergyService);
  readonly clock = clock;
  /** Lobby HUD size. */
  @Input() big = false;
}

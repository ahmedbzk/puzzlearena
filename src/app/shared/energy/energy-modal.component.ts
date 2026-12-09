import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { EnergyService, clock } from '../../core/services/energy.service';
import { ShortfallService } from '../../core/services/shortfall.service';
import { MODAL_STYLES } from '../modals/modal.styles';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { IconsPipe } from '../icons.pipe';
import { GameIconComponent } from '../game-icon.component';

/** Energy window: how it works, buy more, or (before a match) play as practice. */
@Component({
  selector: 'app-energy-modal',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, IconsPipe],
  template: `
    @if (energy.modal(); as mode) {
      @if (energy.view(); as v) {
        <div class="backdrop" (click)="energy.close()">
          <div class="panel-box" style="--w: 470px" (click)="$event.stopPropagation()">
            <button class="close" (click)="energy.close()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
            <div class="hero">
              <span class="big-bolt" [class.empty]="v.current === 0"><app-icon name="energy" /></span>
              <div class="count"><b>{{ v.current }}</b>/{{ v.max }}</div>
            </div>
            @if (mode === 'gate') {
              <h2 class="title">{{ 'energy.emptyTitle' | t }}</h2>
              <p class="subtitle" [innerHTML]="'energy.emptyText' | t"></p>
            } @else {
              <h2 class="title">{{ 'energy.title' | t }}</h2>
              <p class="subtitle">{{ 'energy.text' | t }}</p>
            }

            <div class="facts">
              <div class="fact"><app-icon name="hourglass" /> <span [innerHTML]="'energy.regen' | t: { max: v.max }"></span>
                @if (energy.nextIn(); as ms) {
                  <em>{{ 'energy.next' | t: { t: clock(ms) } }}</em>
                }
              </div>
              <div class="fact"><app-icon name="hourglass" /> <span [innerHTML]="'energy.refill' | t: { max: v.max }"></span><em>{{ clock(energy.resetIn()) }}</em></div>
            </div>

            <div class="offers">
              @for (o of v.offers; track o.id) {
                <button
                  class="offer chunky"
                  [class.gold]="o.id === 'coins'"
                  [class.gem]="o.id === 'gems'"
                  [class.short]="!canAfford(o)"
                  [disabled]="energy.busy() || v.current >= v.max"
                  (click)="buyOffer(o)"
                >
                  <span class="o-amount">+{{ o.energy }} <app-icon name="energy" /></span>
                  <span class="o-price"><app-icon [name]="o.id === 'coins' ? 'coin' : 'gem'" /> {{ o.id === 'coins' ? o.coins : o.gems }}</span>
                </button>
              }
            </div>
            @if (energy.error(); as e) {
              <p class="error">{{ e }}</p>
            }
            @if (mode === 'gate') {
              <button class="practice" (click)="energy.practice()"><span class="itx" [innerHTML]="'energy.practice' | t  | icons"></span></button>
            }
            <p class="fine">{{ 'energy.fine' | t }}</p>
          </div>
        </div>
      }
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      .hero { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 4px; }
      .big-bolt { font-size: 54px; filter: drop-shadow(0 0 16px rgba(250, 204, 21, 0.8)); animation: zap 1.8s ease-in-out infinite; }
      .big-bolt.empty { filter: grayscale(1) drop-shadow(0 0 10px rgba(239, 68, 68, 0.6)); }
      .count { font-size: 22px; font-weight: 900; color: var(--text-dim); b { font-size: 44px; color: #fef08a; } }
      .facts { display: grid; gap: 8px; margin-bottom: 16px; }
      .fact {
        display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px;
        font-size: 14px; background: rgba(255, 255, 255, 0.06);
        span { flex: 1; }
        em { font-style: normal; font-weight: 800; font-size: 13px; color: #fde68a; }
      }
      .offers { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .offer.short { filter: saturate(0.45) brightness(0.85); }
      .offer { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 14px 8px; cursor: pointer; }
      .offer.gem { color: #fff; background: linear-gradient(180deg, #38bdf8, #6366f1); }
      .o-amount { font-size: 22px; font-weight: 900; }
      .o-price { font-size: 15px; font-weight: 900; }
      .practice {
        width: 100%; margin-top: 12px; height: 46px; border: none; border-radius: 14px;
        font-weight: 900; font-size: 15px; color: #fff; background: rgba(255, 255, 255, 0.12); cursor: pointer;
        &:hover { background: rgba(255, 255, 255, 0.18); }
      }
      .fine { margin: 12px 0 0; text-align: center; font-size: 12px; color: var(--text-dim); }
      @keyframes zap { 50% { transform: scale(1.12) rotate(-6deg); } }
    `,
  ],
})
export class EnergyModalComponent {
  readonly energy = inject(EnergyService);
  private auth = inject(AuthService);
  private shortfall = inject(ShortfallService);
  readonly clock = clock;

  /** Not enough gold/gems: the shortfall pop-up (over this one), else buy. */
  buyOffer(o: { id: 'coins' | 'gems'; coins: number; gems: number }): void {
    const currency = o.id;
    const price = currency === 'coins' ? o.coins : o.gems;
    if (this.shortfall.check({ currency, price, onRetry: () => this.energy.buy(currency) })) this.energy.buy(currency);
  }

  canAfford(o: { coins: number; gems: number }): boolean {
    const u = this.auth.user();
    return !!u && u.coins >= o.coins && u.gems >= o.gems;
  }
}

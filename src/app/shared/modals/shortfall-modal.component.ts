import { Component, effect, inject, signal } from '@angular/core';
import { ConfirmBuyComponent } from './confirm-buy.component';
import { ShortfallService } from '../../core/services/shortfall.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { IconsPipe } from '../icons.pipe';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from './modal.styles';

/** "Not enough gold/gems": the gap and the quickest way to close it. */
@Component({
  selector: 'app-shortfall-modal',
  standalone: true,
  imports: [ConfirmBuyComponent, GameIconComponent, TranslatePipe, IconsPipe],
  template: `
    @if (sf.request(); as r) {
      <div class="backdrop" (click)="sf.close()">
        <div class="panel-box" style="--w: 430px" (click)="$event.stopPropagation()">
          <button class="close" (click)="sf.close()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
          <div class="hero" [class.is-gem]="r.currency === 'gems'">
            <app-icon [name]="r.currency === 'gems' ? 'gem' : 'coin'" />
          </div>
          <h2 class="title">{{ (r.currency === 'gems' ? 'shortfall.titleGems' : 'shortfall.titleCoins') | t }}</h2>

          @if (sf.exchanged(); as added) {
            <p class="subtitle">{{ 'market.coinsAdded' | t: { n: added } }}</p>
            <div class="actions">
              @if (r.onRetry && sf.missing() === 0) {
                <button class="chunky green big" (click)="sf.retry()">{{ 'shortfall.buyNow' | t }}</button>
              } @else {
                <button class="chunky green big" (click)="sf.close()">{{ 'shortfall.ok' | t }}</button>
              }
            </div>
          } @else {
            <div class="bal">
              <div><small>{{ 'shortfall.price' | t }}</small><b><app-icon [name]="r.currency === 'gems' ? 'gem' : 'coin'" /> {{ r.price }}</b></div>
              <div><small>{{ 'shortfall.have' | t }}</small><b><app-icon [name]="r.currency === 'gems' ? 'gem' : 'coin'" /> {{ sf.have() }}</b></div>
              <div class="miss"><small>{{ 'shortfall.missing' | t }}</small><b><app-icon [name]="r.currency === 'gems' ? 'gem' : 'coin'" /> {{ sf.missing() }}</b></div>
            </div>

            <div class="actions">
              <!-- Cheapest first: the gem price of the same thing, then gold for gems, then the gem shop. -->
              @if (r.currency === 'coins' && r.altGems && r.onAltGems && sf.gems() >= r.altGems) {
                <button class="chunky gem big" (click)="sf.payWithGems()">
                  <span class="itx" [innerHTML]="'shortfall.payGems' | t: { n: r.altGems } | icons"></span>
                </button>
              }
              @if (sf.goldOffer(); as o) {
                @if (sf.gems() >= o.gems) {
                  <button class="chunky gold big" (click)="askExchange.set(true)" [disabled]="sf.busy()">
                    <span class="itx" [innerHTML]="'shortfall.exchange' | t: { coins: o.coins, gems: o.gems } | icons"></span>
                  </button>
                  @if (askExchange()) {
                    <app-confirm-buy [what]="'shortfall.exchangeWhat' | t: { coins: o.coins }" [price]="o.gems" currency="gems" [left]="sf.gems() - o.gems" [busy]="sf.busy()" (ok)="sf.exchange()" (cancel)="askExchange.set(false)" />
                  }
                } @else {
                  <p class="hint" [innerHTML]="'shortfall.exchangeNeeds' | t: { coins: o.coins, gems: o.gems } | icons"></p>
                }
              }
              @if (r.currency === 'gems' || (sf.goldOffer() && sf.gems() < sf.goldOffer()!.gems)) {
                <button class="chunky gem big" (click)="sf.goGems()">
                  <app-icon name="gem" /> {{ 'shortfall.goGems' | t }}
                </button>
                @if (sf.gemPack(); as p) {
                  <p class="hint">{{ 'shortfall.packHint' | t: { name: p.name, n: p.gems + p.bonus } }}</p>
                }
              }
              @if (r.currency === 'coins') {
                <button class="ghost" (click)="sf.goPlay()">{{ 'shortfall.earn' | t }}</button>
              }
            </div>
            @if (sf.error(); as e) {
              <p class="error">{{ e }}</p>
            }
          }
        </div>
      </div>
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      .backdrop { z-index: 80; }
      .hero { display: grid; place-items: center; font-size: 64px; margin: 4px 0 6px; filter: drop-shadow(0 6px 12px rgba(250, 204, 21, 0.45)); }
      .hero.is-gem { filter: drop-shadow(0 6px 12px rgba(56, 189, 248, 0.5)); }
      .bal { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 14px 0 16px; }
      .bal > div { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 6px; border-radius: 14px; background: rgba(255, 255, 255, 0.06); }
      .bal small { color: var(--text-dim); font-size: 12px; font-weight: 700; }
      .bal b { font-size: 20px; font-weight: 900; white-space: nowrap; }
      .bal .miss { background: rgba(244, 63, 94, 0.18); box-shadow: inset 0 0 0 2px rgba(244, 63, 94, 0.45); }
      .bal .miss b { color: #fda4af; }
      .actions { display: flex; flex-direction: column; gap: 10px; }
      .big { padding: 14px 16px; font-size: 17px; color: #fff; }
      .gold.big { color: #3b1d00; }
      .gem { background: linear-gradient(180deg, #67e8f9, #0ea5e9 55%, #0369a1); }
      .hint { margin: -2px 0 0; text-align: center; color: var(--text-dim); font-size: 13px; }
      .ghost { padding: 10px; border: none; background: none; color: var(--text-dim); font-weight: 800; text-decoration: underline; cursor: pointer; }
    `,
  ],
})
export class ShortfallModalComponent {
  readonly sf = inject(ShortfallService);
  /** The exchange button was pressed: are-you-sure first. */
  readonly askExchange = signal(false);

  constructor() {
    // Done, failed or closed: the question goes away.
    effect(() => {
      if (this.sf.exchanged() || this.sf.error() || !this.sf.request()) this.askExchange.set(false);
    }, { allowSignalWrites: true });
  }
}

import { Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../game-icon.component';

/**
 * "Are you sure?" before anything is paid for: what is bought, its price and what is left.
 * Sits over whatever window opened it; nothing is spent until "Evet, satın al".
 */
@Component({
  selector: 'app-confirm-buy',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  template: `
    <div class="cb-back" (click)="cancel.emit()">
      <div class="cb" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
        <span class="cb-ic"><app-icon [name]="currency === 'gems' ? 'gem' : 'coin'" /></span>
        <h3>{{ 'market.sure' | t }}</h3>
        <p class="cb-what">{{ what }}</p>
        <p class="cb-price" [class.gem]="currency === 'gems'"><app-icon [name]="currency === 'gems' ? 'gem' : 'coin'" /> {{ price }}</p>
        @if (left !== null) {<p class="cb-left" [class.short]="left < 0">{{ 'market.confirmLeft' | t: { n: left } }}</p>}
        <div class="cb-actions">
          <button class="cb-no" (click)="cancel.emit()" [disabled]="busy">{{ 'market.cancel' | t }}</button>
          <button class="cb-yes" [class.gem]="currency === 'gems'" (click)="ok.emit()" [disabled]="busy || (left !== null && left < 0)">
            {{ (busy ? 'market.processing' : 'market.yesBuy') | t }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .cb-back { position: fixed; inset: 0; z-index: 1200; display: grid; place-items: center; background: rgba(5, 4, 14, 0.7); backdrop-filter: blur(3px); animation: cb-fade 0.15s ease-out; }
      .cb {
        width: min(360px, 92vw);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 22px 22px 18px;
        border-radius: 24px;
        background: linear-gradient(180deg, #2b1f5c, #1a1338);
        border: 3px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 18px 50px rgba(0, 0, 0, 0.5);
        color: #fff;
        text-align: center;
        animation: cb-pop 0.22s cubic-bezier(0.2, 1.4, 0.4, 1);
      }
      app-icon ::ng-deep img { width: 100% !important; height: 100% !important; }
      .cb-ic { width: 64px; height: 64px; margin-top: -54px; display: grid; place-items: center; border-radius: 50%; background: #1a1338; border: 3px solid rgba(255, 255, 255, 0.14); }
      .cb-ic app-icon { width: 44px; height: 44px; }
      h3 { margin: 4px 0 0; font-family: var(--font-display); font-weight: 400; font-size: 28px; line-height: 1.1; }
      .cb-what { margin: 0; font-weight: 800; font-size: 15px; color: rgba(255, 255, 255, 0.8); }
      .cb-price { margin: 6px 0 0; display: inline-flex; align-items: center; gap: 6px; padding: 6px 16px; border-radius: 14px; background: rgba(0, 0, 0, 0.35); font-family: var(--font-display); font-size: 26px; color: #ffe15a; }
      .cb-price.gem { color: #7dd3fc; }
      .cb-price app-icon { width: 28px; height: 28px; }
      .cb-left { margin: 0; font-size: 13px; font-weight: 800; color: rgba(255, 255, 255, 0.65); }
      .cb-left.short { color: #ff8a9a; }
      .cb-actions { margin-top: 12px; width: 100%; display: grid; grid-template-columns: 1fr 1.4fr; gap: 10px; }
      button { height: 50px; border: none; border-radius: 16px; font-family: var(--font-display); font-size: 18px; cursor: pointer; }
      button:disabled { opacity: 0.55; cursor: default; }
      .cb-no { background: #f2f4fb; color: #3b2a6b; box-shadow: 0 4px 0 #8d86a3; }
      .cb-yes { background: linear-gradient(180deg, #ffe15a, #ffb21f); color: #3b1d00; box-shadow: 0 4px 0 #b86a00; }
      .cb-yes.gem { background: linear-gradient(180deg, #67e8f9, #0ea5e9); color: #062a44; box-shadow: 0 4px 0 #0369a1; }
      button:active:not(:disabled) { transform: translateY(3px); box-shadow: none; }
      @keyframes cb-fade { from { opacity: 0; } }
      @keyframes cb-pop { from { opacity: 0; transform: scale(0.85); } }
    `,
  ],
})
export class ConfirmBuyComponent {
  /** What is being bought, as the player reads it. */
  @Input() what = '';
  @Input() price = 0;
  @Input() currency: 'coins' | 'gems' = 'gems';
  /** Balance after paying (null: not shown). */
  @Input() left: number | null = null;
  @Input() busy = false;
  @Output() ok = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();
}

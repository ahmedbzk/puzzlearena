import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { formatTime } from '../core/format';

/**
 * Over every match screen:
 * - once the first player has finished, how long the others have left (the screen
 *   edge flashes red in the last 10 seconds);
 * - the AFK warning, which stays up until the player touches the screen (otherwise
 *   they are out and placed last when it runs out).
 */
@Component({
  selector: 'app-match-alerts',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (graceLeft() !== null) {
      <div class="grace" [class.hurry]="hurry()">
        <span class="ico">⏳</span> {{ 'match.timeLeft' | t }} <b>{{ graceText() }}</b>
      </div>
      @if (hurry()) {
        <div class="red-flash"></div>
      }
    }
    @if (idleLeft() !== null) {
      <div class="idle" role="alert">⚠️ {{ 'idle.banner' | t: { n: idleSeconds() } }}</div>
    }
  `,
  styles: [
    `
      :host { display: contents; }
      .grace, .idle {
        position: fixed;
        left: 50%;
        transform: translateX(-50%);
        z-index: 60;
        padding: 8px 18px;
        border-radius: 99px;
        font-weight: 800;
        font-size: 15px;
        white-space: nowrap;
        pointer-events: none;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      }
      .grace { top: 12px; background: rgba(15, 20, 45, 0.92); border: 2px solid rgba(251, 191, 36, 0.6); color: #fde68a; }
      .grace b { font-size: 18px; margin-left: 4px; font-variant-numeric: tabular-nums; }
      .grace.hurry { border-color: #ef4444; color: #fecaca; background: rgba(127, 29, 29, 0.92); animation: pulse 1s ease-in-out infinite; }
      .idle { top: 60px; background: linear-gradient(180deg, #fbbf24, #f59e0b); color: #3b1d00; border: 2px solid #fde68a; animation: pop 0.25s ease-out; }
      .red-flash {
        position: fixed;
        inset: 0;
        z-index: 55;
        pointer-events: none;
        box-shadow: inset 0 0 0 6px rgba(239, 68, 68, 0.9), inset 0 0 90px rgba(239, 68, 68, 0.55);
        animation: flash 1s ease-in-out infinite;
      }
      @keyframes flash { 0%, 100% { opacity: 0.15; } 50% { opacity: 1; } }
      @keyframes pulse { 50% { transform: translateX(-50%) scale(1.06); } }
      @keyframes pop { from { transform: translateX(-50%) scale(0.8); opacity: 0; } }
    `,
  ],
})
export class MatchAlertsComponent {
  /** ms the others still have after the first finisher (null: nobody finished yet). */
  readonly graceLeft = input<number | null>(null);
  /** ms until an idle player is out (null: no warning). */
  readonly idleLeft = input<number | null>(null);
  readonly hurry = computed(() => (this.graceLeft() ?? Infinity) <= 10_000);
  readonly graceText = computed(() => formatTime(Math.ceil((this.graceLeft() ?? 0) / 1000) * 1000));
  readonly idleSeconds = computed(() => Math.ceil((this.idleLeft() ?? 0) / 1000));
}

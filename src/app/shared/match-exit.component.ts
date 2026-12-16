import { Component, EventEmitter, HostListener, Input, Output, signal } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { GameIconComponent } from './game-icon.component';

/**
 * Leave button of a match screen: a chunky pill on the left edge.
 * While a race is running it asks first, so a stray click doesn't throw the match away.
 */
@Component({
  selector: 'app-match-exit',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  template: `
    <button class="exit" (click)="ask()" [title]="'arena.leaveMatch' | t">
      <span class="arrow"><app-icon name="exit" /></span>
      <span class="label">{{ 'arena.exitCaps' | t }}</span>
    </button>

    @if (asking()) {
      <div class="veil" (click)="asking.set(false)">
        <div class="card" (click)="$event.stopPropagation()">
          <app-icon class="icon" name="exit" />
          <h3>{{ 'arena.exitConfirm' | t }}</h3>
          <p>{{ warning ?? ('arena.exitDefaultWarning' | t) }}</p>
          <div class="actions">
            <button class="stay" (click)="asking.set(false)">{{ 'arena.keepPlaying' | t }}</button>
            <button class="go" (click)="leave()">{{ 'arena.exit' | t }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      :host {
        position: absolute;
        top: 16px;
        left: 0;
        z-index: 20;
      }
      .exit {
        display: flex;
        align-items: center;
        gap: 4px;
        height: 48px;
        padding: 0 18px 0 12px;
        border: none;
        border-radius: 0 26px 26px 0;
        color: #3f4a6b;
        background: linear-gradient(180deg, #ffffff, #c9d2e6);
        border-bottom: 4px solid #8c97b4;
        box-shadow: 0 8px 18px rgba(0, 0, 0, 0.4);
        cursor: pointer;
        transition: padding 0.18s ease, filter 0.15s;
        .arrow { display: grid; place-items: center; width: 32px; height: 32px; }
        .arrow app-icon { width: 100%; height: 100%; }
        .label {
          max-width: 0;
          overflow: hidden;
          font-size: 14px;
          font-weight: 900;
          letter-spacing: 1px;
          white-space: nowrap;
          transition: max-width 0.18s ease;
        }
        &:hover { filter: brightness(1.05); padding-right: 20px; .label { max-width: 40px; } }
        &:active { transform: translateY(2px); border-bottom-width: 1px; }
      }
      .veil {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: grid;
        place-items: center;
        background: rgba(5, 8, 22, 0.6);
        backdrop-filter: blur(4px);
        animation: fade 0.15s ease-out;
      }
      .card {
        width: min(360px, calc(calc(var(--vw) * 100) - 32px));
        padding: 22px 22px 18px;
        border-radius: 22px;
        text-align: center;
        color: #fff;
        background: linear-gradient(180deg, #2a4a9e, #1a2f70);
        border: 3px solid #5b82e0;
        box-shadow: 0 0 0 4px #0f1d4a, 0 24px 60px rgba(0, 0, 0, 0.6);
        animation: pop 0.22s cubic-bezier(0.2, 1.4, 0.4, 1);
      }
      app-icon ::ng-deep img { width: 100% !important; height: 100% !important; }
      .icon { display: block; width: 96px; height: 96px; margin: -62px auto 0; filter: drop-shadow(0 6px 0 rgba(0, 0, 0, 0.3)); }
      h3 { margin: 6px 0 6px; font-size: 20px; font-weight: 900; }
      p { margin: 0 0 18px; font-size: 14px; color: #c7d3f5; }
      .actions { display: flex; gap: 10px; }
      .actions button {
        flex: 1;
        height: 46px;
        border: none;
        border-radius: 14px;
        font-size: 15px;
        font-weight: 900;
        color: #fff;
        cursor: pointer;
        &:active { transform: translateY(2px); }
      }
      .stay { background: linear-gradient(180deg, #4ade80, #16a34a); border-bottom: 4px solid #166534 !important; }
      .go { background: linear-gradient(180deg, #f87171, #dc2626); border-bottom: 4px solid #7f1d1d !important; }
      @keyframes fade { from { opacity: 0; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.85); } }
    `,
  ],
})
export class MatchExitComponent {
  /** Ask before leaving (the race is still on). */
  @Input() confirm = false;
  /** Shown in the confirm card; defaults to 'arena.exitDefaultWarning'. */
  @Input() warning: string | null = null;
  @Output() exit = new EventEmitter<void>();

  readonly asking = signal(false);

  ask(): void {
    if (this.confirm) this.asking.set(true);
    else this.exit.emit();
  }

  leave(): void {
    this.asking.set(false);
    this.exit.emit();
  }

  @HostListener('window:keydown.escape')
  onEsc(): void {
    this.asking.set(false);
  }
}

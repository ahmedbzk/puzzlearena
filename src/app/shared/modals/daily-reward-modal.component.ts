import { Component, EventEmitter, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService, DailyState, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { MODAL_STYLES } from './modal.styles';

/** 7-day login reward track with a claim button. */
@Component({
  selector: 'app-daily-reward-modal',
  standalone: true,
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 640px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()">✕</button>
        <h2 class="title">🎁 Günlük Ödül</h2>
        <p class="subtitle">Her gün gir, seriyi bozma! 7. gün büyük ödül seni bekliyor.</p>

        @if (state(); as s) {
          <div class="days">
            @for (coins of s.rewards; track i; let i = $index) {
              <div
                class="day"
                [class.done]="i < s.dayIndex || (i === s.dayIndex && !s.canClaim)"
                [class.today]="i === s.dayIndex && s.canClaim"
                [class.big]="i === s.rewards.length - 1"
              >
                <small>{{ i + 1 }}. gün</small>
                <span class="coin">{{ i === s.rewards.length - 1 ? '💰' : '🪙' }}</span>
                <strong>{{ coins }}</strong>
                @if (i < s.dayIndex || (i === s.dayIndex && !s.canClaim)) {
                  <span class="tick">✓</span>
                }
              </div>
            }
          </div>
          <p class="streak">🔥 Seri: <b>{{ s.streak }}</b> gün</p>

          @if (claimedCoins(); as c) {
            <div class="claimed">+{{ c }} 🪙 hesabına eklendi!</div>
          } @else if (s.canClaim) {
            <button class="chunky gold claim" (click)="claim()" [disabled]="busy()">
              {{ busy() ? 'Alınıyor…' : '🪙 ' + s.todayCoins + ' Altını Al' }}
            </button>
          } @else {
            <p class="wait">Bugünün ödülünü aldın. Yeni ödül <b>{{ countdown() }}</b> sonra.</p>
          }
        } @else {
          <p class="subtitle">Yükleniyor…</p>
        }
        @if (error(); as e) {
          <p class="error">{{ e }}</p>
        }
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      .days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; }
      .day {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        padding: 10px 4px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.06);
        border: 2px solid transparent;
        small { font-size: 11px; color: var(--text-dim); font-weight: 700; }
        .coin { font-size: 26px; }
        strong { font-size: 16px; color: #fde68a; }
        &.done { opacity: 0.5; }
        &.today {
          border-color: #fbbf24;
          background: rgba(251, 191, 36, 0.18);
          animation: glow 1.6s ease-in-out infinite;
        }
        &.big { background: linear-gradient(180deg, rgba(168, 85, 247, 0.35), rgba(236, 72, 153, 0.25)); }
      }
      .tick {
        position: absolute;
        top: 4px;
        right: 6px;
        color: #4ade80;
        font-weight: 900;
      }
      .streak { text-align: center; margin: 14px 0; font-size: 15px; }
      .claim { display: block; width: 100%; padding: 16px; font-size: 20px; }
      .claimed {
        padding: 14px;
        border-radius: 14px;
        text-align: center;
        font-size: 20px;
        font-weight: 900;
        color: #bbf7d0;
        background: rgba(34, 197, 94, 0.2);
        animation: pop 0.4s cubic-bezier(0.2, 1.6, 0.4, 1);
      }
      .wait { text-align: center; color: var(--text-dim); }
      @keyframes glow {
        50% { box-shadow: 0 0 22px rgba(251, 191, 36, 0.6); }
      }
    `,
  ],
})
export class DailyRewardModalComponent implements OnInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();
  @Output() claimed = new EventEmitter<void>();

  private api = inject(ApiService);
  private auth = inject(AuthService);
  private sound = inject(SoundService);

  readonly state = signal<DailyState | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly claimedCoins = signal<number | null>(null);
  readonly countdown = signal('');
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.api.daily().subscribe({
      next: (s) => {
        this.state.set(s);
        this.tick();
        this.timer = setInterval(() => this.tick(), 30_000);
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  claim(): void {
    this.busy.set(true);
    this.api.claimDaily().subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.claimedCoins.set(res.coins);
        this.sound.win();
        this.busy.set(false);
        this.claimed.emit();
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }

  private tick(): void {
    const s = this.state();
    if (!s) return;
    const ms = Math.max(0, s.nextResetAt - Date.now());
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    this.countdown.set(h ? `${h} sa ${m} dk` : `${m} dk`);
  }
}

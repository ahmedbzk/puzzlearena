import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService, Quest, QuestBoard, QuestPeriod, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { MODAL_STYLES } from './modal.styles';

/** Daily / weekly / monthly quests in one panel; the tab decides which board is shown. */
@Component({
  selector: 'app-quests-modal',
  standalone: true,
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 640px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()">✕</button>
        <h2 class="title">📜 Görevler</h2>

        <nav class="tabs">
          @for (t of tabs; track t.id) {
            <button [class.active]="period() === t.id" (click)="select(t.id)">
              {{ t.icon }} {{ t.label }}
              @if (ready && ready[t.id]) {
                <span class="dot">{{ ready[t.id] }}</span>
              }
            </button>
          }
        </nav>

        @if (board(); as b) {
          <p class="subtitle">{{ tabInfo().text }} · yenilenmesine <b>{{ remaining() }}</b></p>
          <div class="list">
            @for (q of b.quests; track q.id) {
              <div class="quest" [class.done]="q.claimed" [class.ready]="q.completed && !q.claimed">
                <span class="q-icon">{{ q.icon }}</span>
                <div class="q-body">
                  <strong>{{ q.title }}</strong>
                  <div class="bar"><div [style.width.%]="(q.progress / q.target) * 100"></div></div>
                  <small>{{ q.progress }} / {{ q.target }} · Ödül: 🪙 {{ q.coins }} · ⭐ {{ q.xp }} XP</small>
                </div>
                @if (q.claimed) {
                  <span class="state">✓ Alındı</span>
                } @else if (q.completed) {
                  <button class="chunky green" (click)="claim(q)" [disabled]="busy() === q.id">Al</button>
                } @else {
                  <span class="state dim">%{{ ((q.progress / q.target) * 100).toFixed(0) }}</span>
                }
              </div>
            }
          </div>
        } @else {
          <p class="subtitle">Yükleniyor…</p>
        }
        @if (flash(); as f) {
          <div class="flash">{{ f }}</div>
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
      .tabs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        padding: 5px;
        margin: 12px 0 10px;
        border-radius: 14px;
        background: rgba(0, 0, 0, 0.25);
        button {
          position: relative;
          border: none;
          background: none;
          padding: 10px;
          border-radius: 10px;
          font-weight: 900;
          color: var(--text-dim);
          &.active { color: #0b0f1f; background: linear-gradient(180deg, #ffe066, #fbbf24); }
        }
      }
      .dot {
        position: absolute;
        top: -6px;
        right: 6px;
        min-width: 20px;
        height: 20px;
        padding: 0 5px;
        display: grid;
        place-items: center;
        border-radius: 99px;
        font-size: 12px;
        color: #fff;
        background: #ef4444;
        border: 2px solid #fff;
      }
      .subtitle b { color: var(--text); }
      .list { display: grid; gap: 10px; }
      .quest {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 14px;
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.06);
        border: 2px solid transparent;
        &.ready { border-color: #4ade80; background: rgba(34, 197, 94, 0.12); }
        &.done { opacity: 0.55; }
      }
      .q-icon { font-size: 34px; }
      .q-body {
        flex: 1;
        min-width: 0;
        strong { display: block; font-size: 16px; }
        small { font-size: 12px; color: var(--text-dim); }
      }
      .bar {
        height: 10px;
        margin: 6px 0 4px;
        border-radius: 99px;
        background: rgba(0, 0, 0, 0.35);
        overflow: hidden;
        div { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #22d3ee, #4ade80); transition: width 0.4s; }
      }
      button.chunky { padding: 10px 20px; font-size: 16px; }
      .state { font-weight: 900; color: #4ade80; &.dim { color: var(--text-dim); } }
      .flash {
        margin-top: 12px;
        padding: 10px;
        border-radius: 12px;
        text-align: center;
        font-weight: 900;
        color: #bbf7d0;
        background: rgba(34, 197, 94, 0.2);
      }
    `,
  ],
})
export class QuestsModalComponent implements OnInit, OnDestroy {
  /** Ready-to-claim counts per tab (from the lobby summary) for the tab badges. */
  @Input() ready: Record<QuestPeriod, number> | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() claimed = new EventEmitter<void>();

  private api = inject(ApiService);
  private auth = inject(AuthService);
  private sound = inject(SoundService);

  readonly tabs: { id: QuestPeriod; label: string; icon: string; text: string }[] = [
    { id: 'daily', label: 'Günlük', icon: '☀️', text: 'Her gece yarısı yeni görevler' },
    { id: 'weekly', label: 'Haftalık', icon: '📅', text: 'Her pazartesi yeni görevler' },
    { id: 'monthly', label: 'Aylık', icon: '🏆', text: 'Her ayın ilk günü yeni görevler' },
  ];
  readonly period = signal<QuestPeriod>('daily');
  readonly board = signal<QuestBoard | null>(null);
  readonly busy = signal<string | null>(null);
  readonly flash = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly remaining = signal('');
  private timer?: ReturnType<typeof setInterval>;

  tabInfo() {
    return this.tabs.find((t) => t.id === this.period())!;
  }

  ngOnInit(): void {
    this.load();
    this.timer = setInterval(() => this.tick(), 30_000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  select(period: QuestPeriod): void {
    if (period === this.period()) return;
    this.sound.ui();
    this.period.set(period);
    this.flash.set(null);
    this.load();
  }

  claim(q: Quest): void {
    this.busy.set(q.id);
    this.api.claimQuest(this.period(), q.id).subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.flash.set(`+${res.coins} 🪙  +${res.xp ?? 0} XP`);
        this.sound.board();
        this.busy.set(null);
        if (this.ready) this.ready = { ...this.ready, [this.period()]: Math.max(0, this.ready[this.period()] - 1) };
        this.load();
        this.claimed.emit();
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(null);
      },
    });
  }

  private load(): void {
    this.board.set(null);
    this.api.quests(this.period()).subscribe({
      next: (b) => {
        this.board.set(b);
        this.tick();
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  private tick(): void {
    const b = this.board();
    if (!b) return;
    const ms = Math.max(0, b.endsAt - Date.now());
    const d = Math.floor(ms / 86_400_000);
    const h = Math.floor((ms % 86_400_000) / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    this.remaining.set(d ? `${d} gün ${h} sa` : h ? `${h} sa ${m} dk` : `${m} dk`);
  }
}

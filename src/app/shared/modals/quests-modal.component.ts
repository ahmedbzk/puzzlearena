import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService, Quest, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { MODAL_STYLES } from './modal.styles';

/** Today's three quests with progress and claim buttons. */
@Component({
  selector: 'app-quests-modal',
  standalone: true,
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 600px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()">✕</button>
        <h2 class="title">📜 Günlük Görevler</h2>
        <p class="subtitle">Görevleri tamamla, altın ve XP topla. Her gece yarısı yenilenir.</p>

        @if (quests(); as list) {
          <div class="list">
            @for (q of list; track q.id) {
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
export class QuestsModalComponent implements OnInit {
  @Output() closed = new EventEmitter<void>();
  @Output() claimed = new EventEmitter<void>();

  private api = inject(ApiService);
  private auth = inject(AuthService);
  private sound = inject(SoundService);

  readonly quests = signal<Quest[] | null>(null);
  readonly busy = signal<string | null>(null);
  readonly flash = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  claim(q: Quest): void {
    this.busy.set(q.id);
    this.api.claimQuest(q.id).subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.flash.set(`+${res.coins} 🪙  +${res.xp ?? 0} XP`);
        this.sound.board();
        this.busy.set(null);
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
    this.api.quests().subscribe({
      next: (q) => this.quests.set(q),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }
}

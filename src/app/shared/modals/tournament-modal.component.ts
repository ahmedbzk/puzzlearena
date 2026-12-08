import { Component, EventEmitter, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { API_URL, UserProfile, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { MODAL_STYLES } from './modal.styles';
import { GameIconComponent } from '../game-icon.component';
import { IconsPipe } from '../icons.pipe';
import { AvatarComponent } from '../avatar.component';

interface TRow {
  userId: number;
  username: string;
  avatar: string;
  points: number;
  wins: number;
  matches: number;
  rank: number;
}
export interface TournamentView {
  day: string;
  live: boolean;
  startsAt: number;
  endsAt: number;
  prizes: { gems: number[]; coins: number };
  board: TRow[];
  me: TRow | null;
  last: {
    day: string;
    top: TRow[];
    me: (TRow & { reward: { coins: number; gems: number }; claimed: boolean }) | null;
  };
}

/** Saturday royale tournament: how it works, the live board and last week's reward. */
@Component({
  selector: 'app-tournament-modal',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, IconsPipe, AvatarComponent],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 560px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h2 class="title"><app-icon name="trophy" /> {{ 'tour.title' | t }}</h2>
        @if (view(); as v) {
          <p class="subtitle">{{ (v.live ? 'tour.liveText' : 'tour.soonText') | t: { t: countdown() } }}</p>

          <div class="prizes">
            @for (g of v.prizes.gems; track i; let i = $index) {
              <div class="prize" [class]="'p' + (i + 1)"><b>{{ i + 1 }}.</b> <app-icon name="gem" /> {{ g }}</div>
            }
            <div class="prize all"><span class="itx" [innerHTML]="'tour.everyone' | t: { n: v.prizes.coins } | icons"></span></div>
          </div>
          <p class="rules">{{ 'tour.rules' | t }}</p>

          @if (v.last.me; as lm) {
            @if (!lm.claimed) {
              <div class="claim-box">
                <span class="itx" [innerHTML]="'tour.lastRank' | t: { n: lm.rank, p: lm.points } | icons"></span>
                <button class="chunky gold" (click)="claim()" [disabled]="busy()">
                  {{ 'tour.claim' | t }} · <app-icon name="coin" /> {{ lm.reward.coins }}
                  @if (lm.reward.gems) { + <app-icon name="gem" /> {{ lm.reward.gems }} }
                </button>
              </div>
            }
          }

          @if (v.live) {
            <h3>{{ 'tour.board' | t }}</h3>
            <ol class="board">
              @for (r of v.board; track r.userId) {
                <li [class.me]="r.userId === myId()">
                  <span class="rk">{{ r.rank }}</span>
                  <app-avatar [emoji]="r.avatar" [size]="28" />
                  <span class="nm">{{ r.username }}</span>
                  <span class="pt">{{ 'tour.points' | t: { n: r.points } }}</span>
                </li>
              } @empty {
                <li class="empty">{{ 'tour.emptyBoard' | t }}</li>
              }
            </ol>
            @if (v.me && v.me.rank > 20) {
              <p class="mine">{{ 'tour.myRank' | t: { n: v.me.rank, p: v.me.points } }}</p>
            }
            <button class="chunky green go" (click)="play()">{{ 'tour.play' | t }}</button>
          } @else if (v.last.top.length) {
            <h3>{{ 'tour.lastWinners' | t }}</h3>
            <ol class="board">
              @for (r of v.last.top; track r.userId) {
                <li [class.me]="r.userId === myId()">
                  <span class="rk">{{ r.rank }}</span>
                  <app-avatar [emoji]="r.avatar" [size]="28" />
                  <span class="nm">{{ r.username }}</span>
                  <span class="pt">{{ 'tour.points' | t: { n: r.points } }}</span>
                </li>
              }
            </ol>
          }
        } @else {
          <p class="subtitle">{{ 'common.loading' | t }}</p>
        }
        @if (flash(); as f) {
          <p class="flash"><span class="itx" [innerHTML]="f | icons"></span></p>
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
      h3 { margin: 16px 0 8px; font-size: 16px; font-weight: 900; }
      .prizes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .prize { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 10px; border-radius: 14px; font-weight: 900; background: rgba(255, 255, 255, 0.06); }
      .prize.p1 { background: linear-gradient(180deg, rgba(250, 204, 21, 0.35), rgba(250, 204, 21, 0.12)); }
      .prize.p2 { background: linear-gradient(180deg, rgba(203, 213, 225, 0.32), rgba(203, 213, 225, 0.1)); }
      .prize.p3 { background: linear-gradient(180deg, rgba(251, 146, 60, 0.32), rgba(251, 146, 60, 0.1)); }
      .prize.all { grid-column: 1 / -1; font-weight: 700; font-size: 14px; }
      .rules { margin: 10px 0 0; color: var(--text-dim); font-size: 13px; text-align: center; }
      .claim-box { margin-top: 14px; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 14px; border-radius: 16px; background: rgba(250, 204, 21, 0.12); box-shadow: inset 0 0 0 2px rgba(250, 204, 21, 0.45); font-weight: 800; }
      .claim-box button { padding: 12px 18px; font-size: 16px; }
      .board { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; max-height: 280px; overflow-y: auto; }
      .board li { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 12px; background: rgba(255, 255, 255, 0.05); }
      .board li.me { background: rgba(56, 189, 248, 0.2); box-shadow: inset 0 0 0 2px rgba(56, 189, 248, 0.5); }
      .board li.empty { justify-content: center; color: var(--text-dim); }
      .rk { width: 24px; text-align: center; font-weight: 900; }
      .nm { flex: 1; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pt { font-weight: 900; color: #fde68a; }
      .mine { text-align: center; color: var(--text-dim); font-size: 13px; }
      .go { display: block; width: 100%; margin-top: 14px; padding: 14px; font-size: 17px; color: #fff; }
      .flash { text-align: center; font-weight: 900; color: #86efac; }
    `,
  ],
})
export class TournamentModalComponent implements OnInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();
  @Output() changed = new EventEmitter<void>();

  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private sound = inject(SoundService);
  private router = inject(Router);

  readonly view = signal<TournamentView | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly flash = signal<string | null>(null);
  readonly countdown = signal('');
  private timer?: ReturnType<typeof setInterval>;

  myId(): number | undefined {
    return this.auth.user()?.id;
  }

  ngOnInit(): void {
    this.load();
    this.timer = setInterval(() => this.tick(), 1000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  private load(): void {
    this.http.get<TournamentView>(`${API_URL}/tournament`).subscribe({
      next: (v) => {
        this.view.set(v);
        this.tick();
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  private tick(): void {
    const v = this.view();
    if (!v) return;
    const ms = Math.max(0, (v.live ? v.endsAt : v.startsAt) - Date.now());
    const h = Math.floor(ms / 3600_000);
    const m = Math.floor((ms % 3600_000) / 60_000);
    const d = Math.floor(h / 24);
    this.countdown.set(d > 0 ? translate('tour.timeD', { d, h: h % 24 }) : translate('tour.timeH', { h, m }));
  }

  claim(): void {
    this.busy.set(true);
    this.error.set(null);
    this.http.post<{ rank: number; coins: number; gems: number; user: UserProfile }>(`${API_URL}/tournament/claim`, {}).subscribe({
      next: (r) => {
        this.auth.setUser(r.user);
        this.sound.win();
        this.busy.set(false);
        this.flash.set(translate('tour.claimed', { coins: r.coins, gems: r.gems }));
        this.changed.emit();
        this.load();
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  /** Royale of the puzzle game: the tournament counts every game's royale. */
  play(): void {
    this.closed.emit();
    void this.router.navigate(['/oyunlar']);
  }
}

import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, computed, inject, signal } from '@angular/core';
import { ApiService, Quest, QuestBoard, QuestPeriod, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { I18nService, TranslateOrPipe, TranslatePipe } from '../../core/i18n/i18n.service';
import { forkJoin } from 'rxjs';
import { MODAL_STYLES } from './modal.styles';
import { GameIconComponent } from '../game-icon.component';
import { IconsPipe } from '../icons.pipe';

const QUEST_ICONS: Record<string, string> = {
  '🏁': 'energy', // finish matches
  '🥇': 'trophy', // win
  '🏅': 'art/emotes/party', // podium
  '🏆': 'shieldlevel', // ranked
  '👑': 'crown', // ranked wins
  '🧩': 'jigsaw', // pieces
  '🧠': 'bulb', // no help
  '🎮': 'sudoku', // different games
};

/** Daily / weekly / monthly quests in one panel; the tab decides which board is shown. */
@Component({
  selector: 'app-quests-modal',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, TranslateOrPipe, IconsPipe],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 640px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h2 class="title"><app-icon name="scroll" /> {{ 'quests.title' | t }}</h2>

        <nav class="tabs">
          @for (t of tabs; track t.id) {
            <button [class.active]="period() === t.id" (click)="select(t.id)">
              <app-icon [name]="t.icon" /> {{ 'quests.' + t.id | t }}
              @if (ready && ready[t.id]) {
                <span class="dot">{{ ready[t.id] }}</span>
              }
            </button>
          }
        </nav>

        @if (board(); as b) {
          <p class="subtitle" [class.stale]="refreshing()">{{ 'quests.' + period() + 'Text' | t }} · {{ 'quests.resetsIn' | t }} <b>{{ remaining() }}</b></p>
          @if (b.bonusGems) {
            <p class="bonus"><span class="itx" [innerHTML]="'quests.weeklyBonus' | t: { n: b.bonusGems } | icons"></span></p>
          }
          <div class="list" [class.stale]="refreshing()">
            @for (q of b.quests; track q.id) {
              <div class="quest" [class.done]="q.claimed" [class.ready]="q.completed && !q.claimed">
                <span class="q-icon"><app-icon [name]="questIcon(q.icon)" /></span>
                <div class="q-body">
                  <strong>{{ 'quest.' + q.id + '.title' | tOr: q.title : { n: q.target } }}</strong>
                  <div class="bar"><div [style.width.%]="(q.progress / q.target) * 100"></div></div>
                  <small>{{ q.progress }} / {{ q.target }} · {{ 'quests.reward' | t }}: <app-icon name="coin" /> {{ q.coins }} · <app-icon name="shieldlevel" /> {{ q.xp }} XP</small>
                </div>
                @if (q.claimed) {
                  <span class="state">{{ 'quests.claimed' | t }}</span>
                } @else if (q.completed) {
                  <button class="chunky green" (click)="claim(q)" [disabled]="busy() === q.id">{{ 'quests.claim' | t }}</button>
                } @else {
                  <span class="state dim">{{ 'social.percent' | t: { n: ((q.progress / q.target) * 100).toFixed(0) } }}</span>
                }
              </div>
            }
          </div>
        } @else {
          <!-- Same size as the loaded list, so the panel does not jump when the quests arrive. -->
          <p class="subtitle">{{ 'common.loading' | t }}</p>
          <div class="list">
            @for (i of skeletonRows; track i) {
              <div class="quest skeleton"></div>
            }
          </div>
        }
        @if (flash(); as f) {
          <div class="flash" [innerHTML]="f | icons"></div>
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
      .bonus { margin: -8px 0 12px; text-align: center; font-weight: 800; color: #7dd3fc; font-size: 14px; }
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
      /* Fixed height for three quests: switching tabs never makes the panel jump. */
      .list { display: grid; gap: 10px; min-height: 318px; align-content: start; transition: opacity 0.15s; }
      .stale { opacity: 0.6; }
      .skeleton { height: 76px; animation: pulse 1.2s ease-in-out infinite alternate; }
      @keyframes pulse { to { background: rgba(255, 255, 255, 0.1); } }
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
  private i18n = inject(I18nService);

  /** label/text are i18n keys. */
  readonly tabs: { id: QuestPeriod; label: string; icon: string; text: string }[] = [
    { id: 'daily', label: 'quests.daily', icon: 'calendar', text: 'quests.dailyText' },
    { id: 'weekly', label: 'quests.weekly', icon: 'scroll', text: 'quests.weeklyText' },
    { id: 'monthly', label: 'quests.monthly', icon: 'trophy', text: 'quests.monthlyText' },
  ];
  /** The server sends an emoji per quest; show the matching drawn icon. */
  questIcon(emoji: string): string {
    return QUEST_ICONS[emoji] ?? 'jigsaw';
  }
  readonly period = signal<QuestPeriod>('daily');
  /** One board per tab, loaded together when the panel opens. */
  private boards = signal<Partial<Record<QuestPeriod, QuestBoard>>>({});
  readonly board = computed(() => this.boards()[this.period()] ?? null);
  readonly refreshing = signal(false);
  readonly busy = signal<string | null>(null);
  readonly flash = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly remaining = signal('');
  readonly skeletonRows = [0, 1, 2, 3];
  private timer?: ReturnType<typeof setInterval>;

  tabInfo() {
    return this.tabs.find((t) => t.id === this.period())!;
  }

  ngOnInit(): void {
    // All three boards in one update: three separate replies meant three re-renders
    // landing in the middle of the opening animation.
    forkJoin(this.tabs.map((t) => this.api.quests(t.id))).subscribe({
      next: (boards) => {
        this.boards.set(Object.fromEntries(this.tabs.map((t, i) => [t.id, boards[i]])));
        this.tick();
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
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
    this.tick();
  }

  claim(q: Quest): void {
    this.busy.set(q.id);
    // The tab may change while the claim is in flight; update the tab it was claimed on.
    const period = this.period();
    this.api.claimQuest(period, q.id).subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.flash.set(`+${res.coins} 🪙  +${res.xp ?? 0} XP`);
        this.sound.board();
        this.busy.set(null);
        if (this.ready) this.ready = { ...this.ready, [period]: Math.max(0, this.ready[period] - 1) };
        if (period === this.period()) this.load(period);
        this.claimed.emit();
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(null);
      },
    });
  }

  /** Refresh one tab in place (the old list stays visible until the new one arrives). */
  private load(period: QuestPeriod): void {
    if (this.boards()[period]) this.refreshing.set(true);
    this.api.quests(period).subscribe({
      next: (b) => {
        this.boards.update((all) => ({ ...all, [period]: b }));
        this.refreshing.set(false);
        this.tick();
      },
      error: (e) => {
        this.refreshing.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  private tick(): void {
    const b = this.board();
    if (!b) return;
    const ms = Math.max(0, b.endsAt - Date.now());
    const d = Math.floor(ms / 86_400_000);
    const h = Math.floor((ms % 86_400_000) / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const t = (k: string) => this.i18n.t(k);
    this.remaining.set(
      d ? `${d} ${t('time.day')} ${h} ${t('time.hour')}` : h ? `${h} ${t('time.hour')} ${m} ${t('time.min')}` : `${m} ${t('time.min')}`,
    );
  }
}

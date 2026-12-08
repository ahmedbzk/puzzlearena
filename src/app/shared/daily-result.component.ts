import { Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';
import { formatTime } from '../core/format';
import { DailyRunner } from '../core/services/daily-challenge.service';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { IconsPipe } from './icons.pipe';
import { GameIconComponent } from './game-icon.component';
import { MedalComponent } from './medal.component';

/**
 * End of a "Günün Oyunu" attempt (or the refusal when today's attempt is used up):
 * the server's time and rank, the finishing coins, and where to go next.
 */
@Component({
  selector: 'app-daily-result',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, IconsPipe, MedalComponent],
  template: `
    <div class="overlay result">
      <div class="result-card daily-card">
        @switch (state().kind) {
          @case ('error') {
            <div class="medal"><app-icon name="calendar" /></div>
            <h2>{{ 'lobby.dailyGame' | t }}</h2>
            <p class="time">{{ errorText() }}</p>
          }
          @case ('saved') {
            <div class="medal"><app-medal [place]="saved()?.run?.rank ?? 99" /></div>
            <h2>{{ 'dailyGame.complete' | t }}</h2>
            <p class="time">{{ 'dailyGame.yourTime' | t }} <strong>{{ format(saved()!.run.timeMs ?? clientTimeMs) }}</strong>
              @if (saved()!.run.mistakes) { · ❌ {{ 'dailyGame.mistakes' | t: { n: saved()!.run.mistakes } }} }
            </p>
            <div class="rank-box">
              <span class="r-label">{{ 'dailyGame.todayRank' | t }}</span>
              <strong class="r-value">#{{ saved()!.run.rank }}</strong>
              <span class="r-of">{{ 'dailyGame.finishers' | t: { n: saved()!.run.total ?? 0 } }}</span>
            </div>
            <div class="save">
              <span class="coin"><span class="itx" [innerHTML]="'dailyGame.finishBonus' | t: { n: saved()!.coins }  | icons"></span></span>
            </div>
            <p class="hint" [innerHTML]="'dailyGame.resultHint' | t"></p>
          }
          @default {
            <div class="medal"><app-icon name="hourglass" /></div>
            <h2>{{ 'settings.saving' | t }}</h2>
            <p class="time">{{ 'dailyGame.yourTime' | t }} <strong>{{ format(clientTimeMs) }}</strong></p>
          }
        }
        <div class="actions">
          <button class="secondary" (click)="lobby.emit()">{{ 'nav.backToLobby' | t }}</button>
          <button class="primary" (click)="ranking.emit()"><span class="itx" [innerHTML]="'dailyGame.leaderboard' | t  | icons"></span></button>
        </div>
      </div>
    </div>
  `,
  styleUrls: ['../pages/play/play.component.scss'],
  styles: [
    `
      :host { display: contents; }
      .daily-card .rank-box {
        display: grid;
        gap: 2px;
        margin: 0 auto 14px;
        padding: 12px 18px;
        width: fit-content;
        min-width: 200px;
        border-radius: 16px;
        background: rgba(251, 191, 36, 0.12);
        border: 2px solid rgba(251, 191, 36, 0.45);
      }
      .r-label, .r-of { font-size: 13px; color: var(--text-dim); }
      .r-value { font-size: 40px; line-height: 1.1; color: #fbbf24; }
      .hint { font-size: 13px; color: var(--text-dim); margin: 0 0 16px; line-height: 1.45; }
    `,
  ],
})
export class DailyResultComponent {
  private runnerRef = signal<DailyRunner | null>(null);
  @Input({ required: true }) set runner(r: DailyRunner) {
    this.runnerRef.set(r);
  }
  /** The play screen's own clock, shown until the server answers. */
  @Input() clientTimeMs = 0;
  @Output() lobby = new EventEmitter<void>();
  @Output() ranking = new EventEmitter<void>();

  readonly format = formatTime;
  readonly state = computed(() => this.runnerRef()?.state() ?? { kind: 'starting' as const });
  readonly saved = computed(() => {
    const s = this.state();
    return s.kind === 'saved' ? s.res : null;
  });
  readonly errorText = computed(() => {
    const s = this.state();
    return s.kind === 'error' ? s.message : '';
  });
}

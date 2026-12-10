import { Component, EventEmitter, Output, computed, inject } from '@angular/core';
import { CLAN_UNLOCK_LEVEL } from '../../core/features';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { AuthService } from '../../core/services/auth.service';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from '../modals/modal.styles';

/** Total XP that level n starts at (server: users/progression.ts xpForLevel). */
const xpForLevel = (n: number) => (100 * n * (n - 1)) / 2;

/** Tapping the locked Klan button: what clans are, the level they open at and how far off it is. */
@Component({
  selector: 'app-clan-locked-modal',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 460px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <div class="art">
          <app-icon name="clan" [size]="130" />
          <span class="lock"><app-icon name="lock" /></span>
        </div>
        <h2 class="title">{{ 'clan.lockTitle' | t: { level: unlock } }}</h2>
        <p class="subtitle">{{ 'clan.lockNow' | t: { level: level(), xp: xpLeft() } }}</p>
        <div class="bar"><span [style.width.%]="pct()"></span><b>{{ xp() }} / {{ goal }} XP</b></div>
        <ul class="perks">
          <li><app-icon name="chat" /> {{ 'clan.perkChat' | t }}</li>
          <li><app-icon name="chest" /> {{ 'clan.perkChest' | t }}</li>
          <li><app-icon name="trophy" /> {{ 'clan.perkRank' | t }}</li>
        </ul>
        <p class="note"><app-icon name="bell" /> {{ 'clan.lockNotify' | t }}</p>
        <button class="chunky gold" (click)="closed.emit()">{{ 'clan.lockOk' | t }}</button>
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      .panel-box { display: flex; flex-direction: column; align-items: stretch; gap: 10px; text-align: center; }
      .art { position: relative; align-self: center; filter: grayscale(0.35); }
      .lock { position: absolute; right: -6px; bottom: -4px; font-size: 40px; line-height: 0; filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.5)); }
      .subtitle { margin: 0; }
      .bar { position: relative; height: 26px; border-radius: 99px; background: rgba(0, 0, 0, 0.35); overflow: hidden; border: 2px solid rgba(255, 255, 255, 0.12); }
      .bar span { position: absolute; inset: 0 auto 0 0; border-radius: 99px; background: linear-gradient(90deg, #f472b6, #a855f7); }
      .bar b { position: relative; line-height: 22px; font-size: 13px; font-weight: 900; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6); }
      .perks { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; text-align: left; }
      .perks li { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(255, 255, 255, 0.05); font-size: 14px; font-weight: 700; app-icon { font-size: 20px; } }
      .note { margin: 2px 0; font-size: 12px; color: var(--text-dim); app-icon { font-size: 15px; } }
      .chunky { padding: 12px; font-size: 17px; cursor: pointer; }
    `,
  ],
})
export class ClanLockedModalComponent {
  @Output() closed = new EventEmitter<void>();
  private auth = inject(AuthService);
  readonly unlock = CLAN_UNLOCK_LEVEL;
  readonly goal = xpForLevel(CLAN_UNLOCK_LEVEL);
  readonly xp = computed(() => this.auth.user()?.xp ?? 0);
  readonly level = computed(() => this.auth.user()?.level ?? 1);
  readonly xpLeft = computed(() => Math.max(0, this.goal - this.xp()));
  readonly pct = computed(() => Math.min(100, (100 * this.xp()) / this.goal));
}

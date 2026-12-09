import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BOT_LEVELS, BotLevel, botLevel } from '../../core/play-modes';
import { BotRace } from '../../core/race/bot-race';
import { botLook } from '../../core/race/bot-looks';
import { AuthService } from '../../core/services/auth.service';
import { EnergyService } from '../../core/services/energy.service';
import { LiveService } from '../../core/live/live.service';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { AvatarComponent } from '../../shared/avatar.component';
import { PartyBgComponent } from '../../shared/party-bg';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';

export interface LobbySize {
  value: number;
  /** Big text on the choice ("16", "Easy"). */
  label: string;
  /** Small text under it. */
  hint: string;
}

export interface LobbyStart {
  size: number;
  rivals: number;
  /** Difficulty of each bot, in lobby order. */
  levels: BotLevel[];
  seed: number;
}

/**
 * The offline lobby of Memory and Sudoku, in the same layout as every other lobby:
 * players (you + 1-3 bots, each with its own difficulty) and the match settings.
 */
@Component({
  selector: 'app-bot-lobby',
  standalone: true,
  imports: [GameIconComponent, AvatarComponent, PartyBgComponent, TranslatePipe, NoEmojiPipe, IconsPipe],
  template: `
    <div class="party-screen">
      <app-party-bg [accent]="color" [theme]="theme" />

      <div class="party-card compact" [style.--c]="color" [style.--g]="gradient">
        <button class="pc-back" (click)="exit()" [title]="'hub.backToGames' | t"><app-icon class="bk" name="arrow-left" /></button>
        <div class="mode-strip" style="border-radius: 26px 26px 0 0">
          <span class="ms-big"><app-icon [name]="icon" /></span>
          <span><strong>{{ gameName }}</strong><span class="txt"><app-icon name="bot" /> {{ 'hub.botsStrip' | t | noEmoji }}</span></span>
        </div>

        <header class="pc-head">
          <div class="pc-title">
            <h2>{{ 'hub.lobbyOf' | t: { name: auth.user()?.username ?? '' } }}</h2>
            <span class="code-pill local"><app-icon name="bot" /> {{ 'hub.offlineLobby' | t | noEmoji }}</span>
          </div>
        </header>

        <div class="lb2">
          <section class="lb2-panel">
            <h3 class="lb2-title"><app-icon name="friends" /> {{ 'hub.players' | t | noEmoji }} <small>{{ rivals() + 1 }}/4</small></h3>
            <div class="pl-row me" style="--c: #7c5cff">
              <app-avatar [emoji]="auth.user()?.avatar" [frame]="auth.user()?.frame?.value" [size]="46" />
              <span class="pl-info"><b>{{ 'hub.you' | t: { name: auth.user()?.username ?? '' } }}</b><small><span class="itx" [innerHTML]="'hub.level' | t: { n: auth.user()?.level ?? '' }  | icons"></span></small></span>
              <span class="pl-ready">{{ 'hub.ready' | t }}</span>
            </div>
            @for (b of bots(); track b.id; let i = $index) {
              <div class="pl-row" [style.--c]="b.color" [style.animation-delay.ms]="(i + 1) * 50">
                <app-avatar [emoji]="b.avatar" [frame]="look(b.name).frame" [size]="46" />
                <span class="pl-info"><b>{{ b.name }}</b><small><app-icon name="bot" /> Bot</small></span>
                <select class="lvl-select" [style.--lc]="levelInfo(levels()[i]).color" [value]="levels()[i]" (change)="setLevel(i, $any($event.target).value)" [title]="'hub.botLevel' | t">
                  @for (l of botLevels; track l.id) {
                    <option [value]="l.id" [selected]="l.id === (levels()[i])">{{ l.icon }} {{ l.name }}</option>
                  }
                </select>
                @if (rivals() > 1) {
                  <button class="pl-kick" (click)="removeBot(i)" [title]="'hub.removeBot' | t">✕</button>
                }
              </div>
            }
            @if (rivals() < 3) {
              <div class="pl-add">
                <span class="pl-add-label"><app-icon name="bot" /> {{ 'hub.addBot' | t | noEmoji }}</span>
                <select class="lvl-select" [style.--lc]="levelInfo(newBotLevel()).color" [value]="newBotLevel()" (change)="newBotLevel.set($any($event.target).value)" [title]="'hub.newBotLevel' | t">
                  @for (l of botLevels; track l.id) {
                    <option [value]="l.id" [selected]="l.id === (newBotLevel())">{{ l.icon }} {{ l.name }}</option>
                  }
                </select>
                <button class="add-go" (click)="addBot()">{{ 'hub.add' | t }}</button>
              </div>
            }
            <p class="lb2-note">{{ rules }}</p>
          </section>

          <section class="lb2-panel">
            <h3 class="lb2-title"><app-icon name="gear" /> {{ 'hub.matchSettings' | t | noEmoji }}</h3>
            <div class="st-row" style="--oc: #f59e0b">
              <span class="st-ico"><app-icon [name]="sizeIcon" /></span>
              <span class="st-label">{{ sizeTitle }}</span>
              <div class="choices">
                @for (s of sizes; track s.value) {
                  <button class="ch" [class.on]="size() === s.value" (click)="size.set(s.value)" [title]="s.hint">
                    {{ s.label }} <small>{{ s.hint }}</small>
                  </button>
                }
              </div>
            </div>
            <div class="st-row" style="--oc: #10b981">
              <span class="st-ico"><app-icon name="gift" /></span>
              <span class="st-label">{{ 'quests.reward' | t }}</span>
              <span class="st-fixed"><span class="itx" [innerHTML]="'hub.rewardFixed' | t  | icons"></span></span>
            </div>
          </section>
        </div>

        <footer class="pc-foot">
          <div class="count-box">
            <span class="ico"><app-icon name="friends" /></span>
            <span><small>{{ 'hub.playersCaps' | t }}</small><strong><b>{{ rivals() + 1 }}</b> / 4</strong></span>
          </div>
          <button class="go" (click)="go()" [disabled]="closed()">@if (closed()) {<span class="itx">{{ 'live.closed' | t }}</span>} @else {<span class="itx" [innerHTML]="'hub.startRace' | t  | icons"></span>}</button>
          <p class="foot-msg">{{ 'hub.pauseHint' | t }}</p>
        </footer>
      </div>
    </div>
  `,
  styleUrls: ['./setup.styles.scss'],
})
export class BotLobbyComponent {
  private router = inject(Router);
  private energy = inject(EnergyService);
  readonly auth = inject(AuthService);

  @Input() gameName = '';
  /** Drawn icon name (src/assets/icons). */
  @Input() icon = 'jigsaw';
  @Input() color = '#7c5cff';
  @Input() gradient = 'linear-gradient(135deg, #7c3aed, #4338ca)';
  /** Floating things in the background. */
  @Input() theme: 'jigsaw' | 'sudoku' | 'memory' | 'mix' = 'mix';
  /** Already translated by the parent. */
  @Input() sizeTitle = '';
  @Input() sizeIcon = 'jigsaw';
  @Input() rules = '';
  @Input() set sizeOptions(list: LobbySize[]) {
    this.sizes = list;
    if (!list.some((s) => s.value === this.size())) this.size.set(list[0]?.value ?? 0);
  }
  @Output() start = new EventEmitter<LobbyStart>();
  /** Back goes here when observed (the mode picker), otherwise to the game list. */
  @Output() back = new EventEmitter<void>();

  sizes: LobbySize[] = [];
  private live = inject(LiveService);
  /** The panel closed this game or bot matches: the lobby can't start. */
  readonly closed = computed(() => !this.live.isModeOpen('bots') || (this.theme !== 'mix' && !this.live.isGameOpen(this.theme)));
  readonly botLevels = BOT_LEVELS;
  readonly levelInfo = botLevel;
  readonly look = botLook;
  readonly size = signal(0);
  readonly rivals = signal(3);
  /** Difficulty of each bot (index = bot order). */
  readonly levels = signal<BotLevel[]>(['normal', 'normal', 'normal']);
  readonly newBotLevel = signal<BotLevel>('normal');
  /** The seed of the match, so the lobby shows the very bots you will race. */
  private readonly seed = randomSeed();
  readonly bots = computed(() => new BotRace(this.seed, 10, this.rivals()).racers);

  setLevel(i: number, level: BotLevel): void {
    const next = [...this.levels()];
    next[i] = level;
    this.levels.set(next);
  }

  addBot(): void {
    if (this.rivals() >= 3) return;
    this.setLevel(this.rivals(), this.newBotLevel());
    this.rivals.set(this.rivals() + 1);
  }

  removeBot(i: number): void {
    if (this.rivals() <= 1) return;
    const next = this.levels().filter((_, k) => k !== i);
    next.push('normal');
    this.levels.set(next);
    this.rivals.set(this.rivals() - 1);
  }

  exit(): void {
    if (this.back.observed) return this.back.emit();
    this.router.navigate(['/oyunlar']);
  }

  async go(): Promise<void> {
    if (this.closed()) return;
    if (!(await this.energy.gate(this.theme === 'mix' ? undefined : this.theme))) return;
    this.start.emit({ size: this.size(), rivals: this.rivals(), levels: this.levels().slice(0, this.rivals()), seed: this.seed });
  }
}

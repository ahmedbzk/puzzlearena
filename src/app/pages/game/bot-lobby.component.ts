import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BOT_LEVELS, BotLevel, botLevel } from '../../core/play-modes';
import { BotRace } from '../../core/race/bot-race';
import { botLook } from '../../core/race/bot-looks';
import { AuthService } from '../../core/services/auth.service';
import { EnergyService } from '../../core/services/energy.service';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { AvatarComponent } from '../../shared/avatar.component';
import { PartyBgComponent } from '../../shared/party-bg';

export interface LobbySize {
  value: number;
  /** Big text on the choice ("16", "Kolay"). */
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
  imports: [AvatarComponent, PartyBgComponent],
  template: `
    <div class="party-screen">
      <app-party-bg [accent]="color" [theme]="theme" />

      <div class="party-card compact" [style.--c]="color" [style.--g]="gradient">
        <button class="pc-back" (click)="exit()" title="Oyunlara dön">‹</button>
        <div class="mode-strip" style="border-radius: 26px 26px 0 0">
          <span class="ms-big">{{ icon }}</span>
          <span><strong>{{ gameName }}</strong><span class="txt">🤖 Botlara karşı · derecesiz, XP ve altın kazandırır</span></span>
        </div>

        <header class="pc-head">
          <div class="pc-title">
            <h2>{{ auth.user()?.username }} lobisi</h2>
            <span class="code-pill local">📴 Çevrimdışı lobi</span>
          </div>
        </header>

        <div class="lb2">
          <section class="lb2-panel">
            <h3 class="lb2-title">👥 Oyuncular <small>{{ rivals() + 1 }}/4</small></h3>
            <div class="pl-row me" style="--c: #7c5cff">
              <app-avatar [emoji]="auth.user()?.avatar" [frame]="auth.user()?.frame?.value" [size]="46" />
              <span class="pl-info"><b>{{ auth.user()?.username }} (sen)</b><small>👑 Seviye {{ auth.user()?.level }}</small></span>
              <span class="pl-ready">✓ Hazır</span>
            </div>
            @for (b of bots(); track b.id; let i = $index) {
              <div class="pl-row" [style.--c]="b.color" [style.animation-delay.ms]="(i + 1) * 50">
                <app-avatar [emoji]="b.avatar" [frame]="look(b.name).frame" [size]="46" />
                <span class="pl-info"><b>{{ b.name }}</b><small>🤖 Bot</small></span>
                <select class="lvl-select" [style.--lc]="levelInfo(levels()[i]).color" [value]="levels()[i]" (change)="setLevel(i, $any($event.target).value)" title="Bot zorluğu">
                  @for (l of botLevels; track l.id) {
                    <option [value]="l.id" [selected]="l.id === (levels()[i])">{{ l.icon }} {{ l.name }}</option>
                  }
                </select>
                @if (rivals() > 1) {
                  <button class="pl-kick" (click)="removeBot(i)" title="Botu çıkar">✕</button>
                }
              </div>
            }
            @if (rivals() < 3) {
              <div class="pl-add">
                <span class="pl-add-label">🤖 Bot ekle</span>
                <select class="lvl-select" [style.--lc]="levelInfo(newBotLevel()).color" [value]="newBotLevel()" (change)="newBotLevel.set($any($event.target).value)" title="Eklenecek botun zorluğu">
                  @for (l of botLevels; track l.id) {
                    <option [value]="l.id" [selected]="l.id === (newBotLevel())">{{ l.icon }} {{ l.name }}</option>
                  }
                </select>
                <button class="add-go" (click)="addBot()">＋ Ekle</button>
              </div>
            }
            <p class="lb2-note">{{ rules }}</p>
          </section>

          <section class="lb2-panel">
            <h3 class="lb2-title">⚙️ Maç ayarları</h3>
            <div class="st-row" style="--oc: #f59e0b">
              <span class="st-ico">{{ sizeIcon }}</span>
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
              <span class="st-ico">🎁</span>
              <span class="st-label">Ödül</span>
              <span class="st-fixed">Derecesiz · XP ve altın (1 ⚡ enerji)</span>
            </div>
          </section>
        </div>

        <footer class="pc-foot">
          <div class="count-box">
            <span class="ico">👥</span>
            <span><small>OYUNCULAR</small><strong><b>{{ rivals() + 1 }}</b> / 4</strong></span>
          </div>
          <button class="go" (click)="go()">▶ YARIŞI BAŞLAT</button>
          <p class="foot-msg">Space ile maçı duraklatabilirsin.</p>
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
  @Input() icon = '🎮';
  @Input() color = '#7c5cff';
  @Input() gradient = 'linear-gradient(135deg, #7c3aed, #4338ca)';
  /** Floating things in the background. */
  @Input() theme: 'jigsaw' | 'sudoku' | 'memory' | 'mix' = 'mix';
  @Input() sizeTitle = 'Boyut';
  @Input() sizeIcon = '🧩';
  @Input() rules = '';
  @Input() set sizeOptions(list: LobbySize[]) {
    this.sizes = list;
    if (!list.some((s) => s.value === this.size())) this.size.set(list[0]?.value ?? 0);
  }
  @Output() start = new EventEmitter<LobbyStart>();

  sizes: LobbySize[] = [];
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
    this.router.navigate(['/oyunlar']);
  }

  async go(): Promise<void> {
    if (!(await this.energy.gate())) return;
    this.start.emit({ size: this.size(), rivals: this.rivals(), levels: this.levels().slice(0, this.rivals()), seed: this.seed });
  }
}

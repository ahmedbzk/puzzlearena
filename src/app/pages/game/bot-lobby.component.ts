import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BotRace } from '../../core/race/bot-race';
import { BOT_LEVELS, BotLevel, botLevel } from '../../core/play-modes';
import { AuthService } from '../../core/services/auth.service';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { FaceComponent } from '../../shared/faces/face.component';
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
  level: BotLevel;
  seed: number;
}

/**
 * The simple offline lobby used by Memory and Sudoku: you + 1-3 bots, one size/difficulty
 * choice and the bot difficulty, in the same look as the puzzle lobby.
 */
@Component({
  selector: 'app-bot-lobby',
  standalone: true,
  imports: [FaceComponent, PartyBgComponent],
  template: `
    <div class="party-screen">
      <app-party-bg [accent]="color" />
      <button class="pc-back" (click)="exit()" title="Oyunlara dön">‹</button>

      <div class="party-card" [style.--c]="color" [style.--g]="gradient">
        <div class="mode-strip" style="border-radius: 30px 30px 0 0">
          <span class="ms-big">{{ icon }}</span>
          <span><strong>{{ gameName }}</strong><span class="txt">🤖 Botlara karşı · derecesiz, XP ve altın kazandırır</span></span>
        </div>

        <header class="pc-head">
          <div class="pc-title">
            <h2>{{ auth.user()?.username }} lobisi</h2>
            <span class="code-pill local">📴 Çevrimdışı lobi</span>
          </div>
        </header>

        <section class="pc-seats">
          <div class="seat filled me" style="--c: #7c5cff">
            <span class="seat-ready">✓</span>
            <span class="seat-avatar"><app-face [value]="auth.user()?.avatar" /></span>
            <span class="seat-name">{{ auth.user()?.username }}</span>
            <span class="seat-sub">👑 Sen · Seviye {{ auth.user()?.level }}</span>
          </div>
          @for (b of bots(); track b.id; let i = $index) {
            <div class="seat filled" [style.--c]="b.color" [style.animation-delay.ms]="(i + 1) * 60">
              @if (rivals() > 1) {
                <button class="seat-kick" (click)="rivals.set(rivals() - 1)" title="Botu çıkar">✕</button>
              }
              <span class="seat-ready">✓</span>
              <span class="seat-avatar"><app-face [value]="b.avatar" /></span>
              <span class="seat-name">{{ b.name }}</span>
              <button class="lvl-chip click" [style.--lc]="lvl().color" (click)="cycleLevel()" title="Zorluğu değiştir">🤖 {{ lvl().icon }} {{ lvl().name }}</button>
            </div>
          }
          @if (rivals() < 3) {
            <div class="seat empty">
              <div class="seat-add"><button (click)="rivals.set(rivals() + 1)">＋🤖 {{ lvl().name }} bot</button></div>
            </div>
          }
        </section>
        <p class="pc-note">{{ rules }}</p>

        <h3 class="pc-settings-title">⚙️ Maç ayarları</h3>
        <section class="pc-settings">
          <div class="opt" style="--oc: #3b82f6">
            <span class="opt-icon">👥</span>
            <div class="opt-body">
              <span class="opt-label">Oyuncu sayısı</span>
              <div class="choices">
                @for (n of [2, 3, 4]; track n) {
                  <button class="ch" [class.on]="rivals() + 1 === n" (click)="rivals.set(n - 1)">{{ n }}</button>
                }
              </div>
            </div>
          </div>

          <div class="opt" style="--oc: #f59e0b">
            <span class="opt-icon">{{ sizeIcon }}</span>
            <div class="opt-body">
              <span class="opt-label">{{ sizeTitle }}</span>
              <div class="choices">
                @for (s of sizes; track s.value) {
                  <button class="ch" [class.on]="size() === s.value" (click)="size.set(s.value)" [title]="s.hint">
                    {{ s.label }} <small>{{ s.hint }}</small>
                  </button>
                }
              </div>
            </div>
          </div>

          <div class="opt wide" style="--oc: #10b981">
            <span class="opt-icon">🤖</span>
            <div class="opt-body">
              <span class="opt-label">Bot zorluğu <small>tüm botlar</small></span>
              <div class="choices">
                @for (l of levels; track l.id) {
                  <button class="ch" [class.on]="level() === l.id" [style.--cc]="l.color" (click)="level.set(l.id)">{{ l.icon }} {{ l.name }}</button>
                }
              </div>
            </div>
          </div>
        </section>

        <footer class="pc-foot">
          <div class="count-box">
            <span class="ico">👥</span>
            <span><small>OYUNCULAR</small><strong><b>{{ rivals() + 1 }}</b> / {{ rivals() + 1 }}</strong></span>
          </div>
          <button class="go" (click)="go()">▶ YARIŞI BAŞLAT</button>
          <p class="foot-msg">🎁 Bot maçları derecesiz: XP ve altın kazanırsın.</p>
        </footer>
      </div>
    </div>
  `,
  styleUrls: ['./setup.styles.scss'],
})
export class BotLobbyComponent {
  private router = inject(Router);
  readonly auth = inject(AuthService);

  @Input() gameName = '';
  @Input() icon = '🎮';
  @Input() color = '#7c5cff';
  @Input() gradient = 'linear-gradient(135deg, #7c3aed, #4338ca)';
  @Input() sizeTitle = 'Boyut';
  @Input() sizeIcon = '🧩';
  @Input() rules = '';
  @Input() set sizeOptions(list: LobbySize[]) {
    this.sizes = list;
    if (!list.some((s) => s.value === this.size())) this.size.set(list[0]?.value ?? 0);
  }
  @Output() start = new EventEmitter<LobbyStart>();

  sizes: LobbySize[] = [];
  readonly levels = BOT_LEVELS;
  readonly size = signal(0);
  readonly rivals = signal(3);
  readonly level = signal<BotLevel>('normal');
  readonly lvl = computed(() => botLevel(this.level()));
  /** The seed of the match, so the lobby shows the very bots you will race. */
  private readonly seed = randomSeed();
  readonly bots = computed(() => new BotRace(this.seed, 10, this.rivals()).racers);

  cycleLevel(): void {
    const i = BOT_LEVELS.findIndex((l) => l.id === this.level());
    this.level.set(BOT_LEVELS[(i + 1) % BOT_LEVELS.length].id);
  }

  exit(): void {
    this.router.navigate(['/oyunlar']);
  }

  go(): void {
    this.start.emit({ size: this.size(), rivals: this.rivals(), level: this.level(), seed: this.seed });
  }
}

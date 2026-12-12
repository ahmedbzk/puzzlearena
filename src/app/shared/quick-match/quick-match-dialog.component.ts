import { Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, GameId, QuickPrefs } from '../../core/api/api.service';
import { GAMES, SelectedGameService } from '../../core/games';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { LiveService } from '../../core/live/live.service';
import { OnlineGame, pieceOptions } from '../../core/play-modes';
import { sizeLabel } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { EnergyService } from '../../core/services/energy.service';
import { GameIconComponent } from '../game-icon.component';

const DEFAULT_SIZE: Record<OnlineGame, number> = { jigsaw: 48, sudoku: 35, memory: 16 };

/**
 * "Hızlı Oyun" from the games screen, without picking a game first. The player ticks the
 * games they want: with several, "Maç Bul" searches all of them at once (each with its own
 * saved mode and size); with one, it asks Normal / Dereceli and the size first. The choices
 * are saved on the account, so next time the same list is ticked and ready.
 */
@Component({
  selector: 'app-quick-match-dialog',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe],
  template: `
    <div class="qp-backdrop" (click)="closed.emit()">
      <div class="qp-box" (click)="$event.stopPropagation()">
        <button class="qp-close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <div class="qp-steps">
          @for (s of [0, 1, 2]; track s) {
            <i [class.on]="step() >= s"></i>
          }
        </div>
        @if (step() === 0) {
          <h3><app-icon name="quickplay" /> {{ 'quick.pickGames' | t }}</h3>
          <p class="qp-lead">{{ 'quick.pickGamesSub' | t }}</p>
          <div class="qp-games">
            @for (g of games; track g.id) {
              <button class="qp-game" [class.on]="picked().includes(g.id)" [style.--g]="g.gradient" [disabled]="!open(g.id)" (click)="toggle(g.id)" [attr.aria-pressed]="picked().includes(g.id)">
                <span class="qp-tick">@if (picked().includes(g.id)) {✓}</span>
                <span class="qp-icon"><app-icon [name]="g.id" /></span>
                <b>{{ 'game.' + g.id + '.name' | t }}</b>
                @if (picked().includes(g.id)) {
                  <small class="qp-cfg" [class.ranked]="cfgOf(g.id).ranked">{{ cfgText(g.id) }}</small>
                } @else if (auth.user()?.games?.[g.id]) {
                  <small>{{ auth.user()?.games?.[g.id]?.rating }}</small>
                }
              </button>
            }
          </div>
          @if (picked().length > 1) {
            <div class="qp-list">
              @for (id of picked(); track id) {
                <button class="qp-row" (click)="edit(id)" [title]="'quick.editCfg' | t">
                  <app-icon [name]="id" /> <b>{{ 'game.' + id + '.short' | t }}</b>
                  <span [class.ranked]="cfgOf(id).ranked">{{ cfgText(id) }}</span>
                  <i class="qp-gear"><app-icon name="gear" /></i>
                </button>
              }
            </div>
          }
          <div class="qp-foot">
            <span class="qp-count">{{ picked().length ? ('quick.selected' | t: { n: picked().length }) : ('quick.pickOne' | t) }}</span>
            @if (picked().length > 1) {
              <button class="qp-go" (click)="findMany()">{{ 'hub.findMatch' | t }}</button>
            } @else {
              <button class="qp-go" [disabled]="!picked().length" (click)="next()">{{ 'quick.next' | t }} <app-icon name="arrow-right" /></button>
            }
          </div>
        } @else if (step() === 1) {
          <span class="qp-game-chip"><app-icon [name]="game()" /> {{ 'game.' + game() + '.name' | t }}</span>
          <h3>{{ 'hub.quickPick' | t }}</h3>
          <div class="qp-cards">
            <button class="qp-card normal" [class.on]="!ranked()" [disabled]="!live.isModeOpen('quick')" (click)="pickRanked(false)">
              <span class="qp-icon"><app-icon name="flag-world" /></span>
              <b>{{ 'hub.quickNormal' | t }}</b>
              <small>{{ 'hub.quickNormalSub' | t }}</small>
            </button>
            <button class="qp-card ranked" [class.on]="ranked()" [class.locked]="rankedLocked() || !live.isModeOpen('ranked')" (click)="pickRanked(true)">
              <span class="qp-icon"><app-icon [name]="rankedLocked() ? 'lock' : 'trophy'" /></span>
              <b>{{ 'hub.quickRanked' | t }}</b>
              <small>{{ rankedLocked() ? ('hub.quickRankedLocked' | t: { played: played(), required: required() }) : ('hub.quickRankedSub' | t) }}</small>
              @if (rankedLocked()) {
                <span class="qp-bar"><i [style.width.%]="(played() / required()) * 100"></i></span>
              }
            </button>
          </div>
          <div class="qp-foot">
            <button class="qp-back" (click)="step.set(0)"><app-icon name="arrow-left" /> {{ 'hub.quickBack' | t }}</button>
            <span></span>
          </div>
        } @else {
          <span class="qp-mode" [class.ranked]="ranked()"><app-icon [name]="ranked() ? 'trophy' : 'flag-world'" /> {{ 'game.' + game() + '.short' | t }} · {{ (ranked() ? 'hub.quickRanked' : 'hub.quickNormal') | t }}</span>
          <h3>{{ sizeQuestion() }}</h3>
          <div class="qp-sizes">
            @for (s of sizes(); track s.pieces) {
              <button class="qp-size" [class.on]="size() === s.pieces" (click)="size.set(s.pieces)">
                @if (game() !== 'sudoku') {<b>{{ s.pieces }}</b>}
                <span>{{ game() === 'jigsaw' ? ('hub.piecesWord' | t) : s.name }}</span>
                <small>{{ s.hint }}</small>
              </button>
            }
          </div>
          @if (game() === 'jigsaw') {
            <p class="qp-note"><app-icon name="jigsaw" /> {{ 'hub.quickPicNote' | t }}</p>
          }
          <div class="qp-foot">
            <button class="qp-back" (click)="step.set(1)"><app-icon name="arrow-left" /> {{ 'hub.quickBack' | t }}</button>
            @if (editing()) {
              <button class="qp-go" (click)="saveEdit()">{{ 'quick.done' | t }}</button>
            } @else {
              <button class="qp-go" (click)="find()">{{ 'hub.findMatch' | t }}</button>
            }
          </div>
        }
      </div>
    </div>
  `,
  styleUrl: './quick-match-dialog.component.scss',
})
export class QuickMatchDialogComponent {
  @Output() closed = new EventEmitter<void>();
  readonly auth = inject(AuthService);
  readonly live = inject(LiveService);
  private router = inject(Router);
  private energy = inject(EnergyService);
  private selected = inject(SelectedGameService);
  private api = inject(ApiService);

  readonly games = GAMES.filter((g) => g.available);
  readonly step = signal<0 | 1 | 2>(0);
  /** Games ticked for the search, in tap order. */
  readonly picked = signal<OnlineGame[]>([]);
  /** Each game's mode and size (saved ones, or the defaults). */
  readonly cfg = signal<Partial<Record<OnlineGame, { ranked: boolean; size: number }>>>({});
  /** Several games ticked: the settings screen edits this game's line and comes back. */
  readonly editing = signal(false);
  readonly game = signal<OnlineGame>((this.selected.game().id as OnlineGame) ?? 'jigsaw');
  readonly ranked = signal(false);
  readonly size = signal(48);
  readonly sizes = computed(() => pieceOptions(this.ranked() ? 'ranked' : 'quick', this.game()));
  private info = computed(() => this.auth.user()?.games[this.game()]);
  readonly rankedLocked = computed(() => !this.info()?.rankedUnlocked);
  readonly played = computed(() => this.info()?.unrankedPlayed ?? 0);
  readonly required = computed(() => this.info()?.unrankedRequired ?? 3);
  readonly sizeQuestion = computed(() => translate('hub.quickSizeQ.' + this.game()));

  constructor() {
    this.api.quickPrefs().subscribe({
      next: (p) => {
        this.cfg.set(p.cfg as Partial<Record<OnlineGame, { ranked: boolean; size: number }>>);
        // Before the first answer the player may already have ticked something: keep that.
        if (!this.picked().length) this.picked.set((p.games as OnlineGame[]).filter((g) => this.games.some((x) => x.id === g) && this.open(g)));
      },
      error: () => undefined,
    });
  }

  open(id: GameId): boolean {
    return this.live.isGameOpen(id);
  }

  toggle(id: GameId): void {
    if (!this.open(id)) return;
    const g = id as OnlineGame;
    this.picked.update((l) => (l.includes(g) ? l.filter((x) => x !== g) : [...l, g]));
  }

  /** The game's saved mode and size, when they can still be used; otherwise Normal + default size. */
  cfgOf(id: OnlineGame): { ranked: boolean; size: number } {
    const c = this.cfg()[id];
    const info = this.auth.user()?.games[id];
    const ranked = !!c?.ranked && !!info?.rankedUnlocked && this.live.isModeOpen('ranked');
    const sizes = pieceOptions(ranked ? 'ranked' : 'quick', id).map((s) => s.pieces);
    const want = c?.size ?? DEFAULT_SIZE[id];
    return { ranked, size: sizes.includes(want) ? want : sizes.includes(DEFAULT_SIZE[id]) ? DEFAULT_SIZE[id] : sizes[0] };
  }

  cfgText(id: OnlineGame): string {
    const c = this.cfgOf(id);
    return translate(c.ranked ? 'hub.quickRanked' : 'hub.quickNormal') + ' · ' + sizeLabel(id, c.size);
  }

  /** One game ticked: its mode and size, then the search. */
  next(): void {
    const id = this.picked()[0];
    if (!id) return;
    this.editing.set(false);
    this.openCfg(id);
  }

  /** Several ticked: change one game's line. */
  edit(id: OnlineGame): void {
    this.editing.set(true);
    this.openCfg(id);
  }

  private openCfg(id: OnlineGame): void {
    const c = this.cfgOf(id);
    this.game.set(id);
    this.ranked.set(c.ranked);
    this.size.set(c.size);
    this.step.set(1);
  }

  saveEdit(): void {
    this.remember();
    this.editing.set(false);
    this.step.set(0);
  }

  /** The current settings screen into the game's line, and everything onto the account. */
  private remember(): void {
    this.cfg.update((c) => ({ ...c, [this.game()]: { ranked: this.ranked(), size: this.size() } }));
    this.persist();
  }

  private persist(): void {
    const cfg: QuickPrefs['cfg'] = {};
    for (const g of this.games) {
      const c = this.cfg()[g.id as OnlineGame];
      if (c) cfg[g.id] = c;
    }
    this.api.saveQuickPrefs({ games: this.picked(), cfg }).subscribe({ error: () => undefined });
  }

  /** Several games: one search in every ticked game, the first match wins. */
  async findMany(): Promise<void> {
    const list = this.picked();
    if (list.length < 2) return;
    if (!(await this.energy.gate())) return;
    // Keep what was used (also the defaults of games never set up).
    this.cfg.update((c) => {
      const next = { ...c };
      for (const id of list) next[id] = this.cfgOf(id);
      return next;
    });
    this.persist();
    this.selected.select(list[0]);
    this.closed.emit();
    const multi = list.map((id) => {
      const c = this.cfgOf(id);
      return `${id}.${c.ranked ? 'ranked' : 'quick'}.${c.size}`;
    });
    void this.router.navigate(['/arena'], { queryParams: { kind: 'quick', multi: multi.join(','), variant: 'classic', players: 4 } });
  }

  pickRanked(on: boolean): void {
    if (on && (this.rankedLocked() || !this.live.isModeOpen('ranked'))) return;
    if (!on && !this.live.isModeOpen('quick')) return;
    this.ranked.set(on);
    const list = this.sizes().map((s) => s.pieces);
    const def = DEFAULT_SIZE[this.game()];
    // Keep the saved size when this mode offers it.
    const keep = this.size();
    this.size.set(list.includes(keep) ? keep : list.includes(def) ? def : list[0]);
    this.step.set(2);
  }

  async find(): Promise<void> {
    if (!(await this.energy.gate())) return;
    this.remember();
    this.selected.select(this.game());
    this.closed.emit();
    void this.router.navigate(['/arena'], {
      queryParams: { kind: this.ranked() ? 'ranked' : 'quick', game: this.game(), mode: this.size(), variant: 'classic', players: 4 },
    });
  }
}

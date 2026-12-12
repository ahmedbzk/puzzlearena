import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { RoomSettings } from '../../core/arena/arena-client.service';
import { GAMES } from '../../core/games';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { LiveService } from '../../core/live/live.service';
import { OnlineGame, modeCard } from '../../core/play-modes';
import { GameSetupService } from '../../core/services/game-setup.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { RoomSettingsFormComponent } from '../../shared/room-settings-form.component';

const DEFAULT_SIZE: Record<OnlineGame, number> = { jigsaw: 48, sudoku: 35, memory: 16 };
type RoomType = 'private' | 'teams';

/**
 * "Oda kur" on the Oyun Odaları page: 1) which game, 2) Özel Oda or Takım Maçı,
 * 3) the match settings, a room name and an optional password → the room lobby.
 */
@Component({
  selector: 'app-create-room-dialog',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, NoEmojiPipe, RoomSettingsFormComponent],
  template: `
    <div class="qp-backdrop" (click)="closed.emit()">
      <div class="qp-box cr-box" [class.wide]="step() === 2" (click)="$event.stopPropagation()">
        <button class="qp-close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <div class="qp-steps">
          @for (s of [0, 1, 2]; track s) {
            <i [class.on]="step() >= s"></i>
          }
        </div>

        @if (step() === 0) {
          <h3><app-icon name="rooms" /> {{ 'rooms.createTitle' | t }}</h3>
          <p class="qp-lead">{{ 'quick.pickGame' | t }}</p>
          <div class="qp-games">
            @for (g of games; track g.id) {
              <button class="qp-game" [class.on]="game() === g.id" [style.--g]="g.gradient" [disabled]="!live.isGameOpen(g.id)" (click)="pickGame($any(g.id))">
                <span class="qp-icon"><app-icon [name]="g.id" /></span>
                <b>{{ 'game.' + g.id + '.name' | t }}</b>
              </button>
            }
          </div>
        } @else if (step() === 1) {
          <span class="qp-game-chip"><app-icon [name]="game()" /> {{ 'game.' + game() + '.name' | t }}</span>
          <h3>{{ 'rooms.pickType' | t }}</h3>
          <div class="qp-cards">
            @for (t of types; track t) {
              <button class="qp-card cr-type" [class.teams]="t === 'teams'" [disabled]="!live.isModeOpen(t)" (click)="pickType(t)">
                <span class="qp-icon"><app-icon [name]="t === 'teams' ? 'friends' : 'key'" /></span>
                <b>{{ typeName(t) }}</b>
                <small>{{ typeText(t) }}</small>
              </button>
            }
          </div>
          <div class="qp-foot">
            <button class="qp-back" (click)="step.set(0)"><app-icon name="arrow-left" /> {{ 'hub.quickBack' | t }}</button>
            <span></span>
          </div>
        } @else {
          <span class="qp-game-chip"><app-icon [name]="game()" /> {{ 'game.' + game() + '.short' | t }} · {{ typeName(draft().party === 'teams' ? 'teams' : 'private') }}</span>
          <h3>{{ 'arena.matchSettings' | t | noEmoji }}</h3>
          <div class="cr-grid">
            <section class="cr-panel">
              <app-room-settings-form [value]="draft()" [game]="game()" [allowUpload]="game() === 'jigsaw'" [customSrc]="setup.customImageUrl()" (change)="patch($event)" (upload)="upload($event)" />
              @if (picError()) {
                <p class="cr-hint err">{{ 'hub.fileError' | t }}</p>
              }
            </section>
            <section class="cr-panel">
              <h4><app-icon name="scroll" /> {{ 'arena.roomName' | t }}</h4>
              <input class="cr-input" type="text" maxlength="24" autocomplete="off" [placeholder]="'arena.roomNamePh' | t" [value]="name()" (input)="name.set($any($event.target).value)" />
              <h4><app-icon name="lock" /> {{ 'arena.password' | t }}</h4>
              <div class="cr-toggle">
                <button [class.on]="!passOn()" (click)="passOn.set(false)"><app-icon name="friends" /> {{ 'arena.passwordNone' | t }}</button>
                <button [class.on]="passOn()" (click)="passOn.set(true)"><app-icon name="lock" /> {{ 'arena.passwordOn' | t }}</button>
              </div>
              @if (passOn()) {
                <input class="cr-input" type="text" maxlength="20" autocomplete="off" [placeholder]="'arena.passwordPh' | t" [value]="pass()" (input)="pass.set($any($event.target).value)" (keydown.enter)="create()" />
              }
              <p class="cr-hint"><app-icon name="invite" /> {{ 'arena.passwordHint' | t }}</p>
            </section>
          </div>
          <div class="qp-foot">
            <button class="qp-back" (click)="step.set(1)"><app-icon name="arrow-left" /> {{ 'hub.quickBack' | t }}</button>
            <button class="qp-go" [disabled]="passOn() && !pass().trim()" (click)="create()"><app-icon name="key" /> {{ 'arena.createRoomBtn' | t }}</button>
          </div>
        }
      </div>
    </div>
  `,
  styleUrls: ['../../shared/quick-match/quick-match-dialog.component.scss', './create-room-dialog.component.scss'],
})
export class CreateRoomDialogComponent implements OnInit {
  /** The game filtered on the rooms page: the dialog starts at its room type. */
  readonly startGame = input<string | null>(null);
  readonly closed = output<void>();

  readonly live = inject(LiveService);
  readonly setup = inject(GameSetupService);
  private router = inject(Router);

  readonly games = GAMES.filter((g) => g.available);
  readonly types: RoomType[] = ['private', 'teams'];
  readonly step = signal<0 | 1 | 2>(0);
  readonly game = signal<OnlineGame>('jigsaw');
  readonly draft = signal<RoomSettings>({ party: 'private', mode: 48, variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 });
  readonly name = signal('');
  readonly passOn = signal(false);
  readonly pass = signal('');
  readonly picError = signal(false);
  readonly teams = computed(() => this.draft().party === 'teams');

  ngOnInit(): void {
    const g = this.startGame();
    if (g === 'jigsaw' || g === 'sudoku' || g === 'memory') {
      this.game.set(g);
      this.step.set(1);
    }
  }

  typeName(t: RoomType): string {
    return modeCard(t).name;
  }

  typeText(t: RoomType): string {
    return translate(t === 'teams' ? 'arena.createTeamsSub' : 'arena.createRoomSub');
  }

  pickGame(g: OnlineGame): void {
    if (!this.live.isGameOpen(g)) return;
    this.game.set(g);
    this.step.set(1);
  }

  pickType(t: RoomType): void {
    if (!this.live.isModeOpen(t)) return;
    this.draft.set({ party: t, mode: DEFAULT_SIZE[this.game()], variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 });
    this.step.set(2);
  }

  patch(p: Partial<RoomSettings>): void {
    this.draft.update((d) => ({ ...d, ...p }));
  }

  async upload(file: File): Promise<void> {
    this.picError.set(false);
    try {
      await this.setup.loadCustomImage(file);
      this.patch({ picture: 'custom' });
    } catch {
      this.picError.set(true);
    }
  }

  create(): void {
    const pass = this.passOn() ? this.pass().trim() : '';
    if (this.passOn() && !pass) return;
    const d = this.draft();
    this.setup.roomPassword = pass || null;
    const name = this.name().trim();
    this.closed.emit();
    void this.router.navigate(['/arena'], {
      queryParams: {
        kind: 'private',
        party: d.party,
        game: this.game(),
        ...(name ? { name } : {}),
        mode: d.mode,
        variant: d.variant,
        picture: d.picture,
        sabotage: d.sabotage ? 1 : 0,
        players: d.maxPlayers,
      },
    });
  }
}

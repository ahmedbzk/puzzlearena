import { Component, ElementRef, OnInit, ViewChild, computed, effect, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { RoomSettings } from '../../core/arena/arena-client.service';
import { GAMES, SelectedGameService } from '../../core/games';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { LiveService } from '../../core/live/live.service';
import { OnlineGame } from '../../core/play-modes';
import { GameSetupService } from '../../core/services/game-setup.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { RoomSettingsFormComponent, artThumbs } from '../../shared/room-settings-form.component';

const DEFAULT_SIZE: Record<OnlineGame, number> = { jigsaw: 48, sudoku: 35, memory: 16 };

/**
 * "Oda kur" in one window: game, Özel Oda or Takım Maçı, the match settings,
 * a room name and an optional password → the room lobby.
 */
@Component({
  selector: 'app-create-room-dialog',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, NoEmojiPipe, RoomSettingsFormComponent],
  template: `
    <div class="qp-backdrop" (click)="closed.emit()">
      <div class="qp-box cr-box wide" (click)="$event.stopPropagation()">
        <button class="qp-close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h3><app-icon name="rooms" /> {{ 'rooms.createTitle' | t }}</h3>
        <div class="cr-wrap">
        <div class="cr-grid" #grid (scroll)="checkMore()">
          <section class="cr-panel">
            <app-room-settings-form
              [value]="draft()"
              [game]="game()"
              [gameChoices]="gameChoices()"
              [typeChoice]="true"
              [privateOpen]="live.isModeOpen('private')"
              [teamsOpen]="live.isModeOpen('teams')"
              [allowUpload]="game() === 'jigsaw'"
              [hidePicture]="true"
              [customSrc]="setup.customImageUrl()"
              (gamePick)="pickGame($event)"
              (change)="patch($event)"
              (upload)="upload($event)"
            />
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
            @if (game() === 'jigsaw') {
              <h4><app-icon name="picture" /> {{ 'arena.picture' | t }}</h4>
              <div class="cr-pics">
                <button class="cr-pic" [class.on]="draft().picture === 'random'" (click)="patch({ picture: 'random' })" [title]="'arena.random' | t"><app-icon name="dice" /></button>
                @for (p of pics; track p.id) {
                  <button class="cr-pic" [class.on]="draft().picture === p.id" (click)="patch({ picture: p.id })" [title]="'art.' + p.id + '.name' | t"><img [src]="p.src" alt="" /></button>
                }
                <label class="cr-pic up" [class.on]="draft().picture === 'custom'" [title]="'arena.ownPicture' | t">
                  @if (draft().picture === 'custom' && setup.customImageUrl()) {<img [src]="setup.customImageUrl()" alt="" />} @else {<app-icon name="plus" />}
                  <input type="file" accept="image/*" hidden (change)="onFile($event)" />
                </label>
              </div>
              <p class="cr-picname">{{ picName() }}</p>
              @if (picError()) {<p class="cr-hint err">{{ 'hub.fileError' | t }}</p>}
            }
          </section>
        </div>
        @if (more()) {
          <button class="cr-more" (click)="scrollMore()" [title]="'rooms.more' | t" [attr.aria-label]="'rooms.more' | t"><app-icon name="arrow-left" /></button>
        }
        </div>
        <div class="qp-foot">
          <span></span>
          <button class="qp-go" [disabled]="(passOn() && !pass().trim()) || !live.isModeOpen(draft().party)" (click)="create()"><app-icon name="key" /> {{ 'arena.createRoomBtn' | t }}</button>
        </div>
      </div>
    </div>
  `,
  styleUrls: ['../../shared/quick-match/quick-match-dialog.component.scss', './create-room-dialog.component.scss'],
})
export class CreateRoomDialogComponent implements OnInit {
  /** The game picked where the dialog was opened (rooms filter, OYNA): it starts on that game. */
  readonly startGame = input<string | null>(null);
  readonly closed = output<void>();

  readonly live = inject(LiveService);
  readonly setup = inject(GameSetupService);
  private router = inject(Router);
  private selected = inject(SelectedGameService);

  readonly games = GAMES.filter((g) => g.available);
  readonly gameChoices = computed(() => this.games.map((g) => ({ id: g.id as OnlineGame, name: translate('game.' + g.id + '.short'), open: this.live.isGameOpen(g.id) })));
  readonly game = signal<OnlineGame>('jigsaw');
  readonly draft = signal<RoomSettings>({ party: 'private', mode: 48, variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 });
  readonly name = signal('');
  readonly passOn = signal(false);
  readonly pass = signal('');
  readonly picError = signal(false);
  readonly pics = artThumbs();
  readonly picName = computed(() => {
    const p = this.draft().picture;
    return p === 'random' ? translate('arena.random') : p === 'custom' ? translate('arena.ownPicture') : translate('art.' + p + '.name');
  });
  /** More settings below the fold: a bouncing ▼ says so. */
  readonly more = signal(false);
  @ViewChild('grid') grid?: ElementRef<HTMLElement>;

  constructor() {
    // Re-check after every change of what the window shows (game, type, password row).
    effect(() => {
      this.draft();
      this.game();
      this.passOn();
      setTimeout(() => this.checkMore(), 60);
    });
  }

  checkMore(): void {
    const el = this.grid?.nativeElement;
    this.more.set(!!el && el.scrollHeight - el.clientHeight - el.scrollTop > 12);
  }

  scrollMore(): void {
    const el = this.grid?.nativeElement;
    el?.scrollBy({ top: el.clientHeight * 0.7, behavior: 'smooth' });
  }

  onFile(e: Event): void {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (file) void this.upload(file);
  }

  ngOnInit(): void {
    const g = (this.startGame() ?? this.selected.game().id) as OnlineGame;
    const open = this.games.filter((x) => this.live.isGameOpen(x.id)).map((x) => x.id as OnlineGame);
    this.pickGame(open.includes(g) ? g : (open[0] ?? 'jigsaw'));
    if (!this.live.isModeOpen('private') && this.live.isModeOpen('teams')) this.patch({ party: 'teams' });
  }

  /** Another game: its own default size; pictures and sabotage are puzzle-only. */
  pickGame(g: OnlineGame): void {
    if (!this.live.isGameOpen(g)) return;
    this.game.set(g);
    this.draft.update((d) => ({ ...d, mode: DEFAULT_SIZE[g], variant: 'classic', picture: 'random', sabotage: false }));
  }

  /** A type change resets the match size (Takım Maçı is always 4). */
  patch(p: Partial<RoomSettings>): void {
    if (p.party && p.party !== this.draft().party) {
      this.draft.update((d) => ({ ...d, party: p.party!, maxPlayers: 4, sabotage: false }));
      return;
    }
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
    if (!this.live.isModeOpen(d.party)) return;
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

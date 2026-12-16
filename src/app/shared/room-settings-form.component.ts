import { Component, computed, input, output } from '@angular/core';
import type { RoomSettings } from '../core/arena/arena-client.service';
import { ART_THEMES, createArtCanvas } from '../core/art/procedural-art';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { OnlineGame, PLAYER_OPTIONS, PlayMode, pieceOptions } from '../core/play-modes';
import { GameIconComponent } from './game-icon.component';
import { IconsPipe } from './icons.pipe';

/** Thumbnails are drawn once for the whole app. */
let THUMBS: { id: string; src: string }[] | null = null;
export function artThumbs(): { id: string; src: string }[] {
  THUMBS ??= ART_THEMES.map((t) => ({ id: t.id, src: createArtCanvas(200, 150, t.id, 7).toDataURL('image/jpeg', 0.8) }));
  return THUMBS;
}

/**
 * The match settings of an online room, as big chunky rows.
 * Used before a private room is made and by the host in the lobby; it only emits patches.
 */
@Component({
  selector: 'app-room-settings-form',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent, IconsPipe],
  template: `
    @if (gameChoices().length) {
      <div class="row" style="--oc: #22c55e">
        <span class="ico"><app-icon [name]="game()" /></span>
        <span class="label">{{ 'mscreen.game' | t }}</span>
        <div class="choices">
          @for (g of gameChoices(); track g.id) {
            <button class="ch" [class.on]="game() === g.id" [disabled]="disabled() || !g.open" (click)="gamePick.emit(g.id)"><app-icon [name]="g.id" /> {{ g.name }}</button>
          }
        </div>
      </div>
    }
    @if (typeChoice()) {
      <div class="row" style="--oc: #ec4899">
        <span class="ico"><app-icon [name]="value().party === 'teams' ? 'friends' : 'key'" /></span>
        <span class="label">{{ 'rooms.roomType' | t }} <small>{{ (value().party === 'teams' ? 'rooms.teamsShort' : 'rooms.privateShort') | t }}</small></span>
        <div class="choices">
          <button class="ch" [class.on]="value().party !== 'teams'" [disabled]="disabled() || !privateOpen()" (click)="change.emit({ party: 'private' })"><app-icon name="key" /> {{ 'arena.kind.private' | t }}</button>
          <button class="ch" [class.on]="value().party === 'teams'" [disabled]="disabled() || !teamsOpen()" (click)="change.emit({ party: 'teams' })"><app-icon name="friends" /> {{ 'arena.kind.teams' | t }}</button>
        </div>
      </div>
    }
    @if (players().length > 1) {
      <div class="row" style="--oc: #3b82f6">
        <span class="ico"><app-icon name="friends" /></span>
        <span class="label">{{ 'arena.playerCount' | t }}</span>
        <div class="choices">
          @for (n of players(); track n) {
            <button class="ch" [class.on]="value().maxPlayers === n" [disabled]="disabled() || n < minPlayers()" (click)="change.emit({ maxPlayers: n })">{{ n }}</button>
          }
        </div>
      </div>
    }
    @if (pieces().length) {
      <div class="row" style="--oc: #f59e0b">
        <span class="ico"><app-icon [name]="game()" /></span>
        <span class="label">{{ sizeKey() | t }} @if (value().party === 'royale') {<small>{{ 'arena.finalRoundSize' | t }}</small>}</span>
        <div class="choices">
          @for (m of pieces(); track m.pieces) {
            <button class="ch" [class.on]="value().mode === m.pieces" [disabled]="disabled()" (click)="change.emit({ mode: m.pieces })" [title]="m.hint">
              @if (game() === 'sudoku') { {{ m.name }} } @else { {{ m.pieces }} <small>{{ m.name }}</small> }
            </button>
          }
        </div>
      </div>
    }
    @if (game() === 'jigsaw') {
    <div class="row" style="--oc: #8b5cf6">
      <span class="ico"><app-icon name="scroll" /></span>
      <span class="label">{{ 'arena.rules' | t }}</span>
      <div class="choices">
        <button class="ch" [class.on]="value().variant === 'classic'" [disabled]="disabled()" (click)="change.emit({ variant: 'classic' })"><app-icon name="jigsaw" /> {{ 'arena.classic' | t }}</button>
        <button class="ch" [class.on]="value().variant === 'rotate'" [disabled]="disabled()" (click)="change.emit({ variant: 'rotate' })" [title]="'arena.rotatingHint' | t"><span class="itx" [innerHTML]="'arena.rotatingShort' | t | icons"></span></button>
      </div>
    </div>
    }
    @if (value().party === 'private' && game() === 'jigsaw') {
      <div class="row" style="--oc: #ef4444">
        <span class="ico"><app-icon name="swords" /></span>
        <span class="label">{{ 'arena.sabotage' | t }} <small>{{ 'arena.sabotageList' | t }}</small></span>
        <div class="choices">
          <button class="ch" [class.on]="!value().sabotage" [disabled]="disabled()" (click)="change.emit({ sabotage: false })">{{ 'arena.off' | t }}</button>
          <button class="ch" [class.on]="value().sabotage" [disabled]="disabled()" (click)="change.emit({ sabotage: true })"><span class="itx" [innerHTML]="'arena.on' | t | icons"></span></button>
        </div>
      </div>
      @if (!hidePicture()) {
      <div class="row tall" style="--oc: #ec4899">
        <span class="ico"><app-icon name="picture" /></span>
        <span class="label">{{ 'arena.picture' | t }}</span>
        <div class="choices pics">
          <button class="ch pic" [class.on]="value().picture === 'random'" [disabled]="disabled()" (click)="change.emit({ picture: 'random' })" [title]="'arena.random' | t"><app-icon name="dice" /></button>
          @for (t of pics; track t.id) {
            <button class="ch pic" [class.on]="value().picture === t.id" [disabled]="disabled()" (click)="change.emit({ picture: t.id })" [title]="'art.' + t.id + '.name' | t">
              <img [src]="t.src" [alt]="'art.' + t.id + '.name' | t" />
            </button>
          }
          @if (allowUpload()) {
            <label class="ch pic up" [class.on]="value().picture === 'custom'" [class.off]="disabled()" [title]="'arena.ownPicture' | t">
              @if (value().picture === 'custom' && customSrc()) {
                <img [src]="customSrc()" [alt]="'arena.ownPicture' | t" />
              } @else {
                <app-icon name="picture" /><b><app-icon name="plus" /></b>
              }
              <input type="file" accept="image/*" hidden [disabled]="disabled()" (change)="onFile($event)" />
            </label>
          }
        </div>
      </div>
      @if (allowUpload()) {
        <p class="note">{{ 'arena.ownPictureNote' | t }}</p>
      }
      }
    }
  `,
  styles: [
    `
      :host { display: flex; flex-direction: column; gap: 8px; }
      .row {
        --oc: #7c5cff;
        display: grid;
        grid-template-columns: 44px 120px minmax(0, 1fr);
        align-items: center;
        gap: 12px;
        padding: 10px 12px;
        border-radius: 18px;
        border: 2px solid rgba(255, 255, 255, 0.07);
        border-bottom-width: 4px;
        background: rgba(255, 255, 255, 0.05);
        &.tall { align-items: start; .ico, .label { margin-top: 4px; } }
      }
      .ico {
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        border-radius: 14px;
        font-size: 24px;
        background: linear-gradient(160deg, color-mix(in srgb, var(--oc) 85%, #fff 15%), color-mix(in srgb, var(--oc) 70%, #000 30%));
        box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.2);
      }
      .label { font-size: 15px; font-weight: 900; line-height: 1.15; small { display: block; font-size: 11px; font-weight: 700; color: rgba(255, 255, 255, 0.55); } }
      .choices { display: flex; flex-wrap: wrap; gap: 6px; }
      .ch {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 38px;
        padding: 0 13px;
        border: none;
        border-radius: 12px;
        font: inherit;
        font-size: 14px;
        font-weight: 900;
        color: #fff;
        background: rgba(255, 255, 255, 0.1);
        box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.2);
        cursor: pointer;
        transition: transform 0.12s, background 0.15s;
        small { font-size: 11px; font-weight: 700; opacity: 0.75; }
        &:not(:disabled):hover { transform: translateY(-2px); background: rgba(255, 255, 255, 0.16); }
        &.on { background: linear-gradient(180deg, color-mix(in srgb, var(--oc) 80%, #fff 20%), var(--oc)); box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.25), 0 6px 14px color-mix(in srgb, var(--oc) 45%, transparent); }
        &:disabled { cursor: default; }
        &:disabled:not(.on) { opacity: 0.5; }
      }
      .pics { gap: 6px; }
      .ch.pic {
        width: 66px;
        height: 46px;
        padding: 0;
        justify-content: center;
        overflow: hidden;
        font-size: 24px;
        img { width: 100%; height: 100%; object-fit: cover; }
        &.on { outline: 3px solid #fde047; outline-offset: -3px; }
      }
      .ch.up { position: relative; cursor: pointer; border-style: dashed; b { position: absolute; right: 6px; bottom: 2px; font-size: 16px; } &.off { pointer-events: none; opacity: 0.5; } }
      .note { margin: -4px 0 0; font-size: 11.5px; font-weight: 700; color: rgba(255, 255, 255, 0.55); }
      @container app (max-width: 700px) {
        .row { grid-template-columns: 40px 1fr; .choices { grid-column: 1 / -1; } }
      }
    `,
  ],
})
export class RoomSettingsFormComponent {
  readonly value = input.required<RoomSettings>();
  readonly disabled = input(false);
  /** The smallest match size still allowed (who is already in the room). */
  readonly minPlayers = input(1);
  /** Puzzle has rules, sabotage and pictures; sudoku and memory only sizes. */
  readonly game = input<OnlineGame>('jigsaw');
  /** Before the room exists: pick the game in the form itself. */
  readonly gameChoices = input<{ id: OnlineGame; name: string; open: boolean }[]>([]);
  readonly gamePick = output<OnlineGame>();
  /** Before the room exists: Özel Oda or Takım Maçı. */
  readonly typeChoice = input(false);
  readonly privateOpen = input(true);
  readonly teamsOpen = input(true);
  /** Private puzzle rooms: the host may upload an own picture. */
  readonly allowUpload = input(false);
  /** The parent shows the picture choice itself (the Oda Kur window, in its side panel). */
  readonly hidePicture = input(false);
  /** Preview of the uploaded picture. */
  readonly customSrc = input<string | null>(null);
  readonly upload = output<File>();

  onFile(e: Event): void {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (file) this.upload.emit(file);
  }
  readonly sizeKey = computed(() => (this.game() === 'sudoku' ? 'hub.difficulty' : this.game() === 'memory' ? 'hub.deck' : 'arena.pieceCount'));
  readonly change = output<Partial<RoomSettings>>();
  readonly players = computed(() => PLAYER_OPTIONS[this.value().party as PlayMode] ?? []);
  readonly pieces = computed(() => pieceOptions(this.value().party as PlayMode, this.game()));
  readonly pics = artThumbs();
}

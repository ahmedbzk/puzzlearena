import { Component, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService } from '../core/api/api.service';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { IconsPipe } from './icons.pipe';
import { FaceComponent } from './faces/face.component';

const COOLDOWN_MS = 2500;

/**
 * In-match emote button: one card; clicking it opens a picker with the player's
 * emotes (free ones + those bought in the market). A short cooldown follows each send.
 */
@Component({
  selector: 'app-emote-bar',
  standalone: true,
  imports: [TranslatePipe, FaceComponent, IconsPipe],
  template: `
    @if (inline) {
      <div class="row">
        @for (e of emotes().slice(0, 7); track e) {
          <button class="one" (click)="send(e)" [disabled]="cooling()" [title]="(cooling() ? 'emote.wait' : 'emote.send') | t"><app-face [value]="e" /></button>
        }
        @if (emotes().length > 7) {
          <button class="one more" (click)="open.set(!open())" [title]="'arena.sendEmote' | t">⋯</button>
        }
      </div>
    }
    @if (open()) {
      <div class="backdrop" (click)="open.set(false)"></div>
      <div class="picker">
        <div class="grid">
          @for (e of emotes(); track e) {
            <button (click)="send(e)" [disabled]="cooling()" [title]="(cooling() ? 'emote.wait' : 'emote.send') | t"><app-face [value]="e" /></button>
          }
        </div>
        <small><span class="itx" [innerHTML]="'arena.emoteShop' | t  | icons"></span></small>
      </div>
    }
    @if (!inline) {
    <button class="card" [class.open]="open()" [class.cooling]="cooling()" (click)="open.set(!open())" [title]="'arena.sendEmote' | t">
      <span class="face"><app-face [value]="last()" /></span>
      <span class="label">{{ 'arena.emote' | t }}</span>
      @if (cooling()) {
        <span class="ring"></span>
      }
    </button>
    }
  `,
  styles: [
    `
      :host { display: block; position: relative; }
      .row { display: flex; gap: 6px; }
      .one {
        flex: 1;
        min-width: 0;
        height: 44px;
        display: grid;
        place-items: center;
        border: none;
        border-radius: 12px;
        background: #1b2250;
        font-size: 28px;
        line-height: 1;
        cursor: pointer;
        &:hover:not(:disabled) { background: #26306a; transform: translateY(-2px); }
        &:disabled { opacity: 0.45; cursor: default; }
        &.more { font-size: 20px; font-weight: 900; color: #fff; }
      }
      .card {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        height: 52px;
        padding: 0 16px 0 10px;
        border: 2px solid rgba(255, 255, 255, 0.14);
        border-radius: 18px;
        color: #fff;
        background: rgba(14, 19, 44, 0.82);
        backdrop-filter: blur(12px);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
        cursor: pointer;
        overflow: hidden;
        transition: transform 0.12s, border-color 0.15s;
        .face { font-size: 28px; line-height: 1; }
        .label { font-size: 13px; font-weight: 800; letter-spacing: 0.5px; }
        &:hover { transform: translateY(-2px); border-color: rgba(255, 255, 255, 0.3); }
        &.open { border-color: #facc15; }
        &.cooling .face { opacity: 0.5; }
      }
      .ring {
        position: absolute;
        left: 0;
        bottom: 0;
        height: 3px;
        width: 100%;
        background: #facc15;
        transform-origin: left;
        animation: cool ${COOLDOWN_MS}ms linear forwards;
      }
      .backdrop { position: fixed; inset: 0; z-index: 0; }
      .picker {
        position: absolute;
        left: 0;
        bottom: 62px;
        z-index: 1;
        padding: 10px;
        border-radius: 18px;
        background: rgba(14, 19, 44, 0.95);
        border: 2px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5);
        animation: up 0.18s cubic-bezier(0.2, 1.4, 0.4, 1);
        transform-origin: bottom left;
        small { display: block; margin-top: 8px; font-size: 11px; color: rgba(255, 255, 255, 0.5); text-align: center; }
      }
      .grid { display: grid; grid-template-columns: repeat(4, 48px); gap: 6px; }
      .grid button {
        width: 48px;
        height: 48px;
        border: none;
        border-radius: 14px;
        font-size: 26px;
        background: rgba(255, 255, 255, 0.07);
        cursor: pointer;
        transition: transform 0.12s, background 0.15s;
        &:hover:not(:disabled) { transform: scale(1.15); background: rgba(255, 255, 255, 0.16); }
        &:disabled { opacity: 0.4; cursor: default; }
      }
      @keyframes cool { from { transform: scaleX(1); } to { transform: scaleX(0); } }
      @keyframes up { from { opacity: 0; transform: translateY(8px) scale(0.9); } }
    `,
  ],
})
export class EmoteBarComponent implements OnInit, OnDestroy {
  @Output() sent = new EventEmitter<string>();
  /** A row of emote buttons (room lobby chat) instead of the single in-match card. */
  @Input() inline = false;
  private api = inject(ApiService);

  readonly emotes = signal<string[]>(['👍', '😄']);
  readonly open = signal(false);
  readonly cooling = signal(false);
  /** The card shows the last emote sent. */
  readonly last = signal('😊');
  private cooldown?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    this.api.shop().subscribe({
      next: (items) => {
        const owned = items.filter((i) => i.type === 'emote' && i.owned).map((i) => i.value);
        if (owned.length) this.emotes.set(owned.slice(0, 16));
      },
    });
  }

  send(emoji: string): void {
    if (this.cooling()) return;
    this.sent.emit(emoji);
    this.last.set(emoji);
    this.open.set(false);
    this.cooling.set(true);
    this.cooldown = setTimeout(() => this.cooling.set(false), COOLDOWN_MS);
  }

  @HostListener('window:keydown.escape')
  onEsc(): void {
    this.open.set(false);
  }

  ngOnDestroy(): void {
    clearTimeout(this.cooldown);
  }
}

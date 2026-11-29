import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService } from '../core/api/api.service';

const COOLDOWN_MS = 2500;

/** In-match row of the player's emotes (free ones + those bought in the market). */
@Component({
  selector: 'app-emote-bar',
  standalone: true,
  template: `
    <div class="bar" [class.cooling]="cooling()">
      @for (e of emotes(); track e) {
        <button (click)="send(e)" [disabled]="cooling()" [title]="cooling() ? 'Biraz bekle…' : 'Gönder'">{{ e }}</button>
      }
    </div>
  `,
  styles: [
    `
      .bar {
        display: flex;
        gap: 4px;
        padding: 6px;
        border-radius: 16px;
        background: rgba(14, 19, 44, 0.78);
        border: 1px solid rgba(255, 255, 255, 0.08);
        backdrop-filter: blur(12px);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
      }
      button {
        width: 42px;
        height: 42px;
        border: none;
        border-radius: 12px;
        font-size: 24px;
        background: rgba(255, 255, 255, 0.06);
        transition: transform 0.12s, background 0.15s;
        &:hover:not(:disabled) { transform: scale(1.15); background: rgba(255, 255, 255, 0.14); }
        &:disabled { opacity: 0.4; cursor: default; }
      }
    `,
  ],
})
export class EmoteBarComponent implements OnInit {
  @Output() sent = new EventEmitter<string>();
  private api = inject(ApiService);

  readonly emotes = signal<string[]>(['👍', '😄']);
  readonly cooling = signal(false);

  ngOnInit(): void {
    this.api.shop().subscribe({
      next: (items) => {
        const owned = items.filter((i) => i.type === 'emote' && i.owned).map((i) => i.value);
        if (owned.length) this.emotes.set(owned.slice(0, 8));
      },
    });
  }

  send(emoji: string): void {
    if (this.cooling()) return;
    this.sent.emit(emoji);
    this.cooling.set(true);
    setTimeout(() => this.cooling.set(false), COOLDOWN_MS);
  }
}

import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { DECK_SIZES, DeckSize } from '../../games/memory/memory-deck';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { OpponentToggleComponent } from './opponent-toggle.component';

/** Match setup for memory cards: match type, deck size, start. */
@Component({
  selector: 'app-memory-setup',
  standalone: true,
  imports: [OpponentToggleComponent],
  template: `
    <app-opponent-toggle />

    <div class="row">
      <div class="segmented">
        <button [class.active]="!ranked()" (click)="setRanked(false)">🎯 Derecesiz</button>
        <button [class.active]="ranked()" [class.locked]="locked()" (click)="setRanked(true)">
          {{ locked() ? '🔒' : '🏆' }} Dereceli
          @if (locked() && game(); as g) {
            <span class="lock-count">{{ g.unrankedPlayed }}/{{ g.unrankedRequired }}</span>
          }
        </button>
      </div>
      <p class="explain">
        @if (ranked()) {
          Hafıza lig puanın değişir. Deste herkes için aynı karışır.
        } @else {
          Pratik maç: XP ve altın kazanırsın, lig puanın değişmez.
        }
      </p>
    </div>

    <div class="sizes">
      @for (d of sizes; track d.cards) {
        <button class="size" [class.selected]="size() === d" [class.disabled]="ranked() && !d.rankedAllowed" (click)="pick(d)">
          <span class="mini" [style.--cols]="d.cols" [style.--cell.px]="cellSize(d)">
            @for (c of cells(d); track $index) {
              <i></i>
            }
          </span>
          <strong>{{ d.cards }} kart</strong>
          <small>{{ d.name }} · {{ ranked() && !d.rankedAllowed ? 'derecelide yok' : d.hint }}</small>
        </button>
      }
    </div>

    <div class="start-bar" [class.is-ranked]="ranked()">
      <div class="summary">
        <strong>{{ size().cards }} kart · {{ ranked() ? 'Dereceli' : 'Derecesiz' }}</strong>
        <small>Sen + 3 bot · herkes aynı desteyle başlar</small>
      </div>
      <button class="start" (click)="start()" [disabled]="ranked() && (locked() || !size().rankedAllowed)">
        {{ ranked() ? 'Dereceli Maça Başla' : 'Yarışı Başlat' }} ▶
      </button>
    </div>
  `,
  styleUrls: ['./jigsaw-setup.component.scss'],
  styles: [
    `
      .sizes { flex: none; display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
      .size {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 16px 8px 12px;
        border-radius: 16px;
        border: 2px solid var(--panel-border);
        background: rgba(255, 255, 255, 0.04);
        transition: transform 0.15s, border-color 0.2s, background 0.2s;
        &:hover:not(.disabled) { transform: translateY(-3px); }
        &.selected { border-color: #34d399; background: rgba(52, 211, 153, 0.14); }
        &.disabled { opacity: 0.3; cursor: not-allowed; }
        strong { font-size: 20px; }
        small { font-size: 12px; color: var(--text-dim); }
      }
      .mini {
        display: grid;
        grid-template-columns: repeat(var(--cols), calc(var(--cell) * 0.8));
        gap: 3px;
        height: 96px;
        align-content: center;
        i {
          width: calc(var(--cell) * 0.8);
          height: var(--cell);
          border-radius: 3px;
          background: linear-gradient(135deg, #0d9488, #0891b2);
          border: 1px solid rgba(255, 255, 255, 0.25);
        }
      }
    `,
  ],
})
export class MemorySetupComponent {
  private router = inject(Router);
  private auth = inject(AuthService);

  readonly sizes = DECK_SIZES;
  readonly size = signal<DeckSize>(DECK_SIZES[0]);
  readonly ranked = signal(false);
  readonly game = computed(() => this.auth.user()?.games.memory ?? null);
  readonly locked = computed(() => !this.game()?.rankedUnlocked);

  /** Card height in the mini preview so every deck fits the same 96px box. */
  cellSize(d: DeckSize): number {
    return Math.min(16, Math.floor((90 - (d.rows - 1) * 3) / d.rows));
  }

  cells(d: DeckSize): number[] {
    return Array.from({ length: d.cards }, (_, i) => i);
  }

  setRanked(value: boolean): void {
    if (value && this.locked()) return;
    this.ranked.set(value);
    if (value && !this.size().rankedAllowed) this.size.set(DECK_SIZES[0]);
  }

  pick(d: DeckSize): void {
    if (this.ranked() && !d.rankedAllowed) return;
    this.size.set(d);
  }

  start(): void {
    this.router.navigate(['/hafiza'], {
      queryParams: { kart: this.size().cards, seed: randomSeed(), ...(this.ranked() ? { ranked: 1 } : {}) },
    });
  }
}

import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DECK_SIZES, DeckSize } from '../../games/memory/memory-deck';
import { randomSeed } from '../../games/jigsaw/core/rng';

/**
 * Memory match setup: opponents, deck size, start.
 * Bot matches are always unranked; ranked will come with online matches.
 */
@Component({
  selector: 'app-memory-setup',
  standalone: true,
  template: `
    <!-- 1. Opponents -->
    <section class="section">
      <div class="sec-head">
        <span class="num">1</span>
        <h3>Rakip türü</h3>
        <p>Kime karşı yarışacağını seç.</p>
      </div>
      <div class="opponents">
        <button class="opp selected">
          <span class="o-icon">🤖</span>
          <span class="o-text">
            <strong>Botlara Karşı · Derecesiz</strong>
            <small>Seviyene göre ayarlanan 3 bota karşı pratik maç. XP ve altın kazanırsın, lig puanın değişmez.</small>
          </span>
          <span class="check">✓</span>
        </button>
        <button class="opp" disabled title="Gerçek oyuncularla eşleşme yakında">
          <span class="soon">Yakında</span>
          <span class="o-icon">🌐</span>
          <span class="o-text">
            <strong>Online · Dereceli</strong>
            <small>Gerçek oyuncularla aynı desteyle yarış, Hafıza lig puanı kazan ya da kaybet.</small>
          </span>
          <span class="check"></span>
        </button>
      </div>
    </section>

    <!-- 2. Deck size -->
    <section class="section">
      <div class="sec-head">
        <span class="num">2</span>
        <h3>Deste boyutu</h3>
        <p>Kart arttıkça akılda tutman gereken yer artar.</p>
      </div>
      <div class="chips" style="--n: 4">
        @for (d of sizes; track d.cards) {
          <button class="chip deck" [class.selected]="size() === d" [attr.data-tier]="tierOf(d)" (click)="size.set(d)">
            <span class="mini" [style.--cols]="d.cols" [style.--cell.px]="cellSize(d)">
              @for (c of cells(d); track $index) {
                <i></i>
              }
            </span>
            <span class="big">{{ d.cards }} kart</span>
            <span class="name">{{ d.name }}</span>
            <span class="hint">{{ d.hint }}</span>
          </button>
        }
      </div>
    </section>

    <!-- 3. How it works -->
    <section class="section">
      <div class="sec-head">
        <span class="num">3</span>
        <h3>Nasıl oynanır?</h3>
        <p>İki kart aç; aynıysa açık kalır, değilse kapanır. Tüm eşleri ilk bulan kazanır.</p>
      </div>
    </section>

    <!-- Start -->
    <div class="start-bar">
      <div class="summary">
        <span>🤖 Botlara karşı</span>
        <span>🃏 {{ size().cards }} kart · {{ size().name }}</span>
      </div>
      <button class="start" (click)="start()">▶ Yarışı Başlat</button>
    </div>
  `,
  styleUrls: ['./setup.styles.scss'],
  styles: [
    `
      .deck { padding-top: 14px; }
      .mini {
        display: grid;
        grid-template-columns: repeat(var(--cols), calc(var(--cell) * 0.8));
        gap: 3px;
        height: 90px;
        align-content: center;
        margin-bottom: 4px;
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

  readonly sizes = DECK_SIZES;
  readonly size = signal<DeckSize>(DECK_SIZES[0]);

  tierOf(d: DeckSize): string {
    return ['easy', 'normal', 'hard', 'epic'][DECK_SIZES.indexOf(d)] ?? 'easy';
  }

  /** Card height in the mini preview so every deck fits the same box. */
  cellSize(d: DeckSize): number {
    return Math.min(16, Math.floor((84 - (d.rows - 1) * 3) / d.rows));
  }

  cells(d: DeckSize): number[] {
    return Array.from({ length: d.cards }, (_, i) => i);
  }

  start(): void {
    this.router.navigate(['/hafiza'], { queryParams: { kart: this.size().cards, seed: randomSeed() } });
  }
}

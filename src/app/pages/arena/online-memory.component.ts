import { AfterViewInit, Component, ElementRef, OnChanges, SimpleChanges, OnDestroy, ViewChild, inject, input, output, signal } from '@angular/core';
import { SoundService } from '../../core/services/sound.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MemoryCard, createDeck, deckSize } from '../../games/memory/memory-deck';

/** How long a wrong pair stays face up. */
const MISS_MS = 750;

/**
 * Memory board of an online match. Each turn (two cards) goes to the server as a move
 * [cardA, cardB]; the server counts the matching pairs as steps.
 */
@Component({
  selector: 'app-online-memory',
  standalone: true,
  imports: [GameIconComponent],
  template: `
    <div class="board" #board>
      <div class="grid" [style.grid-template-columns]="'repeat(' + cols() + ', ' + cardW() + 'px)'">
        @for (card of deck(); track card.index) {
          <button
            class="card"
            [class.up]="isUp(card.index)"
            [class.matched]="matched().has(card.index)"
            [style.width.px]="cardW()"
            [style.height.px]="(cardW() * 4) / 3"
            [disabled]="!active()"
            (click)="flip(card)"
          >
            <span class="inner">
              <span class="face back"><span class="logo"><app-icon name="memory" /></span></span>
              <span class="face front" [style.font-size.px]="cardW() * 0.55">{{ card.face }}</span>
            </span>
          </button>
        }
      </div>
    </div>
  `,
  styleUrl: './online-memory.component.scss',
})
export class OnlineMemoryComponent implements OnChanges, AfterViewInit, OnDestroy {
  readonly seed = input.required<number>();
  readonly mode = input.required<number>();
  readonly restore = input<[number, number][]>([]);
  readonly active = input(false);
  readonly link = output<[number, number]>();
  readonly progress = output<number>();
  readonly total = output<number>();
  readonly solved = output<void>();

  @ViewChild('board') boardRef!: ElementRef<HTMLElement>;
  private sound = inject(SoundService);
  readonly deck = signal<MemoryCard[]>([]);
  readonly cols = signal(4);
  readonly open = signal<number[]>([]);
  readonly matched = signal<Set<number>>(new Set());
  readonly cardW = signal(90);
  private rows = 4;
  private observer?: ResizeObserver;
  private missTimer?: ReturnType<typeof setTimeout>;

  ngOnChanges(ch: SimpleChanges): void {
    // Only a new board (or its saved moves) rebuilds it; turning it on/off does not.
    if (!ch['seed'] && !ch['mode'] && !ch['restore']) return;
    const deck = createDeck(this.seed(), this.mode());
    const size = deckSize(this.mode());
    this.cols.set(size.cols);
    this.rows = size.rows;
    const matched = new Set<number>();
    for (const [a, b] of this.restore()) {
      if (deck[a] && deck[b] && a !== b && deck[a].pairId === deck[b].pairId) matched.add(a).add(b);
    }
    this.deck.set(deck);
    this.matched.set(matched);
    this.open.set([]);
    // Told after this change detection pass (the parent shows them).
    const total = deck.length / 2, done = matched.size / 2;
    queueMicrotask(() => {
      this.total.emit(total);
      this.progress.emit(done);
    });
    this.fit();
  }

  ngAfterViewInit(): void {
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(this.boardRef.nativeElement);
    this.fit();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    clearTimeout(this.missTimer);
  }

  isUp(i: number): boolean {
    return this.open().includes(i) || this.matched().has(i);
  }

  flip(card: MemoryCard): void {
    if (!this.active() || this.isUp(card.index)) return;
    // A wrong pair still showing: the third click closes it at once.
    if (this.open().length >= 2) {
      clearTimeout(this.missTimer);
      this.open.set([]);
    }
    const open = [...this.open(), card.index];
    this.open.set(open);
    this.sound.pickUp();
    if (open.length < 2) return;
    const [a, b] = open;
    this.link.emit([a, b]);
    const deck = this.deck();
    if (deck[a].pairId === deck[b].pairId) {
      const next = new Set(this.matched());
      next.add(a).add(b);
      this.matched.set(next);
      this.open.set([]);
      this.sound.join();
      this.progress.emit(next.size / 2);
      if (next.size >= deck.length) this.solved.emit();
    } else {
      this.missTimer = setTimeout(() => this.open.set([]), MISS_MS);
    }
  }

  /** Largest card (3:4) that lets the whole grid fit. */
  private fit(): void {
    const el = this.boardRef?.nativeElement;
    if (!el) return;
    const gap = 10;
    const w = (el.clientWidth - gap * (this.cols() - 1)) / this.cols();
    const h = (el.clientHeight - gap * (this.rows - 1)) / this.rows;
    this.cardW.set(Math.max(34, Math.floor(Math.min(w, h * 0.75, 130) * 0.94)));
  }
}

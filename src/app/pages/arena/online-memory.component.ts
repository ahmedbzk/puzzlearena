import { AfterViewInit, Component, ElementRef, OnChanges, SimpleChanges, OnDestroy, ViewChild, inject, input, output, signal } from '@angular/core';
import { SoundService } from '../../core/services/sound.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MemoryCard, bestGrid, deckSize, faceText, hiddenDeck } from '../../games/memory/memory-deck';

/** How long a wrong pair stays face up. */
const MISS_MS = 750;

/**
 * Memory board of an online match. The deck stays on the server: each card turned up is
 * asked for with `reveal` (play:flip), which answers with its face; the server decides the
 * turn on the second card. A board being watched (or reloaded) is drawn from the pairs
 * already found, which come with their faces.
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
            [class.pending]="pending() === card.index"
            [class.matched]="matched().has(card.index)"
            [class.hint]="hintPair().includes(card.index)"
            [style.width.px]="cardW()"
            [style.height.px]="(cardW() * 4) / 3"
            [disabled]="!active()"
            (click)="flip(card)"
          >
            <span class="inner">
              <span class="face back"><span class="logo"><img src="assets/brand/logo-250.webp" alt="" draggable="false" /></span></span>
              <span class="face front" [style.font-size.px]="cardW() * 0.55">{{ isUp(card.index) ? faceText(peek()?.[card.index] ?? faces()[card.index]) : '' }}</span>
            </span>
          </button>
        }
      </div>
    </div>
  `,
  styleUrl: './online-memory.component.scss',
})
export class OnlineMemoryComponent implements OnChanges, AfterViewInit, OnDestroy {
  /** Changes with every new board (the deck itself is never sent). */
  readonly seed = input.required<number>();
  readonly mode = input.required<number>();
  /** Pairs already found: [cardA, cardB, face]. */
  readonly restore = input<[number, number, number][]>([]);
  readonly active = input(false);
  /** Every face, shown for the 2 s look before the countdown (null = face down). */
  readonly peek = input<number[] | null>(null);
  /** Idle help: a new number shows a hint (a pair already seen, else a card to turn), 0 hides it. */
  readonly hint = input(0);
  readonly hintPair = signal<number[]>([]);
  /** Faces the player has seen: the preview, then each card turned up. */
  private known: (number | null)[] = [];
  /** Asks the server for a card's face (only the player's own board has it). */
  readonly reveal = input<((card: number) => Promise<number>) | null>(null);
  readonly link = output<[number, number]>();
  readonly progress = output<number>();
  readonly total = output<number>();
  readonly solved = output<void>();

  @ViewChild('board') boardRef!: ElementRef<HTMLElement>;
  private sound = inject(SoundService);
  readonly deck = signal<MemoryCard[]>([]);
  /** Faces seen so far (null: never turned up). */
  readonly faces = signal<(number | null)[]>([]);
  readonly faceText = faceText;
  private flipping = false;
  /** Card lifting while its face is on the way (instant feedback for the tap). */
  readonly pending = signal<number | null>(null);
  /** Tap made while a face was on the way: played right after it. */
  private queued: MemoryCard | null = null;
  readonly cols = signal(4);
  readonly open = signal<number[]>([]);
  readonly matched = signal<Set<number>>(new Set());
  readonly cardW = signal(90);
  private rows = 4;
  private observer?: ResizeObserver;
  private missTimer?: ReturnType<typeof setTimeout>;

  ngOnChanges(ch: SimpleChanges): void {
    const peek = this.peek();
    if (ch['peek'] && peek) this.known = [...peek];
    if (ch['hint']) this.hintPair.set(this.hint() > 0 ? this.pickHint() : []);
    // Only a new board (or its saved moves) rebuilds it; turning it on/off does not.
    if (!ch['seed'] && !ch['mode'] && !ch['restore']) return;
    if (!ch['peek']) this.known = [];
    const deck = hiddenDeck(this.mode());
    const size = deckSize(this.mode());
    this.cols.set(size.cols);
    this.rows = size.rows;
    const matched = new Set<number>();
    const faces: (number | null)[] = deck.map(() => null);
    for (const [a, b, face] of this.restore()) {
      if (a === b || a < 0 || b < 0 || a >= deck.length || b >= deck.length) continue;
      matched.add(a).add(b);
      faces[a] = faces[b] = face;
    }
    this.deck.set(deck);
    this.faces.set(faces);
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
    return this.peek() !== null || this.open().includes(i) || this.matched().has(i);
  }

  private pickHint(): number[] {
    const matched = this.matched();
    const faces = this.faces();
    const firstAt = new Map<number, number>();
    for (let i = 0; i < this.deck().length; i++) {
      const f = this.known[i] ?? faces[i];
      if (f === null || f === undefined || matched.has(i)) continue;
      const other = firstAt.get(f);
      if (other !== undefined) return [other, i];
      firstAt.set(f, i);
    }
    const unseen = this.deck().findIndex((c) => !matched.has(c.index) && (this.known[c.index] ?? faces[c.index]) === null);
    return unseen >= 0 ? [unseen] : [];
  }

  async flip(card: MemoryCard): Promise<void> {
    const reveal = this.reveal();
    if (!this.active() || !reveal || this.isUp(card.index) || this.pending() === card.index) return;
    if (this.flipping) {
      this.queued = card;
      return;
    }
    // A wrong pair still showing: the third click closes it at once.
    if (this.open().length >= 2) {
      clearTimeout(this.missTimer);
      this.open.set([]);
    }
    this.flipping = true;
    this.pending.set(card.index);
    let face: number;
    try {
      face = await reveal(card.index);
    } catch {
      this.queued = null;
      return;
    } finally {
      this.flipping = false;
      this.pending.set(null);
    }
    if (!this.active()) return;
    this.faces.update((f) => f.map((v, i) => (i === card.index ? face : v)));
    const open = [...this.open(), card.index];
    this.open.set(open);
    this.sound.pickUp();
    if (open.length < 2) {
      this.playQueued();
      return;
    }
    const [a, b] = open;
    this.link.emit([a, b]);
    const faces = this.faces();
    if (faces[a] === faces[b]) {
      const next = new Set(this.matched());
      next.add(a).add(b);
      this.matched.set(next);
      this.open.set([]);
      this.sound.join();
      this.progress.emit(next.size / 2);
      if (next.size >= faces.length) this.solved.emit();
    } else {
      this.missTimer = setTimeout(() => this.open.set([]), MISS_MS);
    }
    // A wrong pair still showing is closed by the queued tap at once (as a third click does).
    this.playQueued();
  }

  private playQueued(): void {
    const card = this.queued;
    this.queued = null;
    if (card) void this.flip(card);
  }

  /** Largest card (3:4) that lets the whole grid fit. */
  private fit(): void {
    const el = this.boardRef?.nativeElement;
    if (!el) return;
    const g = bestGrid(this.deck().length || this.cols() * this.rows, el.clientWidth, el.clientHeight, 10);
    this.cols.set(g.cols);
    this.rows = g.rows;
    this.cardW.set(Math.max(34, Math.floor(Math.min(g.cardW, 160) * 0.94)));
  }
}

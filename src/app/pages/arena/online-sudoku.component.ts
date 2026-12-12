import { Component, HostListener, OnChanges, SimpleChanges, computed, inject, input, output, signal } from '@angular/core';
import { SoundService } from '../../core/services/sound.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { IconsPipe } from '../../shared/icons.pipe';
import { boxOf, colOf, createSudoku, peers, rowOf } from '../../games/sudoku/sudoku';

/**
 * Sudoku board of an online match. Every digit typed goes to the server as a move
 * [cell, digit]; the server counts the right ones as steps (and the wrong ones as mistakes).
 */
@Component({
  selector: 'app-online-sudoku',
  standalone: true,
  imports: [TranslatePipe, IconsPipe],
  template: `
    <div class="sd-area">
      <div class="sd-board">
        @for (i of cells; track i) {
          <button class="sd-cell" [class]="cellClass(i)" (click)="active() && selected.set(i)">
            @if (values()[i]; as v) {
              <span class="sd-val">{{ v }}</span>
            } @else if (wrong()?.cell === i) {
              <span class="sd-val wrong">{{ wrong()!.digit }}</span>
            } @else if (notes()[i]) {
              <span class="sd-notes">
                @for (d of digits; track d) {
                  <i>{{ hasNote(i, d) ? d : '' }}</i>
                }
              </span>
            }
          </button>
        }
      </div>

      <div class="sd-pad">
        <div class="pad-grid">
          @for (d of digits; track d) {
            <button class="pad-key" [class.hint]="hintDigit() === d" [disabled]="!remaining()[d] || !active()" (click)="input(d)">
              <b>{{ d }}</b>
              <small>{{ remaining()[d] }}</small>
            </button>
          }
        </div>
        <div class="pad-tools">
          <button class="tool" [class.on]="noteMode()" (click)="noteMode.set(!noteMode())" [title]="'play.notesTitle' | t"><span class="itx" [innerHTML]="(noteMode() ? 'play.notesOn' : 'play.notesOff') | t | icons"></span></button>
          <button class="tool" (click)="erase()" [title]="'play.eraseTitle' | t"><span class="itx" [innerHTML]="'play.erase' | t | icons"></span></button>
        </div>
        <p class="pad-hint">{{ 'play.sudokuKeys' | t }}</p>
      </div>
    </div>
  `,
  styleUrl: './online-sudoku.component.scss',
})
export class OnlineSudokuComponent implements OnChanges {
  readonly seed = input.required<number>();
  readonly mode = input.required<number>();
  /** Moves already made (a reload rebuilds the board from them). */
  readonly restore = input<[number, number][]>([]);
  readonly active = input(false);
  /** Idle help: a new number shows a hint (yellow frame on a cell and its digit), 0 hides it. */
  readonly hint = input(0);
  readonly link = output<[number, number]>();
  readonly progress = output<number>();
  readonly total = output<number>();
  readonly solved = output<void>();
  readonly mistake = output<number>();
  readonly hintCell = signal<number | null>(null);
  readonly hintDigit = computed(() => {
    const c = this.hintCell();
    return c === null ? null : this.solution[c];
  });

  private sound = inject(SoundService);
  readonly cells = Array.from({ length: 81 }, (_, i) => i);
  readonly digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  readonly values = signal<number[]>(new Array(81).fill(0));
  readonly notes = signal<number[]>(new Array(81).fill(0));
  readonly given = signal<boolean[]>(new Array(81).fill(false));
  readonly selected = signal<number | null>(null);
  readonly noteMode = signal(false);
  readonly wrong = signal<{ cell: number; digit: number } | null>(null);
  private solution: number[] = [];
  private blanks = 0;
  private filled = 0;
  private wrongTimer?: ReturnType<typeof setTimeout>;

  readonly remaining = computed(() => {
    const left = [0, 9, 9, 9, 9, 9, 9, 9, 9, 9];
    for (const v of this.values()) if (v) left[v]--;
    return left;
  });
  private selectedValue = computed(() => {
    const s = this.selected();
    return s === null ? 0 : this.values()[s];
  });

  ngOnChanges(ch: SimpleChanges): void {
    if (ch['hint']) this.hintCell.set(this.hint() > 0 ? this.pickHint() : null);
    // Only a new board (or its saved moves) rebuilds it; turning it on/off does not.
    if (!ch['seed'] && !ch['mode'] && !ch['restore']) return;
    const { puzzle, solution } = createSudoku(this.seed(), this.mode());
    this.solution = solution;
    this.blanks = puzzle.filter((v) => v === 0).length;
    const values = [...puzzle];
    this.filled = 0;
    for (const [cell, digit] of this.restore()) {
      if (puzzle[cell] === 0 && values[cell] === 0 && solution[cell] === digit) {
        values[cell] = digit;
        this.filled++;
      }
    }
    this.values.set(values);
    this.given.set(puzzle.map((v) => v !== 0));
    this.notes.set(new Array(81).fill(0));
    this.selected.set(values.findIndex((v) => !v));
    // Told after this change detection pass (the parent shows them).
    const total = this.blanks, done = this.filled;
    queueMicrotask(() => {
      this.total.emit(total);
      this.progress.emit(done);
    });
  }

  cellClass(i: number): Record<string, boolean> {
    const s = this.selected();
    const v = this.values()[i];
    const sameArea = s !== null && (rowOf(i) === rowOf(s) || colOf(i) === colOf(s) || boxOf(i) === boxOf(s));
    return {
      'sd-cell': true,
      given: this.given()[i],
      sel: s === i,
      area: sameArea && s !== i,
      same: !!v && v === this.selectedValue() && s !== i,
      bad: this.wrong()?.cell === i,
      hint: this.hintCell() === i,
      bt: rowOf(i) % 3 === 0,
      bl: colOf(i) % 3 === 0,
      bb: rowOf(i) === 8,
      br: colOf(i) === 8,
    };
  }

  /** An empty cell, preferring one whose digit is already forced (fewest candidates). */
  private pickHint(): number | null {
    const values = this.values();
    let best: number | null = null;
    let bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (values[i]) continue;
      const seen = new Set<number>();
      for (let j = 0; j < 81; j++) {
        if (values[j] && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) seen.add(values[j]);
      }
      if (9 - seen.size < bestCount) {
        bestCount = 9 - seen.size;
        best = i;
      }
    }
    return best;
  }

  hasNote(i: number, d: number): boolean {
    return (this.notes()[i] & (1 << d)) !== 0;
  }

  input(d: number): void {
    const i = this.selected();
    if (!this.active() || i === null || this.given()[i] || this.values()[i]) return;
    if (this.noteMode()) {
      const notes = [...this.notes()];
      notes[i] ^= 1 << d;
      this.notes.set(notes);
      this.sound.pickUp();
      return;
    }
    this.link.emit([i, d]);
    if (this.solution[i] === d) {
      const values = [...this.values()];
      values[i] = d;
      this.values.set(values);
      const notes = [...this.notes()];
      notes[i] = 0;
      for (const p of peers(i)) notes[p] &= ~(1 << d);
      this.notes.set(notes);
      this.filled++;
      this.sound.join();
      this.progress.emit(this.filled);
      if (this.filled >= this.blanks) this.solved.emit();
    } else {
      this.wrong.set({ cell: i, digit: d });
      this.sound.wrong();
      this.mistake.emit(d);
      clearTimeout(this.wrongTimer);
      this.wrongTimer = setTimeout(() => this.wrong.set(null), 700);
    }
  }

  erase(): void {
    const i = this.selected();
    if (i === null || this.given()[i]) return;
    const notes = [...this.notes()];
    notes[i] = 0;
    this.notes.set(notes);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (!this.active()) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const s = this.selected() ?? 40;
    if (/^[1-9]$/.test(e.key)) return this.input(Number(e.key));
    switch (e.key) {
      case 'ArrowUp':
        this.selected.set(s >= 9 ? s - 9 : s);
        break;
      case 'ArrowDown':
        this.selected.set(s < 72 ? s + 9 : s);
        break;
      case 'ArrowLeft':
        this.selected.set(s % 9 ? s - 1 : s);
        break;
      case 'ArrowRight':
        this.selected.set(s % 9 < 8 ? s + 1 : s);
        break;
      case 'Backspace':
      case 'Delete':
        this.erase();
        break;
      case 'n':
      case 'N':
        this.noteMode.update((v) => !v);
        break;
      default:
        return;
    }
    e.preventDefault();
  }
}

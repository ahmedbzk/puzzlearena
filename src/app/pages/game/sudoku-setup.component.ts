import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SUDOKU_LEVELS } from '../../games/sudoku/sudoku';
import { BotLobbyComponent, LobbyStart } from './bot-lobby.component';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';

/** Sudoku: a simple bot lobby with three difficulties. */
@Component({
  selector: 'app-sudoku-setup',
  standalone: true,
  imports: [BotLobbyComponent, TranslatePipe],
  template: `
    <app-bot-lobby
      [gameName]="'game.sudoku.name' | t"
      icon="sudoku"
      color="#38bdf8"
      gradient="linear-gradient(135deg, #0ea5e9, #2563eb 50%, #4f46e5)"
      [sizeTitle]="'hub.difficulty' | t"
      sizeIcon="sudoku"
      [rules]="'hub.sudokuRules' | t"
      theme="sudoku"
      [sizeOptions]="levels()"
      (start)="start($event)"
    />
  `,
})
export class SudokuSetupComponent {
  private router = inject(Router);
  /** Recomputed when the language changes (names come from translations). */
  readonly levels = computed(() => SUDOKU_LEVELS.map((l) => ({ value: l.empty, label: l.name, hint: `${translate('hub.blanks', { n: l.empty })} · ${l.hint}` })));

  start(s: LobbyStart): void {
    this.router.navigate(['/sudoku'], { queryParams: { zor: s.size, seed: s.seed, rakip: s.rivals, zorluk: s.levels.join(',') } });
  }
}

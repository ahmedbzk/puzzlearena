import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SUDOKU_LEVELS } from '../../games/sudoku/sudoku';
import { BotLobbyComponent, LobbyStart } from './bot-lobby.component';

/** Sudoku: a simple bot lobby with three difficulties. */
@Component({
  selector: 'app-sudoku-setup',
  standalone: true,
  imports: [BotLobbyComponent],
  template: `
    <app-bot-lobby
      gameName="Sudoku Düellosu"
      icon="🔢"
      color="#38bdf8"
      gradient="linear-gradient(135deg, #0ea5e9, #2563eb 50%, #4f46e5)"
      sizeTitle="Zorluk"
      sizeIcon="🔢"
      rules="Herkes aynı sudokuyu çözer. Yanlış rakam +10 saniye ceza; tahtayı ilk doğru tamamlayan kazanır."
      theme="sudoku"
      [sizeOptions]="levels"
      (start)="start($event)"
    />
  `,
})
export class SudokuSetupComponent {
  private router = inject(Router);
  readonly levels = SUDOKU_LEVELS.map((l) => ({ value: l.empty, label: l.name, hint: `${l.empty} boş · ${l.hint}` }));

  start(s: LobbyStart): void {
    this.router.navigate(['/sudoku'], { queryParams: { zor: s.size, seed: s.seed, rakip: s.rivals, zorluk: s.levels.join(',') } });
  }
}

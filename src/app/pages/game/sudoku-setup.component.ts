import { Component, computed, inject, signal } from '@angular/core';
import { ModePickerComponent } from './mode-picker.component';
import type { PlayMode } from '../../core/play-modes';
import { ActivatedRoute, Router } from '@angular/router';
import { SUDOKU_LEVELS } from '../../games/sudoku/sudoku';
import { BotLobbyComponent, LobbyStart } from './bot-lobby.component';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';

/** Sudoku: a simple bot lobby with three difficulties. */
@Component({
  selector: 'app-sudoku-setup',
  standalone: true,
  imports: [BotLobbyComponent, ModePickerComponent, TranslatePipe],
  host: { style: 'display: flex; flex-direction: column; min-height: 0' },
  template: `
    @if (!botsOpen()) {
      <app-mode-picker game="sudoku" (local)="onLocal($event)" />
    } @else {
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
      (back)="toOyna()"
    />
    }
  `,
})
export class SudokuSetupComponent {
  private router = inject(Router);
  /** Step 2 for bots: the offline lobby. */
  readonly botsOpen = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('tur') === 'bots');

  /** The modes live on the OYNA screen: back goes there. */
  toOyna(): void {
    this.router.navigate(['/oyna']);
  }

  /** Bots open the offline lobby here; rush runs on the server. */
  onLocal(mode: PlayMode): void {
    if (mode === 'bots') this.botsOpen.set(true);
    else if (mode === 'rush') this.router.navigate(['/arena'], { queryParams: { kind: 'rush', game: 'sudoku' } });
  }
  /** Recomputed when the language changes (names come from translations). */
  readonly levels = computed(() => SUDOKU_LEVELS.map((l) => ({ value: l.empty, label: l.name, hint: `${translate('hub.blanks', { n: l.empty })} · ${l.hint}` })));

  start(s: LobbyStart): void {
    this.router.navigate(['/sudoku'], { queryParams: { zor: s.size, seed: s.seed, rakip: s.rivals, zorluk: s.levels.join(',') } });
  }
}

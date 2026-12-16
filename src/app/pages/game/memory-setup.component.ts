import { Component, computed, inject, signal } from '@angular/core';
import { ModePickerComponent } from './mode-picker.component';
import type { PlayMode } from '../../core/play-modes';
import { ActivatedRoute, Router } from '@angular/router';
import { DECK_SIZES } from '../../games/memory/memory-deck';
import { BotLobbyComponent, LobbyStart } from './bot-lobby.component';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';

/** Memory: a simple bot lobby (deck size, bots, bot difficulty). Ranked comes with online play. */
@Component({
  selector: 'app-memory-setup',
  standalone: true,
  imports: [BotLobbyComponent, ModePickerComponent, TranslatePipe],
  host: { style: 'display: flex; flex-direction: column; min-height: 0' },
  template: `
    @if (!botsOpen()) {
      <app-mode-picker game="memory" (local)="onLocal($event)" />
    } @else {
    <app-bot-lobby
      [gameName]="'game.memory.name' | t"
      icon="memory"
      color="#34d399"
      gradient="linear-gradient(135deg, #059669, #0d9488 55%, #0891b2)"
      [sizeTitle]="'hub.deck' | t"
      sizeIcon="memory"
      [rules]="'hub.memoryRules' | t"
      theme="memory"
      [sizeOptions]="sizes()"
      (start)="start($event)"
      (back)="toOyna()"
    />
    }
  `,
})
export class MemorySetupComponent {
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
    else if (mode === 'rush') this.router.navigate(['/arena'], { queryParams: { kind: 'rush', game: 'memory' } });
  }
  /** Recomputed when the language changes (names come from translations). */
  readonly sizes = computed(() => DECK_SIZES.map((d) => ({ value: d.cards, label: translate('size.cards', { n: d.cards }), hint: `${d.name} · ${d.hint}` })));

  start(s: LobbyStart): void {
    this.router.navigate(['/hafiza'], { queryParams: { kart: s.size, seed: s.seed, rakip: s.rivals, zorluk: s.levels.join(',') } });
  }
}

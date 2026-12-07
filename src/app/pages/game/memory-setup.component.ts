import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DECK_SIZES } from '../../games/memory/memory-deck';
import { BotLobbyComponent, LobbyStart } from './bot-lobby.component';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';

/** Memory: a simple bot lobby (deck size, bots, bot difficulty). Ranked comes with online play. */
@Component({
  selector: 'app-memory-setup',
  standalone: true,
  imports: [BotLobbyComponent, TranslatePipe],
  template: `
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
    />
  `,
})
export class MemorySetupComponent {
  private router = inject(Router);
  /** Recomputed when the language changes (names come from translations). */
  readonly sizes = computed(() => DECK_SIZES.map((d) => ({ value: d.cards, label: translate('size.cards', { n: d.cards }), hint: `${d.name} · ${d.hint}` })));

  start(s: LobbyStart): void {
    this.router.navigate(['/hafiza'], { queryParams: { kart: s.size, seed: s.seed, rakip: s.rivals, zorluk: s.levels.join(',') } });
  }
}

import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DECK_SIZES } from '../../games/memory/memory-deck';
import { BotLobbyComponent, LobbyStart } from './bot-lobby.component';

/** Memory: a simple bot lobby (deck size, bots, bot difficulty). Ranked comes with online play. */
@Component({
  selector: 'app-memory-setup',
  standalone: true,
  imports: [BotLobbyComponent],
  template: `
    <app-bot-lobby
      gameName="Hafıza Kartları"
      icon="🃏"
      color="#34d399"
      gradient="linear-gradient(135deg, #059669, #0d9488 55%, #0891b2)"
      sizeTitle="Deste"
      sizeIcon="🃏"
      rules="İki kart aç; aynıysa açık kalır. Tüm eşleri ilk bulan kazanır."
      theme="memory"
      [sizeOptions]="sizes"
      (start)="start($event)"
    />
  `,
})
export class MemorySetupComponent {
  private router = inject(Router);
  readonly sizes = DECK_SIZES.map((d) => ({ value: d.cards, label: `${d.cards} kart`, hint: `${d.name} · ${d.hint}` }));

  start(s: LobbyStart): void {
    this.router.navigate(['/hafiza'], { queryParams: { kart: s.size, seed: s.seed, rakip: s.rivals, zorluk: s.levels.join(',') } });
  }
}

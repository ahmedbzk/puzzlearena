import { Component, ElementRef, Input, OnChanges, ViewChild, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GameInfo } from '../../core/games';
import { GAME_MODES } from '../../core/services/game-setup.service';
import { TIER_TABLE, tierStyle } from '../../core/tiers';

interface Section {
  id: string;
  title: string;
  icon: string;
}

const COMMON_TAIL: Section[] = [
  { id: 'dereceli', title: 'Dereceli & Derecesiz', icon: '🏆' },
  { id: 'lig', title: 'Lig kademeleri', icon: '💎' },
  { id: 'odul', title: 'XP, seviye ve altın', icon: '🪙' },
  { id: 'adil', title: 'Adil oyun', icon: '⚖️' },
];

const SECTIONS: Record<string, Section[]> = {
  jigsaw: [
    { id: 'amac', title: 'Oyunun amacı', icon: '🎯' },
    { id: 'nasil', title: 'Adım adım oynanış', icon: '🧩' },
    { id: 'kontroller', title: 'Kontroller', icon: '🖱️' },
    { id: 'yardimcilar', title: 'Yardımcı araçlar', icon: '🧰' },
    { id: 'modlar', title: 'Modlar', icon: '📏' },
    { id: 'ipuclari', title: 'İpuçları', icon: '💡' },
    ...COMMON_TAIL,
  ],
  sudoku: [
    { id: 'amac', title: 'Oyunun amacı', icon: '🎯' },
    { id: 'kurallar', title: 'Sudoku kuralları', icon: '📐' },
    { id: 'duello', title: 'Düello nasıl işler?', icon: '⚔️' },
    { id: 'zorluk', title: 'Zorluk seviyeleri', icon: '📏' },
    { id: 'ipuclari', title: 'İpuçları', icon: '💡' },
    ...COMMON_TAIL,
  ],
  memory: [
    { id: 'amac', title: 'Oyunun amacı', icon: '🎯' },
    { id: 'kurallar', title: 'Kurallar', icon: '🃏' },
    { id: 'duello', title: 'Yarış nasıl işler?', icon: '⚔️' },
    { id: 'zorluk', title: 'Deste boyutları', icon: '📏' },
    { id: 'ipuclari', title: 'İpuçları', icon: '💡' },
    ...COMMON_TAIL,
  ],
};

/** Game-specific rules and help, shown in the "Rehber" tab of a game. */
@Component({
  selector: 'app-game-guide',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './game-guide.component.html',
  styleUrl: './game-guide.component.scss',
})
export class GameGuideComponent implements OnChanges {
  @Input({ required: true }) game!: GameInfo;
  @ViewChild('content') content?: ElementRef<HTMLElement>;

  readonly active = signal('amac');
  sections: Section[] = [];
  readonly modes = GAME_MODES;
  readonly tiers = TIER_TABLE;
  readonly tier = tierStyle;

  readonly rewards = [
    { place: '🥇 1.', share: '100%', rating: '+30' },
    { place: '🥈 2.', share: '70%', rating: '+13' },
    { place: '🥉 3.', share: '50%', rating: '-3' },
    { place: '4.', share: '35%', rating: '-20' },
  ];

  ngOnChanges(): void {
    this.sections = SECTIONS[this.game.id] ?? [];
    this.active.set(this.sections[0]?.id ?? '');
  }

  /** The guide scrolls inside its own column (the page never scrolls). */
  scrollTo(id: string): void {
    const box = this.content?.nativeElement;
    const el = document.getElementById('g-' + id);
    if (!box || !el) return;
    box.scrollTo({ top: el.offsetTop, behavior: 'smooth' });
    this.active.set(id);
  }

  /** Highlight the section currently at the top of the column. */
  onScroll(): void {
    const box = this.content?.nativeElement;
    if (!box) return;
    let current = this.sections[0]?.id ?? '';
    for (const s of this.sections) {
      const el = document.getElementById('g-' + s.id);
      if (el && el.offsetTop - box.scrollTop <= 40) current = s.id;
    }
    this.active.set(current);
  }
}

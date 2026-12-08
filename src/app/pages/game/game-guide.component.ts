import { Component, ElementRef, Input, OnChanges, ViewChild, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GameInfo } from '../../core/games';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { GAME_MODES } from '../../core/services/game-setup.service';
import { TIER_TABLE, tierStyle } from '../../core/tiers';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';

interface Section {
  id: string;
  /** i18n key of the table-of-contents label. */
  key: string;
  icon: string;
}

const COMMON_TAIL: Section[] = [
  { id: 'dereceli', key: 'guide.sec.dereceli', icon: 'trophy' },
  { id: 'lig', key: 'guide.sec.lig', icon: 'gem' },
  { id: 'odul', key: 'guide.sec.odul', icon: 'coin' },
  { id: 'adil', key: 'guide.sec.adil', icon: 'scale' },
];

const SECTIONS: Record<string, Section[]> = {
  jigsaw: [
    { id: 'amac', key: 'guide.sec.amac', icon: 'trophy' },
    { id: 'nasil', key: 'guide.sec.nasil', icon: 'jigsaw' },
    { id: 'kontroller', key: 'guide.sec.kontroller', icon: 'puzzlemove' },
    { id: 'yardimcilar', key: 'guide.sec.yardimcilar', icon: 'toolbox' },
    { id: 'modlar', key: 'guide.sec.modlar', icon: 'ruler' },
    { id: 'ipuclari', key: 'guide.sec.ipuclari', icon: 'bulb' },
    ...COMMON_TAIL,
  ],
  sudoku: [
    { id: 'amac', key: 'guide.sec.amac', icon: 'trophy' },
    { id: 'kurallar', key: 'guide.sec.sudokuRules', icon: 'ruler' },
    { id: 'duello', key: 'guide.sec.sudokuDuel', icon: 'swords' },
    { id: 'zorluk', key: 'guide.sec.levels', icon: 'ruler' },
    { id: 'ipuclari', key: 'guide.sec.ipuclari', icon: 'bulb' },
    ...COMMON_TAIL,
  ],
  memory: [
    { id: 'amac', key: 'guide.sec.amac', icon: 'trophy' },
    { id: 'kurallar', key: 'guide.sec.rules', icon: 'memory' },
    { id: 'duello', key: 'guide.sec.memoryRace', icon: 'swords' },
    { id: 'zorluk', key: 'guide.sec.deckSizes', icon: 'ruler' },
    { id: 'ipuclari', key: 'guide.sec.ipuclari', icon: 'bulb' },
    ...COMMON_TAIL,
  ],
};

/** Game-specific rules and help, shown in the "Rehber" tab of a game. */
@Component({
  selector: 'app-game-guide',
  standalone: true,
  imports: [GameIconComponent, RouterLink, TranslatePipe, NoEmojiPipe, IconsPipe, MedalComponent],
  templateUrl: './game-guide.component.html',
  styleUrl: './game-guide.component.scss',
})
export class GameGuideComponent implements OnChanges {
  /** Section icons: a drawn icon name, or an emoji where there is no drawing yet. */
  readonly isArt = (icon: string): boolean => /^[a-z]/.test(icon);
  @Input({ required: true }) game!: GameInfo;
  @ViewChild('content') content?: ElementRef<HTMLElement>;

  readonly active = signal('amac');
  sections: Section[] = [];
  readonly modes = GAME_MODES;
  readonly tiers = TIER_TABLE;
  readonly tier = tierStyle;

  readonly rewards = [
    { place: 1, share: '100%', rating: '+30' },
    { place: 2, share: '70%', rating: '+13' },
    { place: 3, share: '50%', rating: '-3' },
    { place: 4, share: '35%', rating: '-20' },
  ];

  /** Another game's league, for the "every game has its own league" example. */
  get otherGame(): string {
    return this.game.id === 'jigsaw' ? translate('game.sudoku.short') : this.game.short;
  }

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

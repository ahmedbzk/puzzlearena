import { Rng, subSeed } from '../jigsaw/core/rng';
import { localized } from '../../core/i18n/i18n.service';

/**
 * Pure, deterministic memory-card deck: same seed + size → same order for every player,
 * so it can later be validated on the server like the jigsaw layout.
 */

export interface MemoryCard {
  /** Position in the grid. */
  index: number;
  /** Cards with the same pairId match. */
  pairId: number;
  face: string;
}

export interface DeckSize {
  cards: number;
  cols: number;
  rows: number;
  name: string;
  hint: string;
  rankedAllowed: boolean;
}

export const DECK_SIZES: DeckSize[] = (
  [
    { cards: 16, cols: 4, rows: 4, name: 'Kolay', hint: '~1 dk', rankedAllowed: true },
    { cards: 24, cols: 6, rows: 4, name: 'Orta', hint: '~2 dk', rankedAllowed: true },
    { cards: 36, cols: 6, rows: 6, name: 'Zor', hint: '~4 dk', rankedAllowed: true },
    { cards: 64, cols: 8, rows: 8, name: 'Uzman', hint: '~8 dk', rankedAllowed: false },
  ] as DeckSize[]
).map((d) => localized(d, { name: `memory.size.${d.cards}.name`, hint: `memory.size.${d.cards}.hint` }));

/** 32 easily distinguishable faces (enough for 64 cards). */
const FACES = [
  '🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐢', '🦋',
  '🍓', '🍉', '🍋', '🍇', '🥑', '🍒', '🌶️', '🍄',
  '⚽', '🎸', '🚀', '🎈', '💎', '🔔', '🎲', '🧲',
  '🌈', '⭐', '🌙', '🔥', '❄️', '🌵', '🌻', '🍀',
];

export function deckSize(cards: number): DeckSize {
  return DECK_SIZES.find((d) => d.cards === cards) ?? DECK_SIZES[0];
}

/**
 * Columns, rows and card width (cards are 3:4) that give the biggest cards in a box.
 * Every full grid of the deck is tried (36: 4x9, 6x6, 9x4, 12x3 …), so a wide phone screen
 * gets a wide grid instead of small cards in a square.
 */
export function bestGrid(cards: number, boxW: number, boxH: number, gap: number): { cols: number; rows: number; cardW: number } {
  let best = { cols: 1, rows: cards, cardW: 0 };
  for (let cols = 2; cols <= cards; cols++) {
    if (cards % cols) continue;
    const rows = cards / cols;
    if (rows < 2) continue;
    const w = (boxW - gap * (cols - 1)) / cols;
    const h = (boxH - gap * (rows - 1)) / rows;
    const cardW = Math.min(w, h * 0.75);
    if (cardW > best.cardW) best = { cols, rows, cardW };
  }
  return best;
}

export function createDeck(seed: number, cards: number): MemoryCard[] {
  const size = deckSize(cards);
  const pairs = size.cards / 2;
  const rng = new Rng(subSeed(seed, 11));
  // Pick which faces appear in this deck, then lay out two of each.
  const faces = [...FACES];
  for (let i = faces.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [faces[i], faces[j]] = [faces[j], faces[i]];
  }
  const deck: Omit<MemoryCard, 'index'>[] = [];
  for (let p = 0; p < pairs; p++) {
    deck.push({ pairId: p, face: faces[p] }, { pairId: p, face: faces[p] });
  }
  // Fisher–Yates shuffle of the positions.
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck.map((c, index) => ({ ...c, index }));
}

/** The emoji of a face index (0…31) the server revealed. */
export function faceText(face: number | null | undefined): string {
  return face === null || face === undefined ? '' : (FACES[face] ?? '');
}

/**
 * The table before any card is turned up: positions only. Faces come one flip at a time
 * from the server (bot matches, Günün Oyunu, online), so the page never holds the deck.
 */
export function hiddenDeck(cards: number): MemoryCard[] {
  return Array.from({ length: deckSize(cards).cards }, (_, index) => ({ index, pairId: -1, face: '' }));
}

/** Face index of every position of a local deck (practice without a server ticket). */
export function localFaces(seed: number, cards: number): number[] {
  return createDeck(seed, cards).map((c) => FACES.indexOf(c.face));
}

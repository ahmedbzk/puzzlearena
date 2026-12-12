import { Injectable, signal } from '@angular/core';
import { GameId } from './api/api.service';
import { localized, translate } from './i18n/i18n.service';
import { liveFlags } from './live/live.service';

/** Presentation data for each game (rules live on the server). */
export interface GameInfo {
  id: GameId;
  name: string;
  short: string;
  icon: string;
  tagline: string;
  description: string;
  /** Card background. */
  gradient: string;
  accent: string;
  available: boolean;
  /** Has online ranked matches (the ranked unlock counter means something). */
  onlineRanked?: boolean;
  /** Decorative glyphs floating on the card. */
  glyphs: string[];
  facts: string[];
}

export const GAMES: GameInfo[] = (
  [
  {
    id: 'jigsaw',
    onlineRanked: true,
    name: 'Puzzle Yarışı',
    short: 'Puzzle',
    icon: '🧩',
    tagline: 'Aynı resmi rakiplerinden önce tamamla.',
    description: 'Herkes aynı resim, aynı kesim ve aynı dağınıklıkla başlar. Parçaları birleştir, tahtaya yerleştir, ilk bitiren kazanır.',
    gradient: 'linear-gradient(135deg, #7c3aed 0%, #db2777 55%, #f59e0b 100%)',
    accent: '#f472b6',
    available: true,
    glyphs: ['🧩', '🧩', '🧩'],
    facts: ['24 – 1000 parça', '4 oyunculu yarış', 'Dereceli lig'],
  },
  {
    id: 'sudoku',
    onlineRanked: true,
    name: 'Sudoku Düellosu',
    short: 'Sudoku',
    icon: '🔢',
    tagline: 'Aynı tahta, ilk doğru çözen kazanır.',
    description: 'Herkes aynı sudokuyu aynı anda çözer. Yanlış rakam ceza süresi ekler; hız kadar dikkat de önemli.',
    gradient: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 50%, #4f46e5 100%)',
    accent: '#38bdf8',
    available: true,
    glyphs: ['7', '3', '9'],
    facts: ['Kolay · Orta · Zor', 'Hata cezası +10 sn', 'Dereceli lig'],
  },
  {
    id: 'memory',
    onlineRanked: true,
    name: 'Hafıza Kartları',
    short: 'Hafıza',
    icon: '🃏',
    tagline: 'Eşleri en hızlı bulan kazanır.',
    description: 'Herkesin destesi aynı sırayla karıştırılır. Kartları aç, eşleri bul, hafızana güven.',
    gradient: 'linear-gradient(135deg, #059669 0%, #0d9488 50%, #0891b2 100%)',
    accent: '#34d399',
    available: true,
    glyphs: ['🂡', '🂱', '🃁'],
    facts: ['16 – 64 kart', 'Aynı deste', 'Dereceli lig'],
  },
  ] as GameInfo[]
).map((g) => {
  // Switched off in the admin panel = shown as "soon" (locked) everywhere.
  const built = g.available;
  Object.defineProperty(g, 'available', { enumerable: true, get: () => built && liveFlags()?.games[g.id] !== false });
  return g;
}).map((g) =>
  localized(g, {
    name: `game.${g.id}.name`,
    short: `game.${g.id}.short`,
    tagline: `game.${g.id}.tagline`,
    description: `game.${g.id}.description`,
    facts: [0, 1, 2].map((i) => `game.${g.id}.fact${i + 1}`),
  }),
);

/** "48 parça" for puzzle, "16 kart" for memory, "Kolay" etc. later for sudoku. */
export function sizeLabel(gameType: string | null | undefined, size: number): string {
  if (gameType === 'sudoku') return [35, 45, 52].includes(size) ? translate(`sudokuLevel.${size}.name`) : `${size}`;
  return translate(gameType === 'memory' ? 'size.cards' : 'size.pieces', { n: size });
}

export function gameInfo(id: string | null | undefined): GameInfo | undefined {
  return GAMES.find((g) => g.id === id);
}

/** The game the lobby's big OYNA button opens (remembered between visits). */
@Injectable({ providedIn: 'root' })
export class SelectedGameService {
  readonly game = signal<GameInfo>(gameInfo(readStored()) ?? GAMES[0]);

  select(id: GameId): void {
    const g = gameInfo(id);
    if (!g) return;
    this.game.set(g);
    try {
      localStorage.setItem('pa.game', id);
    } catch {
      /* storage unavailable */
    }
  }
}

function readStored(): string | null {
  try {
    return localStorage.getItem('pa.game');
  } catch {
    return null;
  }
}

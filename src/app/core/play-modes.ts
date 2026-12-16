import { sudokuLevel } from '../games/sudoku/sudoku';
import { DECK_SIZES } from '../games/memory/memory-deck';
import { localized, localizedRecord, translate } from './i18n/i18n.service';
import { GAME_MODES, GameMode } from './services/game-setup.service';

/**
 * Every way to play the puzzle, shared by the setup screens and the room lobby.
 * `bots`, `daily` and `rush` start from a local lobby; the rest live in a server
 * lobby (party room) that friends can join with a code.
 */
export type PlayMode = 'bots' | 'quick' | 'ranked' | 'duel' | 'royale' | 'private' | 'teams' | 'daily' | 'rush';
/** Modes a party room can be set to (server: PARTY_KINDS). */
export type PartyMode = 'private' | 'quick' | 'ranked' | 'duel' | 'royale' | 'teams';

export interface ModeCard {
  id: PlayMode;
  icon: string;
  /** Drawn icon (src/assets/icons) shown instead of the emoji, when there is one. */
  art?: string;
  name: string;
  text: string;
  online: boolean;
  /** Card accent colour and art background. */
  color: string;
  gradient: string;
  /** Short facts shown as chips on the card. */
  tags: string[];
  /** Drawn icon for each tag (the tag text's own emoji is dropped). */
  tagArt: string[];
}

export const PLAY_MODES: ModeCard[] = (
  [
  {
    id: 'bots', icon: '🤖', art: 'bot', name: 'Botlara Karşı', text: 'Botlara karşı pratik. Çevrimdışı, istediğin resimle.', online: false,
    color: '#4ade80', gradient: 'linear-gradient(135deg, #16a34a, #0d9488)', tags: ['🖼️ Kendi resmin', '🎯 Pratik'], tagArt: ['jigsaw', 'bulb'],
  },
  {
    id: 'quick', icon: '⚡', art: 'energy', name: 'Hızlı Maç', text: 'Online yarış. Kimse gelmezse botlar katılır, beklemek yok.', online: true,
    color: '#22d3ee', gradient: 'linear-gradient(135deg, #0891b2, #2563eb 60%, #4f46e5)', tags: ['👥 2-4 oyuncu', '⚡ Anında eşleşme'], tagArt: ['friends', 'energy'],
  },
  {
    id: 'ranked', icon: '🏆', art: 'trophy', name: 'Dereceli', text: 'Sadece gerçek oyuncular. Puzzle lig puanın değişir.', online: true,
    color: '#fbbf24', gradient: 'linear-gradient(135deg, #f59e0b, #b45309 55%, #7c2d12)', tags: ['👥 2-4 oyuncu', '📈 Lig puanı'], tagArt: ['friends', 'shieldlevel'],
  },
  {
    id: 'duel', icon: '⚔️', art: 'mode-duel', name: 'Düello', text: '1v1 sabotajlı yarış: enerji topla, rakibine saldır.', online: true,
    color: '#fb7185', gradient: 'linear-gradient(135deg, #e11d48, #7e22ce)', tags: ['⚔️ 1v1', '🌪️ Sabotaj'], tagArt: ['swords', 'tornado'],
  },
  {
    id: 'royale', icon: '👑', art: 'mode-royale', name: 'Eleme', text: '8 kişiye kadar. Her turda en yavaşlar elenir.', online: true,
    color: '#a78bfa', gradient: 'linear-gradient(135deg, #7c3aed, #4338ca)', tags: ['👥 4-8 oyuncu', '🔁 6 tur'], tagArt: ['friends', 'hourglass'],
  },
  {
    id: 'private', icon: '🔑', art: 'key', name: 'Oda Kur', text: 'Oyununu seç, kurallarını belirle, odanı kur.', online: true,
    color: '#f472b6', gradient: 'linear-gradient(135deg, #db2777, #9333ea)', tags: ['🔑 Kodla katıl', '⚙️ Senin kuralların'], tagArt: ['key', 'gear'],
  },
  {
    id: 'teams', icon: '🤝', art: 'friends', name: 'Takım Maçı', text: '2v2: arkadaşınla takım ol. İki oyuncusu da önce bitiren takım kazanır.', online: true,
    color: '#38bdf8', gradient: 'linear-gradient(135deg, #0284c7, #4f46e5 60%, #db2777)', tags: ['👥 2v2', '🤝 Takım arkadaşı'], tagArt: ['friends', 'swords'],
  },
  {
    id: 'daily', icon: '📅', art: 'calendar', name: 'Günün Bulmacası', text: 'Herkese aynı bulmaca. Günlük sıralamaya gir.', online: true,
    color: '#34d399', gradient: 'linear-gradient(135deg, #059669, #0e7490)', tags: ['🌍 Herkes aynı', '📊 Günlük sıra'], tagArt: ['flag-world', 'trophy'],
  },
  {
    id: 'rush', icon: '⏱️', art: 'mode-rush', name: 'Hız Modu', text: '3 dakikada art arda olabildiğince çok bulmaca çöz.', online: true,
    color: '#fb923c', gradient: 'linear-gradient(135deg, #ea580c, #be123c)', tags: ['⏱️ 3 dakika', '🔥 Rekor'], tagArt: ['hourglass', 'art/emotes/fire'],
  },
  ] as ModeCard[]
).map((m) =>
  localized(m, { name: `playMode.${m.id}.name`, text: `playMode.${m.id}.text`, tags: [`playMode.${m.id}.tag1`, `playMode.${m.id}.tag2`] }),
);

/** Modes that cost 1 energy per match (bots, rush and the daily puzzle are free). Mirrors the server. */
export const ENERGY_MODES: readonly PlayMode[] = ['quick', 'ranked', 'duel', 'royale', 'private', 'teams'];
export function costsEnergy(id: string): boolean {
  return (ENERGY_MODES as readonly string[]).includes(id);
}

export function modeCard(id: PlayMode): ModeCard {
  return PLAY_MODES.find((m) => m.id === id)!;
}

export const PARTY_MODES: PartyMode[] = ['quick', 'ranked', 'duel', 'royale', 'private', 'teams'];
export function isPartyMode(m: PlayMode): m is PartyMode {
  return (PARTY_MODES as PlayMode[]).includes(m);
}

/** Match sizes a mode allows (one value = fixed, empty = solo). Mirrors the server. */
export const PLAYER_OPTIONS: Record<PlayMode, number[]> = {
  bots: [2, 3, 4],
  quick: [2, 3, 4],
  ranked: [2, 3, 4],
  duel: [2],
  royale: [4, 6, 8],
  private: [2, 3, 4, 5, 6, 7, 8],
  teams: [4],
  daily: [],
  rush: [],
};

const PIECES: Record<PlayMode, number[] | 'all'> = {
  bots: 'all',
  quick: [24, 48, 100, 300],
  ranked: [24, 48, 100, 300],
  duel: [24, 48, 100],
  royale: [48, 80, 150],
  private: [24, 48, 100, 150, 300, 500],
  teams: [24, 48, 100, 150, 300, 500],
  daily: [],
  rush: [],
};

export type OnlineGame = 'jigsaw' | 'sudoku' | 'memory';

/** Sudoku sizes = empty cells, memory sizes = cards (server: arena/games.ts). */
const OTHER_SIZES: Record<'sudoku' | 'memory', { queue: number[]; private: number[]; royale: number[] }> = {
  sudoku: { queue: [35, 45, 52], private: [35, 45, 52], royale: [35, 45, 52] },
  memory: { queue: [16, 24, 36], private: [16, 24, 36, 64], royale: [24, 36, 64] },
};

function otherSize(game: 'sudoku' | 'memory', n: number): GameMode {
  if (game === 'sudoku') {
    const l = sudokuLevel(n);
    return { pieces: n, name: l.name, hint: l.hint, tier: 'normal', rankedAllowed: true };
  }
  const d = DECK_SIZES.find((x) => x.cards === n) ?? DECK_SIZES[0];
  return { pieces: n, name: d.name, hint: translate('size.cards', { n }) + ' · ' + d.hint, tier: 'normal', rankedAllowed: true };
}

/** Sizes a mode lets you pick in a game (jigsaw: pieces, sudoku: empty cells, memory: cards). */
export function pieceOptions(mode: PlayMode, game: OnlineGame = 'jigsaw'): GameMode[] {
  if (game !== 'jigsaw') {
    const t = OTHER_SIZES[game];
    const list = mode === 'royale' ? t.royale : mode === 'private' || mode === 'teams' || mode === 'bots' ? t.private : mode === 'daily' || mode === 'rush' ? [] : t.queue;
    return list.map((n) => otherSize(game, n));
  }
  const allowed = PIECES[mode];
  if (allowed === 'all') return GAME_MODES;
  if (mode === 'royale') return ROYALE_LENGTHS;
  return allowed.map((n) => GAME_MODES.find((g) => g.pieces === n) ?? { pieces: n, name: translate('mode.long.name'), hint: translate('mode.long.hint'), tier: 'normal', rankedAllowed: false });
}

/** Royale: the piece choice is the size of the last of its 6 rounds. */
const ROYALE_LENGTHS: GameMode[] = (
  [
  { pieces: 48, name: 'Kısa', hint: '16 → 48', tier: 'easy', rankedAllowed: false },
  { pieces: 80, name: 'Normal', hint: '16 → 80', tier: 'normal', rankedAllowed: false },
  { pieces: 150, name: 'Uzun', hint: '16 → 150', tier: 'hard', rankedAllowed: false },
  ] as GameMode[]
).map((m) => localized(m, { name: `royale.${m.pieces}.name` }));

/** Bot difficulty (server: BOT_LEVELS). */
export type BotLevel = 'easy' | 'normal' | 'hard' | 'expert';
export interface BotLevelInfo {
  id: BotLevel;
  icon: string;
  name: string;
  color: string;
}
export const BOT_LEVELS: BotLevelInfo[] = (
  [
  { id: 'easy', icon: '🐢', name: 'Kolay', color: '#4ade80' },
  { id: 'normal', icon: '🙂', name: 'Orta', color: '#38bdf8' },
  { id: 'hard', icon: '🔥', name: 'Zor', color: '#fb923c' },
  { id: 'expert', icon: '💀', name: 'Usta', color: '#f43f5e' },
  ] as BotLevelInfo[]
).map((l) => localized(l, { name: `botLevel.${l.id}` }));

export function botLevel(id: string | null | undefined): BotLevelInfo {
  return BOT_LEVELS.find((l) => l.id === id) ?? BOT_LEVELS[1];
}

/** What the seats area says under the players. */
export const SEATS_NOTE = localizedRecord('seats.', ['bots', 'quick', 'ranked', 'duel', 'royale', 'private', 'teams', 'daily', 'rush']) as Record<PlayMode, string>;

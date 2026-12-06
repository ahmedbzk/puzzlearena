import { GAME_MODES, GameMode } from './services/game-setup.service';

/**
 * Every way to play the puzzle, shared by the setup screens and the room lobby.
 * `bots`, `daily` and `rush` start from a local lobby; the rest live in a server
 * lobby (party room) that friends can join with a code.
 */
export type PlayMode = 'bots' | 'quick' | 'ranked' | 'duel' | 'royale' | 'private' | 'daily' | 'rush';
/** Modes a party room can be set to (server: PARTY_KINDS). */
export type PartyMode = 'private' | 'quick' | 'ranked' | 'duel' | 'royale';

export interface ModeCard {
  id: PlayMode;
  icon: string;
  name: string;
  text: string;
  online: boolean;
  /** Card accent colour and art background. */
  color: string;
  gradient: string;
  /** Short facts shown as chips on the card. */
  tags: string[];
}

export const PLAY_MODES: ModeCard[] = [
  {
    id: 'bots', icon: '🤖', name: 'Botlara Karşı', text: 'Botlara karşı pratik. Çevrimdışı, istediğin resimle.', online: false,
    color: '#4ade80', gradient: 'linear-gradient(135deg, #16a34a, #0d9488)', tags: ['🖼️ Kendi resmin', '🎯 Pratik'],
  },
  {
    id: 'quick', icon: '⚡', name: 'Hızlı Maç', text: 'Online yarış. Kimse gelmezse botlar katılır, beklemek yok.', online: true,
    color: '#22d3ee', gradient: 'linear-gradient(135deg, #0891b2, #2563eb 60%, #4f46e5)', tags: ['👥 2-4 oyuncu', '⚡ Anında eşleşme'],
  },
  {
    id: 'ranked', icon: '🏆', name: 'Dereceli', text: 'Sadece gerçek oyuncular. Puzzle lig puanın değişir.', online: true,
    color: '#fbbf24', gradient: 'linear-gradient(135deg, #f59e0b, #b45309 55%, #7c2d12)', tags: ['👥 2-4 oyuncu', '📈 Lig puanı'],
  },
  {
    id: 'duel', icon: '⚔️', name: 'Düello', text: '1v1 sabotajlı yarış: enerji topla, rakibine saldır.', online: true,
    color: '#fb7185', gradient: 'linear-gradient(135deg, #e11d48, #7e22ce)', tags: ['⚔️ 1v1', '🌪️ Sabotaj'],
  },
  {
    id: 'royale', icon: '👑', name: 'Eleme', text: '8 kişiye kadar. Her turda en yavaşlar elenir.', online: true,
    color: '#a78bfa', gradient: 'linear-gradient(135deg, #7c3aed, #4338ca)', tags: ['👥 4-8 oyuncu', '🔁 6 tur'],
  },
  {
    id: 'private', icon: '🔑', name: 'Özel Oda', text: 'Sadece arkadaşların ve botlar. Kuralları sen seç.', online: true,
    color: '#f472b6', gradient: 'linear-gradient(135deg, #db2777, #9333ea)', tags: ['🔑 Kodla katıl', '⚙️ Senin kuralların'],
  },
  {
    id: 'daily', icon: '📅', name: 'Günün Bulmacası', text: 'Herkese aynı bulmaca. Günlük sıralamaya gir.', online: true,
    color: '#34d399', gradient: 'linear-gradient(135deg, #059669, #0e7490)', tags: ['🌍 Herkes aynı', '📊 Günlük sıra'],
  },
  {
    id: 'rush', icon: '⏱️', name: 'Hız Modu', text: '3 dakikada art arda olabildiğince çok bulmaca çöz.', online: true,
    color: '#fb923c', gradient: 'linear-gradient(135deg, #ea580c, #be123c)', tags: ['⏱️ 3 dakika', '🔥 Rekor'],
  },
];

export function modeCard(id: PlayMode): ModeCard {
  return PLAY_MODES.find((m) => m.id === id)!;
}

export const PARTY_MODES: PartyMode[] = ['quick', 'ranked', 'duel', 'royale', 'private'];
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
  daily: [],
  rush: [],
};

/** Piece counts a mode lets you pick, with their names (empty = fixed by the mode). */
export function pieceOptions(mode: PlayMode): GameMode[] {
  const allowed = PIECES[mode];
  if (allowed === 'all') return GAME_MODES;
  if (mode === 'royale') return ROYALE_LENGTHS;
  return allowed.map((n) => GAME_MODES.find((g) => g.pieces === n) ?? { pieces: n, name: 'Uzun', hint: '~20 dk', tier: 'normal', rankedAllowed: false });
}

/** Royale: the piece choice is the size of the last of its 6 rounds. */
const ROYALE_LENGTHS: GameMode[] = [
  { pieces: 48, name: 'Kısa', hint: '16 → 48', tier: 'easy', rankedAllowed: false },
  { pieces: 80, name: 'Normal', hint: '16 → 80', tier: 'normal', rankedAllowed: false },
  { pieces: 150, name: 'Uzun', hint: '16 → 150', tier: 'hard', rankedAllowed: false },
];

/** Bot difficulty (server: BOT_LEVELS). */
export type BotLevel = 'easy' | 'normal' | 'hard' | 'expert';
export interface BotLevelInfo {
  id: BotLevel;
  icon: string;
  name: string;
  color: string;
  /** Local bot races: BotRace time multiplier per step (higher = slower bots). */
  speed: number;
}
export const BOT_LEVELS: BotLevelInfo[] = [
  { id: 'easy', icon: '🐢', name: 'Kolay', color: '#4ade80', speed: 1.4 },
  { id: 'normal', icon: '🙂', name: 'Orta', color: '#38bdf8', speed: 1 },
  { id: 'hard', icon: '🔥', name: 'Zor', color: '#fb923c', speed: 0.8 },
  { id: 'expert', icon: '💀', name: 'Usta', color: '#f43f5e', speed: 0.62 },
];
/** Lobby difficulty per bot from a query param like "easy,hard,normal". */
export function botSpeeds(param: string | null | undefined): number[] {
  return (param ?? '').split(',').filter(Boolean).map((id) => botLevel(id).speed);
}

export function botLevel(id: string | null | undefined): BotLevelInfo {
  return BOT_LEVELS.find((l) => l.id === id) ?? BOT_LEVELS[1];
}

/** What the seats area says under the players. */
export const SEATS_NOTE: Record<PlayMode, string> = {
  bots: 'Botlar seviyene göre ayarlanır. ✕ ile bot çıkar, ＋ ile ekle.',
  quick: 'Boş yerler rakip aranırken dolar; kimse gelmezse botlar katılır.',
  ranked: 'Sadece gerçek oyuncular; maç en az 2 kişiyle başlar.',
  duel: 'Bire bir. Rakip bulunamazsa karşına bir bot çıkar.',
  royale: 'Boş yerlere botlar katılır. Her turda en yavaşlar elenir.',
  private: 'Sadece davet ettiklerin ve eklediğin botlar oynar.',
  daily: 'Tek başına çözersin; süren günün sıralamasına girer.',
  rush: 'Tek başına 3 dakika; çözdüğün bulmaca sayısı rekor tablosuna girer.',
};

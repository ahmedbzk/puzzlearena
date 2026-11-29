/**
 * Market catalogue. Synced into the `items` table on server start, so adding
 * an item here (and restarting) is all that's needed. Price 0 = free for everyone.
 */
export interface CatalogItem {
  id: string;
  /** emote = reaction the player can send during a match (all owned emotes are usable). */
  type: 'avatar' | 'frame' | 'table' | 'emote';
  name: string;
  description: string;
  price: number;
  value: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
}

/** Free frame every new player starts with (equipped at sign-up). */
export const STARTER_FRAME_ID = 'frame-starter';

const FREE_AVATARS: [string, string][] = [
  ['😎', 'Havalı'],
  ['🦊', 'Tilki'],
  ['🐱', 'Kedi'],
  ['🐼', 'Panda'],
  ['🦉', 'Baykuş'],
  ['🐯', 'Kaplan'],
  ['🐺', 'Kurt'],
  ['🐸', 'Kurbağa'],
  ['🦄', 'Tekboynuz'],
  ['🐙', 'Ahtapot'],
  ['🤖', 'Robot'],
  ['👾', 'Uzaylı'],
];

export const CATALOG: CatalogItem[] = [
  ...FREE_AVATARS.map(([value, name], i) => ({
    id: `avatar-free-${i}`,
    type: 'avatar' as const,
    name,
    description: 'Herkese açık başlangıç avatarı.',
    price: 0,
    value,
    rarity: 'common' as const,
  })),
  { id: 'avatar-penguin', type: 'avatar', name: 'Penguen', description: 'Soğukkanlı bir yarışçı.', price: 80, value: '🐧', rarity: 'common' },
  { id: 'avatar-butterfly', type: 'avatar', name: 'Kelebek', description: 'Hafif ve hızlı.', price: 80, value: '🦋', rarity: 'common' },
  { id: 'avatar-lion', type: 'avatar', name: 'Aslan', description: 'Arenanın kralı olmaya aday.', price: 150, value: '🦁', rarity: 'rare' },
  { id: 'avatar-rocket', type: 'avatar', name: 'Roket', description: 'Süre başlar başlamaz fırlar.', price: 200, value: '🚀', rarity: 'rare' },
  { id: 'avatar-wizard', type: 'avatar', name: 'Büyücü', description: 'Parçaları büyüyle birleştirir.', price: 250, value: '🧙', rarity: 'epic' },
  { id: 'avatar-dragon', type: 'avatar', name: 'Ejderha', description: 'Efsanevi yarışçıların seçimi.', price: 350, value: '🐲', rarity: 'epic' },
  { id: 'avatar-crown', type: 'avatar', name: 'Taç', description: 'Sadece gerçek şampiyonlar için.', price: 600, value: '👑', rarity: 'legendary' },

  // Emotes: two free starters, the rest are bought once and always available in matches.
  { id: 'emote-thumbs', type: 'emote', name: 'Beğen', description: 'Herkese açık başlangıç ifadesi.', price: 0, value: '👍', rarity: 'common' },
  { id: 'emote-smile', type: 'emote', name: 'Gülümse', description: 'Herkese açık başlangıç ifadesi.', price: 0, value: '😄', rarity: 'common' },
  { id: 'emote-laugh', type: 'emote', name: 'Kahkaha', description: 'Rakibin parçası yanlış yere gidince.', price: 30, value: '😂', rarity: 'common' },
  { id: 'emote-cool', type: 'emote', name: 'Havalı', description: 'Her şey kontrol altında.', price: 40, value: '😎', rarity: 'common' },
  { id: 'emote-fire', type: 'emote', name: 'Ateş', description: 'Bugün durdurulamıyorsun!', price: 40, value: '🔥', rarity: 'common' },
  { id: 'emote-cry', type: 'emote', name: 'Ağla', description: 'Son parça eksik kaldı…', price: 50, value: '😭', rarity: 'rare' },
  { id: 'emote-gg', type: 'emote', name: 'İyi Oyundu', description: 'Sportmenlik her zaman kazanır.', price: 50, value: '🤝', rarity: 'rare' },
  { id: 'emote-mind', type: 'emote', name: 'Beyin Yandı', description: '1000 parça sonrası ruh hâli.', price: 60, value: '🤯', rarity: 'rare' },
  { id: 'emote-party', type: 'emote', name: 'Parti', description: 'Galibiyet kutlaması.', price: 60, value: '🥳', rarity: 'rare' },
  { id: 'emote-salute', type: 'emote', name: 'Selam', description: 'Rakibine saygı göster.', price: 70, value: '🫡', rarity: 'epic' },
  { id: 'emote-skull', type: 'emote', name: 'Bitti Bu İş', description: 'Rakiplerine ne olduğunu göster.', price: 80, value: '💀', rarity: 'epic' },
  { id: 'emote-crown', type: 'emote', name: 'Şampiyon', description: 'Arenanın sahibi geldi.', price: 150, value: '👑', rarity: 'legendary' },

  { id: STARTER_FRAME_ID, type: 'frame', name: 'Arena Çerçevesi', description: 'Her oyuncuya hediye başlangıç çerçevesi.', price: 0, value: 'linear-gradient(135deg,#7c5cff,#22d3ee)', rarity: 'common' },
  { id: 'frame-emerald', type: 'frame', name: 'Zümrüt Çerçeve', description: 'Avatarının etrafında yeşil parıltı.', price: 120, value: 'linear-gradient(135deg,#34d399,#059669)', rarity: 'common' },
  { id: 'frame-ruby', type: 'frame', name: 'Yakut Çerçeve', description: 'Kırmızı, iddialı bir görünüm.', price: 120, value: 'linear-gradient(135deg,#fb7185,#be123c)', rarity: 'common' },
  { id: 'frame-gold', type: 'frame', name: 'Altın Çerçeve', description: 'Klasik şampiyon parlaklığı.', price: 220, value: 'linear-gradient(135deg,#fde047,#f59e0b)', rarity: 'rare' },
  { id: 'frame-neon', type: 'frame', name: 'Neon Çerçeve', description: 'Gece şehrinin ışıkları.', price: 280, value: 'linear-gradient(135deg,#22d3ee,#a855f7)', rarity: 'epic' },
  { id: 'frame-rainbow', type: 'frame', name: 'Gökkuşağı Çerçeve', description: 'Bütün renkler senin için döner.', price: 500, value: 'conic-gradient(#f43f5e,#f59e0b,#eab308,#22c55e,#06b6d4,#6366f1,#d946ef,#f43f5e)', rarity: 'legendary' },

  { id: 'table-felt', type: 'table', name: 'Yeşil Çuha', description: 'Klasik oyun masası hissi.', price: 120, value: 'radial-gradient(ellipse at 50% 40%,#1f5135 0%,#12301f 50%,#07140d 100%)', rarity: 'common' },
  { id: 'table-ocean', type: 'table', name: 'Okyanus', description: 'Derin mavi bir masa.', price: 150, value: 'radial-gradient(ellipse at 50% 40%,#0e4c6b 0%,#0a2c45 50%,#04121f 100%)', rarity: 'common' },
  { id: 'table-walnut', type: 'table', name: 'Ceviz Ahşap', description: 'Sıcak, ahşap bir çalışma masası.', price: 200, value: 'radial-gradient(ellipse at 50% 40%,#6b4423 0%,#43291a 55%,#1e120a 100%)', rarity: 'rare' },
  { id: 'table-velvet', type: 'table', name: 'Bordo Kadife', description: 'Lüks bir turnuva masası.', price: 260, value: 'radial-gradient(ellipse at 50% 40%,#6b1838 0%,#3d0d22 55%,#14040b 100%)', rarity: 'epic' },
  { id: 'table-aurora', type: 'table', name: 'Kutup Gecesi', description: 'Masanın altında aurora dalgaları.', price: 450, value: 'radial-gradient(ellipse at 30% 20%,#0f766e 0%,transparent 45%),radial-gradient(ellipse at 75% 70%,#6d28d9 0%,transparent 45%),linear-gradient(180deg,#05101f,#020617)', rarity: 'legendary' },
];

export const FREE_AVATAR_VALUES = FREE_AVATARS.map(([v]) => v);

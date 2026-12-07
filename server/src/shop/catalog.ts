/**
 * Market catalogue. Synced into the `items` table on server start, so adding
 * an item here (and restarting) is all that's needed. Price 0 = free for everyone
 * (unless gemPrice is set: then it is a premium, gem-only item). Items with both a
 * price and a gemPrice can be bought either way, e.g. 1000 gold or 50 gems.
 */
export interface CatalogItem {
  id: string;
  /** emote = reaction the player can send during a match (all owned emotes are usable). */
  type: 'avatar' | 'frame' | 'table' | 'emote';
  name: string;
  description: string;
  /** Gold price. 0 = free, unless the item has a gem price (then it is gem-only / premium). */
  price: number;
  /** Gem price; null/undefined = can't be bought with gems. */
  gemPrice?: number | null;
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

/**
 * PuzzleArena's own animated avatars, drawn in code on the client
 * (src/app/shared/faces/faces.ts). The value "svg:<id>" selects the drawing.
 * [id, name, description, gold price, gem price, rarity]
 */
const ANIMATED_AVATARS: [string, string, string, number, number | null, CatalogItem['rarity']][] = [
  ['cat', 'Pamuk Kedi', 'Hareketli: kulaklarını oynatır, göz kırpar.', 0, null, 'common'],
  ['fox', 'Kıvılcım Tilki', 'Hareketli: kurnaz ve hızlı.', 0, null, 'common'],
  ['panda', 'Bambu Panda', 'Hareketli: bambusunu sallar.', 0, null, 'common'],
  ['frog', 'Zıpzıp Kurbağa', 'Hareketli: yerinde duramaz.', 0, null, 'common'],
  ['bunny', 'Pofuduk Tavşan', 'Hareketli: kulakları hep tetikte.', 150, null, 'common'],
  ['bear', 'Bal Ayı', 'Hareketli: bal arısı başında döner.', 150, null, 'common'],
  ['penguin', 'Buzul Penguen', 'Hareketli: kanat çırpar, bere takar.', 200, null, 'rare'],
  ['owl', 'Bilge Baykuş', 'Hareketli: her parçayı tartar.', 250, null, 'rare'],
  ['slime', 'Jöle', 'Hareketli: hop hop zıplar.', 250, null, 'rare'],
  ['robot', 'Bip Robot', 'Hareketli: neşeli robot nefes alır gibi kıpırdar.', 300, 15, 'epic'],
  ['ghost', 'Boo Hayalet', 'Hareketli: havada süzülür.', 350, 18, 'epic'],
  ['octopus', 'Mürekkep Ahtapot', 'Hareketli: dört kolla birden çözer.', 400, 20, 'epic'],
  ['alien', 'Zorp Uzaylı', 'Hareketli: uzaylı havada süzülür.', 500, 25, 'epic'],
  ['dragon', 'Alev Ejderha', 'Premium hareketli: yavru ejderha nefes alır gibi kıpırdar.', 0, 60, 'legendary'],
  ['ninja', 'Gölge Ninja', 'Premium hareketli: gizemli ninja nefes alır gibi kıpırdar.', 0, 70, 'legendary'],
  ['star', 'Parıltı Yıldız', 'Hareketli: etrafına ışıltı saçar.', 1000, 50, 'legendary'],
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
  ...ANIMATED_AVATARS.map(([id, name, description, price, gemPrice, rarity]) => ({
    id: `avatar-anim-${id}`,
    type: 'avatar' as const,
    name,
    description,
    price,
    gemPrice,
    value: `svg:${id}`,
    rarity,
  })),
  // Drawn portraits (client: src/app/shared/faces/art.ts, value "art:<id>").
  { id: 'avatar-art-astronaut', type: 'avatar', name: 'Astronot', description: 'Parlayan kaskıyla yıldızlara yolculuk.', price: 300, value: 'art:astronaut', rarity: 'rare' },
  { id: 'avatar-art-crab', type: 'avatar', name: 'Uzay Krabı', description: 'Fanusunun içinden göz kırpar.', price: 300, value: 'art:crab', rarity: 'rare' },
  { id: 'avatar-art-cosmocat', type: 'avatar', name: 'Kozmik Kedi', description: 'Uzay kaskı takan meraklı kedi.', price: 450, gemPrice: 25, value: 'art:cosmocat', rarity: 'epic' },
  { id: 'avatar-art-warcat', type: 'avatar', name: 'Savaşçı Kedi', description: 'Premium: zırhını kuşanmış arena savaşçısı.', price: 0, gemPrice: 60, value: 'art:warcat', rarity: 'legendary' },
  { id: 'avatar-penguin', type: 'avatar', name: 'Penguen', description: 'Soğukkanlı bir yarışçı.', price: 80, value: '🐧', rarity: 'common' },
  { id: 'avatar-butterfly', type: 'avatar', name: 'Kelebek', description: 'Hafif ve hızlı.', price: 80, value: '🦋', rarity: 'common' },
  { id: 'avatar-lion', type: 'avatar', name: 'Aslan', description: 'Arenanın kralı olmaya aday.', price: 150, value: '🦁', rarity: 'rare' },
  { id: 'avatar-rocket', type: 'avatar', name: 'Roket', description: 'Süre başlar başlamaz fırlar.', price: 200, value: '🚀', rarity: 'rare' },
  { id: 'avatar-wizard', type: 'avatar', name: 'Büyücü', description: 'Parçaları büyüyle birleştirir.', price: 250, gemPrice: 15, value: '🧙', rarity: 'epic' },
  { id: 'avatar-dragon', type: 'avatar', name: 'Ejderha', description: 'Efsanevi yarışçıların seçimi.', price: 350, gemPrice: 20, value: '🐲', rarity: 'epic' },
  { id: 'avatar-eagle', type: 'avatar', name: 'Altın Kartal', description: 'Tepeden bakar, ilk o bitirir.', price: 1000, gemPrice: 50, value: '🦅', rarity: 'legendary' },
  { id: 'avatar-alien-king', type: 'avatar', name: 'Uzay Kralı', description: 'Premium: galaksinin en hızlı yapbozcusu.', price: 0, gemPrice: 60, value: '👽', rarity: 'legendary' },
  { id: 'avatar-crown', type: 'avatar', name: 'Taç', description: 'Sadece gerçek şampiyonlar için.', price: 600, gemPrice: 35, value: '👑', rarity: 'legendary' },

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
  { id: 'emote-skull', type: 'emote', name: 'Bitti Bu İş', description: 'Rakiplerine ne olduğunu göster.', price: 80, gemPrice: 5, value: '💀', rarity: 'epic' },
  { id: 'emote-crown', type: 'emote', name: 'Şampiyon', description: 'Arenanın sahibi geldi.', price: 0, gemPrice: 18, value: '👑', rarity: 'legendary' },

  // Animated emotes (drawn on the client: src/app/shared/faces/faces.ts, ids "e-…").
  { id: 'emote-anim-laugh', type: 'emote', name: 'Kahkaha (hareketli)', description: 'Hareketli: gülmekten sallanır, gözyaşları uçuşur.', price: 0, value: 'svg:e-laugh', rarity: 'common' },
  { id: 'emote-anim-heart', type: 'emote', name: 'Atan Kalp', description: 'Hareketli: küt küt atar.', price: 60, value: 'svg:e-heart', rarity: 'common' },
  { id: 'emote-anim-wow', type: 'emote', name: 'Şok', description: 'Hareketli: ağzı açık kalır, ter damlar.', price: 80, value: 'svg:e-wow', rarity: 'common' },
  { id: 'emote-anim-cool', type: 'emote', name: 'Çok Havalı', description: 'Hareketli: gözlüğü yukarıdan iner.', price: 100, value: 'svg:e-cool', rarity: 'rare' },
  { id: 'emote-anim-angry', type: 'emote', name: 'Öfke', description: 'Hareketli: kulaklarından buhar çıkar.', price: 100, value: 'svg:e-angry', rarity: 'rare' },
  { id: 'emote-anim-cry', type: 'emote', name: 'Hüngür Hüngür', description: 'Hareketli: gözyaşları sel olur.', price: 100, value: 'svg:e-cry', rarity: 'rare' },
  { id: 'emote-anim-sleep', type: 'emote', name: 'Uykum Geldi', description: 'Hareketli: Zzz… rakip çok yavaş.', price: 120, value: 'svg:e-sleep', rarity: 'rare' },
  { id: 'emote-anim-fire', type: 'emote', name: 'Alev Aldım', description: 'Hareketli: yanıyor, durdurulamıyor.', price: 150, gemPrice: 8, value: 'svg:e-fire', rarity: 'epic' },
  { id: 'emote-anim-party', type: 'emote', name: 'Kutlama', description: 'Hareketli: konfetiler patlar.', price: 200, gemPrice: 10, value: 'svg:e-party', rarity: 'epic' },
  { id: 'emote-anim-trophy', type: 'emote', name: 'Altın Kupa', description: 'Premium hareketli: parıldayan şampiyon kupası.', price: 0, gemPrice: 30, value: 'svg:e-trophy', rarity: 'legendary' },
  { id: 'emote-rocket', type: 'emote', name: 'Roket', description: 'Son parçayı koyup uçuşa geç.', price: 300, gemPrice: 15, value: '🚀', rarity: 'epic' },
  { id: 'emote-sparkle-heart', type: 'emote', name: 'Işıltılı Kalp', description: 'Premium: rakibini sevgiyle yen.', price: 0, gemPrice: 10, value: '💖', rarity: 'epic' },

  { id: STARTER_FRAME_ID, type: 'frame', name: 'Arena Çerçevesi', description: 'Her oyuncuya hediye başlangıç çerçevesi.', price: 0, value: 'linear-gradient(135deg,#7c5cff,#22d3ee)', rarity: 'common' },
  { id: 'frame-emerald', type: 'frame', name: 'Zümrüt Çerçeve', description: 'Avatarının etrafında yeşil parıltı.', price: 120, value: 'linear-gradient(135deg,#34d399,#059669)', rarity: 'common' },
  { id: 'frame-ruby', type: 'frame', name: 'Yakut Çerçeve', description: 'Kırmızı, iddialı bir görünüm.', price: 120, value: 'linear-gradient(135deg,#fb7185,#be123c)', rarity: 'common' },
  { id: 'frame-gold', type: 'frame', name: 'Altın Çerçeve', description: 'Klasik şampiyon parlaklığı.', price: 220, gemPrice: 12, value: 'linear-gradient(135deg,#fde047,#f59e0b)', rarity: 'rare' },
  { id: 'frame-neon', type: 'frame', name: 'Neon Çerçeve', description: 'Gece şehrinin ışıkları.', price: 280, gemPrice: 15, value: 'art:neon', rarity: 'epic' },
  { id: 'frame-rainbow', type: 'frame', name: 'Gökkuşağı Çerçeve', description: 'Bütün renkler senin için döner.', price: 500, gemPrice: 30, value: 'conic-gradient(#f43f5e,#f59e0b,#eab308,#22c55e,#06b6d4,#6366f1,#d946ef,#f43f5e)', rarity: 'legendary' },

  // Animated frames (drawn on the client by AvatarComponent: value "fx:<id>").
  { id: 'frame-fx-ice', type: 'frame', name: 'Buz Kristali', description: 'Hareketli: buz gibi parlar, kristaller ışıldar.', price: 400, value: 'fx:ice', rarity: 'rare' },
  { id: 'frame-fx-toxic', type: 'frame', name: 'Zehirli Halka', description: 'Hareketli: yeşil kabarcıklar yükselir.', price: 450, value: 'fx:toxic', rarity: 'rare' },
  { id: 'frame-fx-gold', type: 'frame', name: 'Parlayan Altın', description: 'Hareketli: dönen altın, parıldayan ışıltılar.', price: 600, gemPrice: 30, value: 'fx:gold', rarity: 'epic' },
  { id: 'frame-fx-rainbow', type: 'frame', name: 'Gökkuşağı Girdabı', description: 'Hareketli: hızla dönen renkler.', price: 700, gemPrice: 35, value: 'fx:rainbow', rarity: 'epic' },
  { id: 'frame-fx-fire', type: 'frame', name: 'Alev Çemberi', description: 'Hareketli: avatarının etrafında alevler yükselir.', price: 0, gemPrice: 90, value: 'fx:fire', rarity: 'legendary' },
  { id: 'frame-fx-electric', type: 'frame', name: 'Yıldırım', description: 'Hareketli: şimşekler çakar.', price: 0, gemPrice: 80, value: 'fx:electric', rarity: 'legendary' },
  { id: 'frame-fx-galaxy', type: 'frame', name: 'Galaksi Halkası', description: 'Hareketli: yıldızlar arasında döner.', price: 0, gemPrice: 100, value: 'fx:galaxy', rarity: 'legendary' },
  { id: 'frame-diamond', type: 'frame', name: 'Elmas Çerçeve', description: 'Premium: buz gibi parlayan elmas kenarlar.', price: 0, gemPrice: 80, value: 'art:diamond', rarity: 'legendary' },
  // Drawn frames (client: src/app/shared/faces/art.ts, value "art:<id>").
  { id: 'frame-art-moon', type: 'frame', name: 'Ay Halkası', description: 'Hareketli: ay ışığı gibi yumuşak parlar.', price: 350, value: 'art:moon', rarity: 'rare' },
  { id: 'frame-art-vine', type: 'frame', name: 'Sarmaşık', description: 'Hareketli: yaprakları rüzgârda salınır.', price: 400, value: 'art:vine', rarity: 'rare' },
  { id: 'frame-art-violet', type: 'frame', name: 'Mor Alev', description: 'Hareketli: mor alevler avatarını sarar.', price: 650, gemPrice: 32, value: 'art:violet', rarity: 'epic' },
  { id: 'frame-art-royal', type: 'frame', name: 'Kraliyet Neonu', description: 'Premium hareketli: taçlı, parıldayan neon halka.', price: 0, gemPrice: 85, value: 'art:royal', rarity: 'legendary' },

  // Animated table themes (drawn on the client: src/app/shared/table-bg).
  { id: 'table-anim-snow', type: 'table', name: 'Kar Yağışı', description: 'Hareketli: lapa lapa kar yağar.', price: 300, gemPrice: null, value: 'anim:snow', rarity: 'rare' },
  { id: 'table-anim-ocean', type: 'table', name: 'Derin Okyanus', description: 'Hareketli: ışık dalgaları ve kabarcıklar.', price: 400, gemPrice: 20, value: 'anim:ocean', rarity: 'epic' },
  { id: 'table-anim-sakura', type: 'table', name: 'Sakura Bahçesi', description: 'Hareketli: kiraz yaprakları süzülür.', price: 500, gemPrice: 25, value: 'anim:sakura', rarity: 'epic' },
  { id: 'table-anim-lava', type: 'table', name: 'Lav Gölü', description: 'Hareketli: kızgın lav ve uçuşan kıvılcımlar.', price: 800, gemPrice: 40, value: 'anim:lava', rarity: 'legendary' },
  { id: 'table-anim-aurora', type: 'table', name: 'Kuzey Işıkları', description: 'Hareketli: gökte dans eden aurora.', price: 1000, gemPrice: 50, value: 'anim:aurora', rarity: 'legendary' },
  { id: 'table-anim-galaxy', type: 'table', name: 'Canlı Galaksi', description: 'Premium hareketli: yanıp sönen yıldızlar, dönen nebula.', price: 0, gemPrice: 75, value: 'anim:galaxy', rarity: 'legendary' },

  { id: 'table-felt', type: 'table', name: 'Yeşil Çuha', description: 'Klasik oyun masası hissi.', price: 120, value: 'radial-gradient(ellipse at 50% 40%,#1f5135 0%,#12301f 50%,#07140d 100%)', rarity: 'common' },
  { id: 'table-ocean', type: 'table', name: 'Okyanus', description: 'Derin mavi bir masa.', price: 150, value: 'radial-gradient(ellipse at 50% 40%,#0e4c6b 0%,#0a2c45 50%,#04121f 100%)', rarity: 'common' },
  { id: 'table-walnut', type: 'table', name: 'Ceviz Ahşap', description: 'Sıcak, ahşap bir çalışma masası.', price: 200, value: 'radial-gradient(ellipse at 50% 40%,#6b4423 0%,#43291a 55%,#1e120a 100%)', rarity: 'rare' },
  { id: 'table-velvet', type: 'table', name: 'Bordo Kadife', description: 'Lüks bir turnuva masası.', price: 260, gemPrice: 15, value: 'radial-gradient(ellipse at 50% 40%,#6b1838 0%,#3d0d22 55%,#14040b 100%)', rarity: 'epic' },
  { id: 'table-aurora', type: 'table', name: 'Kutup Gecesi', description: 'Masanın altında aurora dalgaları.', price: 450, gemPrice: 25, value: 'radial-gradient(ellipse at 30% 20%,#0f766e 0%,transparent 45%),radial-gradient(ellipse at 75% 70%,#6d28d9 0%,transparent 45%),linear-gradient(180deg,#05101f,#020617)', rarity: 'legendary' },
  { id: 'table-royal', type: 'table', name: 'Kraliyet Masası', description: 'Altın işlemeli mor kadife.', price: 1000, gemPrice: 50, value: 'radial-gradient(ellipse at 50% 35%,#7e22ce 0%,#4c1d95 45%,#1e0b3a 100%)', rarity: 'legendary' },
  { id: 'table-crystal', type: 'table', name: 'Kristal Mağara', description: 'Premium: ışıldayan kristallerin arasında çöz.', price: 0, gemPrice: 90, value: 'radial-gradient(ellipse at 20% 25%,#22d3ee 0%,transparent 40%),radial-gradient(ellipse at 80% 70%,#a855f7 0%,transparent 45%),radial-gradient(ellipse at 50% 50%,#0c1a3a 0%,#020617 100%)', rarity: 'legendary' },
];

/**
 * Season-pass cosmetics: synced into `items` like the rest (so they can be owned and
 * equipped), but never sold. The market hides them unless owned and refuses to sell
 * them (see SEASON_ONLY_IDS in shop.module.ts). Price is only a nominal value > 0 so
 * equipping still requires owning the item.
 */
export const SEASON_ITEMS: CatalogItem[] = [
  { id: 'emote-season-star', type: 'emote', name: 'Sezon Yıldızı', description: 'Sezon bileti ödülü.', price: 100, value: '🌟', rarity: 'rare' },
  { id: 'avatar-season-comet', type: 'avatar', name: 'Kuyruklu Yıldız', description: 'Sezon bileti ödülü.', price: 200, value: '☄️', rarity: 'rare' },
  { id: 'frame-season-silver', type: 'frame', name: 'Sezon Gümüş Çerçeve', description: 'Sezon bileti ödülü.', price: 300, value: 'linear-gradient(135deg,#f1f5f9,#94a3b8,#e2e8f0)', rarity: 'epic' },
  { id: 'emote-season-trophy', type: 'emote', name: 'Kupa', description: 'Premium sezon bileti ödülü.', price: 150, value: '🏆', rarity: 'epic' },
  { id: 'avatar-season-peacock', type: 'avatar', name: 'Tavus Kuşu', description: 'Premium sezon bileti ödülü.', price: 300, value: '🦚', rarity: 'epic' },
  { id: 'table-season-galaxy', type: 'table', name: 'Galaksi Masası', description: 'Premium sezon bileti ödülü.', price: 400, value: 'radial-gradient(ellipse at 25% 30%,#7e22ce 0%,transparent 40%),radial-gradient(ellipse at 75% 65%,#1d4ed8 0%,transparent 45%),radial-gradient(circle at 50% 50%,#0f0a2e 0%,#030014 100%)', rarity: 'epic' },
  { id: 'emote-season-gem', type: 'emote', name: 'Elmas', description: 'Premium sezon bileti ödülü.', price: 200, value: '💎', rarity: 'legendary' },
  { id: 'avatar-season-dragon', type: 'avatar', name: 'Sezon Ejderhası', description: 'Premium sezon bileti ödülü.', price: 500, value: '🐉', rarity: 'legendary' },
  { id: 'frame-season-gold', type: 'frame', name: 'Sezon Altın Çerçeve', description: 'Premium sezon biletinin son ödülü.', price: 800, value: 'conic-gradient(#fde047,#f59e0b,#fff7ae,#d97706,#fde047)', rarity: 'legendary' },
];

/** Items that only come from the season pass: hidden in the market unless owned, never sold. */
export const SEASON_ONLY_IDS = new Set(SEASON_ITEMS.map((i) => i.id));

/**
 * Legendary items are premium: sold for gems only. Their gold price becomes a gem
 * price (about 20 gold per gem) unless they already have one. Season items are added
 * after this, so they stay never-for-sale.
 */
for (const item of CATALOG) {
  if (item.rarity === 'legendary' && item.price > 0) {
    item.gemPrice = item.gemPrice ?? Math.max(1, Math.round(item.price / 20));
    item.price = 0;
  }
}

CATALOG.push(...SEASON_ITEMS);

/** Free for everyone: no gold price and no gem price. */
export function isFreeItem(i: { price: number; gemPrice?: number | null }): boolean {
  return i.price === 0 && (i.gemPrice ?? null) === null;
}

export const FREE_AVATAR_VALUES = [
  ...FREE_AVATARS.map(([v]) => v),
  ...ANIMATED_AVATARS.filter(([, , , price, gems]) => price === 0 && gems === null).map(([id]) => `svg:${id}`),
];

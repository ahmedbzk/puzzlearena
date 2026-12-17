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
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'priceless';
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
  // "Paha Biçilemez" collection (2026-12-17): above legendary, gems only.
  { id: 'avatar-art-phoenixchick', type: 'avatar', name: 'Taçlı Anka Yavrusu', description: 'Paha biçilemez: alevli kanatlarını açan küçük anka.', price: 0, gemPrice: 120, value: 'art:phoenixchick', rarity: 'priceless' },
  { id: 'avatar-art-tigerknight', type: 'avatar', name: 'Kaplan Şövalye', description: 'Paha biçilemez: altın zırhlı sevimli kaplan.', price: 0, gemPrice: 120, value: 'art:tigerknight', rarity: 'priceless' },
  { id: 'avatar-art-clocklion', type: 'avatar', name: 'Saat Aslanı', description: 'Paha biçilemez: zamanı yöneten altın aslan.', price: 0, gemPrice: 120, value: 'art:clocklion', rarity: 'priceless' },
  { id: 'avatar-art-puzzleowl', type: 'avatar', name: 'Yapboz Büyücüsü', description: 'Paha biçilemez: yapboz kürresiyle büyü yapan baykuş.', price: 0, gemPrice: 120, value: 'art:puzzleowl', rarity: 'priceless' },
  { id: 'avatar-art-seadragon', type: 'avatar', name: 'Deniz Ejderi', description: 'Paha biçilemez: incili, dalgalardan çıkan ejder.', price: 0, gemPrice: 120, value: 'art:seadragon', rarity: 'priceless' },
  { id: 'avatar-art-sunprince', type: 'avatar', name: 'Güneş Prensi', description: 'Paha biçilemez: kanatlı tacıyla güneş gibi parlar.', price: 0, gemPrice: 120, value: 'art:sunprince', rarity: 'priceless' },
  { id: 'avatar-art-castleturtle', type: 'avatar', name: 'Şato Kaplumbağası', description: 'Paha biçilemez: sırtında sihirli şato taşır.', price: 0, gemPrice: 120, value: 'art:castleturtle', rarity: 'priceless' },
  // Drawn portrait collection (2026-12-11), common → legendary.
  { id: 'avatar-art-phoenixgold', type: 'avatar', name: 'Altın Anka', description: 'Hareketli: taçlı altın anka, ışıl ışıl parlar.', price: 1200, gemPrice: 60, value: 'art:phoenixgold', rarity: 'legendary' },
  { id: 'avatar-art-jadedragon', type: 'avatar', name: 'Yeşim Ejderha', description: 'Hareketli: altın boynuzlu kadim ejderha.', price: 1200, gemPrice: 60, value: 'art:jadedragon', rarity: 'legendary' },
  { id: 'avatar-art-lionking', type: 'avatar', name: 'Aslan Kral', description: 'Hareketli: altın zırhlı arenanın kralı.', price: 1200, gemPrice: 60, value: 'art:lionking', rarity: 'legendary' },
  { id: 'avatar-art-sungoddess', type: 'avatar', name: 'Güneş Tanrıçası', description: 'Hareketli: güneş gibi parlar.', price: 1200, gemPrice: 60, value: 'art:sungoddess', rarity: 'legendary' },
  { id: 'avatar-art-firephoenix', type: 'avatar', name: 'Alev Anka', description: 'Hareketli: tüyleri alev alev yanar.', price: 1200, gemPrice: 60, value: 'art:firephoenix', rarity: 'legendary' },
  { id: 'avatar-art-spiderking', type: 'avatar', name: 'Takımyıldız Örümcek', description: 'Hareketli: sırtında yıldızlar parlar.', price: 1200, gemPrice: 60, value: 'art:spiderking', rarity: 'legendary' },
  { id: 'avatar-art-steamdragon', type: 'avatar', name: 'Çark Ejderhası', description: 'Hareketli: altın dişlilerle çalışan ejderha.', price: 1200, gemPrice: 60, value: 'art:steamdragon', rarity: 'legendary' },
  { id: 'avatar-art-skyeagle', type: 'avatar', name: 'Gök Kartalı', description: 'Hareketli: gece göğü kanatlı kartal.', price: 1200, gemPrice: 60, value: 'art:skyeagle', rarity: 'legendary' },
  { id: 'avatar-art-valkyrie', type: 'avatar', name: 'Valkür', description: 'Hareketli: kanatlı miğferli altın savaşçı.', price: 1200, gemPrice: 60, value: 'art:valkyrie', rarity: 'legendary' },
  { id: 'avatar-art-knightcat', type: 'avatar', name: 'Şövalye Kedi', description: 'Hareketli: yıldızlı miğferiyle nöbette.', price: 500, gemPrice: 25, value: 'art:knightcat', rarity: 'epic' },
  { id: 'avatar-art-cybercat', type: 'avatar', name: 'Siber Kedi', description: 'Hareketli: neon gözleri yanıp söner.', price: 500, gemPrice: 25, value: 'art:cybercat', rarity: 'epic' },
  { id: 'avatar-art-owlwizard', type: 'avatar', name: 'Bilge Baykuş', description: 'Hareketli: büyülü şapkasıyla süzülür.', price: 500, gemPrice: 25, value: 'art:owlwizard', rarity: 'epic' },
  { id: 'avatar-art-pirateghost', type: 'avatar', name: 'Korsan Hayalet', description: 'Hareketli: havada süzülür, göz kırpar.', price: 500, gemPrice: 25, value: 'art:pirateghost', rarity: 'epic' },
  { id: 'avatar-art-cosmofox', type: 'avatar', name: 'Ruh Tilki', description: 'Hareketli: mor alevlerle parıldar.', price: 500, gemPrice: 25, value: 'art:cosmofox', rarity: 'epic' },
  { id: 'avatar-art-axolotl', type: 'avatar', name: 'Oyuncu Aksolotl', description: 'Hareketli: kulaklıkla zıp zıp oynar.', price: 500, gemPrice: 25, value: 'art:axolotl', rarity: 'epic' },
  { id: 'avatar-art-dapperfox', type: 'avatar', name: 'Beyefendi Tilki', description: 'Hareketli: monokllü buharpunk tilki.', price: 500, gemPrice: 25, value: 'art:dapperfox', rarity: 'epic' },
  { id: 'avatar-art-starcat', type: 'avatar', name: 'Yıldız Büyücü Kedi', description: 'Hareketli: iksiriyle süzülür.', price: 500, gemPrice: 25, value: 'art:starcat', rarity: 'epic' },
  { id: 'avatar-art-cyberchameleon', type: 'avatar', name: 'Siber Bukalemun', description: 'Hareketli: neon ışıkları titreşir.', price: 500, gemPrice: 25, value: 'art:cyberchameleon', rarity: 'epic' },
  { id: 'avatar-art-clockbunny', type: 'avatar', name: 'Kurmalı Tavşan', description: 'Hareketli: tık tık zıplar.', price: 500, gemPrice: 25, value: 'art:clockbunny', rarity: 'epic' },
  { id: 'avatar-art-lavasalamander', type: 'avatar', name: 'Lav Semenderi', description: 'Hareketli: sırtında lav kaynar.', price: 500, gemPrice: 25, value: 'art:lavasalamander', rarity: 'epic' },
  { id: 'avatar-art-botty', type: 'avatar', name: 'Bipbip Robot', description: 'Hareketli: neşeyle zıplar.', price: 280, value: 'art:botty', rarity: 'rare' },
  { id: 'avatar-art-astropug', type: 'avatar', name: 'Astronot Pug', description: 'Hareketli: uzayda süzülür.', price: 280, value: 'art:astropug', rarity: 'rare' },
  { id: 'avatar-art-sailorpenguin', type: 'avatar', name: 'Denizci Penguen', description: 'Hareketli: dalgalarla sallanır.', price: 280, value: 'art:sailorpenguin', rarity: 'rare' },
  { id: 'avatar-art-slime', type: 'avatar', name: 'Jöle', description: 'Hareketli: jöle gibi titrer.', price: 280, value: 'art:slime', rarity: 'rare' },
  { id: 'avatar-art-rocketship', type: 'avatar', name: 'Roket', description: 'Hareketli: göğe doğru fırlar.', price: 280, value: 'art:rocketship', rarity: 'rare' },
  { id: 'avatar-art-parrot', type: 'avatar', name: 'Korsan Papağan', description: 'Hareketli: başını yana eğer.', price: 280, value: 'art:parrot', rarity: 'rare' },
  { id: 'avatar-art-yeti', type: 'avatar', name: 'Dondurmacı Yeti', description: 'Hareketli: dondurmasıyla zıplar.', price: 280, value: 'art:yeti', rarity: 'rare' },
  { id: 'avatar-art-forestdeer', type: 'avatar', name: 'Orman Geyiği', description: 'Hareketli: çiçekli boynuzlarıyla sallanır.', price: 280, value: 'art:forestdeer', rarity: 'rare' },
  { id: 'avatar-art-steamoctopus', type: 'avatar', name: 'Gözlüklü Ahtapot', description: 'Hareketli: suda süzülür.', price: 280, value: 'art:steamoctopus', rarity: 'rare' },
  { id: 'avatar-art-aviatorraccoon', type: 'avatar', name: 'Pilot Rakun', description: 'Hareketli: atkısı rüzgârda uçuşur.', price: 280, value: 'art:aviatorraccoon', rarity: 'rare' },
  { id: 'avatar-art-polarbear', type: 'avatar', name: 'Kutup Ayısı', description: 'Hareketli: kar gözlüklü sevimli ayı.', price: 0, value: 'art:polarbear', rarity: 'common' },
  { id: 'avatar-art-coolfrog', type: 'avatar', name: 'Havalı Kurbağa', description: 'Hareketli: güneş gözlüklü zıpzıp.', price: 0, value: 'art:coolfrog', rarity: 'common' },
  { id: 'avatar-art-bunny', type: 'avatar', name: 'Tavşan', description: 'Hareketli: yaprak şapkalı zıpzıp.', price: 0, value: 'art:bunny', rarity: 'common' },
  { id: 'avatar-art-cloudy', type: 'avatar', name: 'Pamuk Bulut', description: 'Hareketli: gökyüzünde süzülür.', price: 0, value: 'art:cloudy', rarity: 'common' },
  { id: 'avatar-art-puppy', type: 'avatar', name: 'Yavru Köpek', description: 'Hareketli: sevinçle zıplar.', price: 0, value: 'art:puppy', rarity: 'common' },
  { id: 'avatar-art-chefhog', type: 'avatar', name: 'Aşçı Kirpi', description: 'Hareketli: kaşığıyla hazır bekler.', price: 0, value: 'art:chefhog', rarity: 'common' },
  { id: 'avatar-art-meerkat', type: 'avatar', name: 'Dedektif Mirket', description: 'Hareketli: büyüteciyle ipucu arar.', price: 0, value: 'art:meerkat', rarity: 'common' },
  { id: 'avatar-art-hamster', type: 'avatar', name: 'Oyuncu Hamster', description: 'Hareketli: çekirdeğini kemirir.', price: 0, value: 'art:hamster', rarity: 'common' },
  { id: 'avatar-art-koala', type: 'avatar', name: 'Uykucu Koala', description: 'Hareketli: mışıl mışıl uyur.', price: 0, value: 'art:koala', rarity: 'common' },
  { id: 'avatar-art-snackraccoon', type: 'avatar', name: 'Atıştırmacı Rakun', description: 'Hareketli: kurabiyesini kemirir.', price: 0, value: 'art:snackraccoon', rarity: 'common' },
  // Drawn frame collection (2026-12-11)
  { id: 'frame-art-phoenixwing', type: 'frame', name: 'Anka Kanadı', description: 'Hareketli: alev kanatlar avatarını sarar.', price: 1600, gemPrice: 90, value: 'art:phoenixwing', rarity: 'legendary' },
  { id: 'frame-art-voidswirl', type: 'frame', name: 'Boşluk Girdabı', description: 'Hareketli: karanlık girdap durmadan döner.', price: 1600, gemPrice: 90, value: 'art:voidswirl', rarity: 'legendary' },
  { id: 'frame-art-saturn', type: 'frame', name: 'Satürn Halkası', description: 'Hareketli: galaksi ve gezegen etrafında döner.', price: 1600, gemPrice: 90, value: 'art:saturn', rarity: 'legendary' },
  { id: 'frame-art-blackhole', type: 'frame', name: 'Kara Delik', description: 'Hareketli: ışığı bile yutan halka.', price: 1600, gemPrice: 90, value: 'art:blackhole', rarity: 'legendary' },
  { id: 'frame-art-ouroboros', type: 'frame', name: 'Altın Ejder Halkası', description: 'Hareketli: kuyruğunu ısıran alevli ejderha.', price: 1600, gemPrice: 90, value: 'art:ouroboros', rarity: 'legendary' },
  { id: 'frame-art-champion', type: 'frame', name: 'Şampiyon Tacı', description: 'Hareketli: kupalı, taçlı altın kanatlar.', price: 1600, gemPrice: 90, value: 'art:champion', rarity: 'legendary' },
  { id: 'frame-art-timedragon', type: 'frame', name: 'Zaman Ejderhası', description: 'Hareketli: kum saatli, dişlili ejder halkası.', price: 1600, gemPrice: 90, value: 'art:timedragon', rarity: 'legendary' },
  { id: 'frame-art-flamering', type: 'frame', name: 'Ateş Çemberi', description: 'Hareketli: alevler avatarının etrafında dans eder.', price: 750, gemPrice: 35, value: 'art:flamering', rarity: 'epic' },
  { id: 'frame-art-stormring', type: 'frame', name: 'Fırtına Halkası', description: 'Hareketli: şimşekler çakar.', price: 750, gemPrice: 35, value: 'art:stormring', rarity: 'epic' },
  { id: 'frame-art-cyberhex', type: 'frame', name: 'Siber Halka', description: 'Hareketli: neon ışıklar nabız gibi atar.', price: 750, gemPrice: 35, value: 'art:cyberhex', rarity: 'epic' },
  { id: 'frame-art-hologram', type: 'frame', name: 'Hologram', description: 'Hareketli: fütüristik ekran halkaları parlar.', price: 750, gemPrice: 35, value: 'art:hologram', rarity: 'epic' },
  { id: 'frame-art-laurelcrown', type: 'frame', name: 'Defne Tacı', description: 'Hareketli: taçlı altın defne çelengi.', price: 750, gemPrice: 35, value: 'art:laurelcrown', rarity: 'epic' },
  { id: 'frame-art-crystalring', type: 'frame', name: 'Kristal Halka', description: 'Hareketli: kristaller ışıl ışıl parlar.', price: 750, gemPrice: 35, value: 'art:crystalring', rarity: 'epic' },
  { id: 'frame-art-prism', type: 'frame', name: 'Gökkuşağı Sarmalı', description: 'Hareketli: renkler sarmal halinde döner.', price: 750, gemPrice: 35, value: 'art:prism', rarity: 'epic' },
  { id: 'frame-art-carnival', type: 'frame', name: 'Karnaval', description: 'Hareketli: fenerler ve konfetiler sallanır.', price: 750, gemPrice: 35, value: 'art:carnival', rarity: 'epic' },
  { id: 'frame-art-frostring', type: 'frame', name: 'Buz Sarkıtı', description: 'Hareketli: buz kristalleri soğuk soğuk parlar.', price: 380, value: 'art:frostring', rarity: 'rare' },
  { id: 'frame-art-arcanerune', type: 'frame', name: 'Gizemli Rünler', description: 'Hareketli: mor rünler yavaşça döner.', price: 380, value: 'art:arcanerune', rarity: 'rare' },
  { id: 'frame-art-gearworks', type: 'frame', name: 'Dişli Çark', description: 'Hareketli: buharpunk dişliler döner.', price: 380, value: 'art:gearworks', rarity: 'rare' },
  { id: 'frame-art-kraken', type: 'frame', name: 'Kraken Dalgası', description: 'Hareketli: dokunaçlar ve dalgalar salınır.', price: 380, value: 'art:kraken', rarity: 'rare' },
  { id: 'frame-art-fairy', type: 'frame', name: 'Peri Bahçesi', description: 'Hareketli: kelebekler ve çiçekler salınır.', price: 380, value: 'art:fairy', rarity: 'rare' },
  { id: 'frame-art-puzzlering', type: 'frame', name: 'Yapboz Halkası', description: 'Hareketli: yapboz parçaları parıldar.', price: 380, value: 'art:puzzlering', rarity: 'rare' },
  { id: 'frame-art-scrollrune', type: 'frame', name: 'Parşömen Rünleri', description: 'Hareketli: rünler ve kristaller parlar.', price: 380, value: 'art:scrollrune', rarity: 'rare' },
  { id: 'frame-art-wildvine', type: 'frame', name: 'Yabani Sarmaşık', description: 'Hareketli: yapraklar rüzgârda salınır.', price: 150, value: 'art:wildvine', rarity: 'common' },
  { id: 'frame-art-stonerune', type: 'frame', name: 'Taş Rünler', description: 'Hareketli: kadim rünler hafifçe parlar.', price: 150, value: 'art:stonerune', rarity: 'common' },
  { id: 'frame-art-tidewave', type: 'frame', name: 'Okyanus Dalgası', description: 'Hareketli: dalgalar köpürür.', price: 150, value: 'art:tidewave', rarity: 'common' },
  { id: 'frame-art-candycane', type: 'frame', name: 'Şeker Kamışı', description: 'Hareketli: şekerler parıldar.', price: 150, value: 'art:candycane', rarity: 'common' },
  { id: 'frame-art-pirate', type: 'frame', name: 'Korsan Halatı', description: 'Hareketli: halat, çapa ve altınlar sallanır.', price: 150, value: 'art:pirate', rarity: 'common' },
  { id: 'frame-art-porthole', type: 'frame', name: 'Gemi Lombozu', description: 'Hareketli: bakır lomboz parıldar.', price: 150, value: 'art:porthole', rarity: 'common' },
  // Drawn emote collection (2026-12-11)
  { id: 'emote-art-piggy', type: 'emote', name: 'Altın Kumbara', description: 'Premium hareketli: büyük ikramiye!', price: 500, gemPrice: 28, value: 'art:piggy', rarity: 'legendary' },
  { id: 'emote-art-treasure', type: 'emote', name: 'Hazine Sandığı', description: 'Premium hareketli: altınlar taşar.', price: 500, gemPrice: 28, value: 'art:treasure', rarity: 'legendary' },
  { id: 'emote-art-champ', type: 'emote', name: 'Kral Benim', description: 'Premium hareketli: taçlı, madalyalı kazanan.', price: 500, gemPrice: 28, value: 'art:champ', rarity: 'legendary' },
  { id: 'emote-art-fireworks', type: 'emote', name: 'Havai Fişek', description: 'Premium hareketli: zafer kutlaması patlar.', price: 500, gemPrice: 28, value: 'art:fireworks', rarity: 'legendary' },
  { id: 'emote-art-stardj', type: 'emote', name: 'DJ Yıldız', description: 'Premium hareketli: zafer müziğini çalar.', price: 500, gemPrice: 28, value: 'art:stardj', rarity: 'legendary' },
  { id: 'emote-art-ufo', type: 'emote', name: 'UFO', description: 'Premium hareketli: seni kaçırmaya geldi.', price: 500, gemPrice: 28, value: 'art:ufo', rarity: 'legendary' },
  { id: 'emote-art-puzzlebrain', type: 'emote', name: 'Yapboz Dahisi', description: 'Hareketli: beyni yapbozla çalışır.', price: 220, gemPrice: 12, value: 'art:puzzlebrain', rarity: 'epic' },
  { id: 'emote-art-eureka', type: 'emote', name: 'Buldum!', description: 'Hareketli: ampul yanar.', price: 220, gemPrice: 12, value: 'art:eureka', rarity: 'epic' },
  { id: 'emote-art-ninja', type: 'emote', name: 'Ninja', description: 'Hareketli: sessiz ve hızlı.', price: 220, gemPrice: 12, value: 'art:ninja', rarity: 'epic' },
  { id: 'emote-art-saboteur', type: 'emote', name: 'Sinsi Plan', description: 'Hareketli: fitili ateşler.', price: 220, gemPrice: 12, value: 'art:saboteur', rarity: 'epic' },
  { id: 'emote-art-chili', type: 'emote', name: 'Acı Biber', description: 'Hareketli: ağzı yanar, yelpazelenir.', price: 220, gemPrice: 12, value: 'art:chili', rarity: 'epic' },
  { id: 'emote-art-onfire', type: 'emote', name: 'Alev Alev', description: 'Hareketli: gözlüklü alev, durdurulamaz.', price: 220, gemPrice: 12, value: 'art:onfire', rarity: 'epic' },
  { id: 'emote-art-bomb', type: 'emote', name: 'Bomba', description: 'Hareketli: fitili kısa, patlamak üzere.', price: 220, gemPrice: 12, value: 'art:bomb', rarity: 'epic' },
  { id: 'emote-art-frozen', type: 'emote', name: 'Dondum', description: 'Hareketli: buz kesti, titrer.', price: 220, gemPrice: 12, value: 'art:frozen', rarity: 'epic' },
  { id: 'emote-art-mindblown', type: 'emote', name: 'Kafam Patladı', description: 'Hareketli: yapboz parçaları uçuşur.', price: 220, gemPrice: 12, value: 'art:mindblown', rarity: 'epic' },
  { id: 'emote-art-clover', type: 'emote', name: 'Şans Yoncası', description: 'Hareketli: dört yapraklı şans.', price: 220, gemPrice: 12, value: 'art:clover', rarity: 'epic' },
  { id: 'emote-art-matheyes', type: 'emote', name: 'Hesaplıyorum', description: 'Hareketli: gözlerinde formüller.', price: 110, value: 'art:matheyes', rarity: 'rare' },
  { id: 'emote-art-detective', type: 'emote', name: 'Dedektif', description: 'Hareketli: büyüteçle ipucu arar.', price: 110, value: 'art:detective', rarity: 'rare' },
  { id: 'emote-art-dizzy', type: 'emote', name: 'Kafam Karıştı', description: 'Hareketli: başı döner.', price: 110, value: 'art:dizzy', rarity: 'rare' },
  { id: 'emote-art-binoculars', type: 'emote', name: 'Neredesin?', description: 'Hareketli: dürbünle rakibini arar.', price: 110, value: 'art:binoculars', rarity: 'rare' },
  { id: 'emote-art-popcorn', type: 'emote', name: 'Patlamış Mısır', description: 'Hareketli: izlemenin keyfini çıkarır.', price: 110, value: 'art:popcorn', rarity: 'rare' },
  { id: 'emote-art-zipper', type: 'emote', name: 'Ağzım Kapalı', description: 'Hareketli: sır tutar.', price: 110, value: 'art:zipper', rarity: 'rare' },
  { id: 'emote-art-stone', type: 'emote', name: 'Taş Kesildim', description: 'Hareketli: şoktan taş oldu.', price: 110, value: 'art:stone', rarity: 'rare' },
  { id: 'emote-art-melting', type: 'emote', name: 'Eriyorum', description: 'Hareketli: baskı altında erir.', price: 110, value: 'art:melting', rarity: 'rare' },
  { id: 'emote-art-ghostwink', type: 'emote', name: 'Hayalet', description: 'Hareketli: göz kırparak süzülür.', price: 110, value: 'art:ghostwink', rarity: 'rare' },
  { id: 'emote-art-dice', type: 'emote', name: 'Zar', description: 'Hareketli: şansını dener.', price: 110, value: 'art:dice', rarity: 'rare' },
  { id: 'emote-art-robothumb', type: 'emote', name: 'Robot Onay', description: 'Hareketli: bip bip, harika!', price: 110, value: 'art:robothumb', rarity: 'rare' },
  { id: 'emote-art-rage', type: 'emote', name: 'Çok Kızgın', description: 'Hareketli: kulaklarından buhar çıkar.', price: 110, value: 'art:rage', rarity: 'rare' },
  { id: 'emote-art-pillow', type: 'emote', name: 'Sıkıldım', description: 'Hareketli: bulutta uyuklar.', price: 50, value: 'art:pillow', rarity: 'common' },
  { id: 'emote-art-tearsjoy', type: 'emote', name: 'Gülmekten Öldüm', description: 'Hareketli: kahkahadan gözyaşı döker.', price: 50, value: 'art:tearsjoy', rarity: 'common' },
  { id: 'emote-art-genius', type: 'emote', name: 'Akıllıca', description: 'Hareketli: parmağını şakağına koyar.', price: 50, value: 'art:genius', rarity: 'common' },
  { id: 'emote-art-starcool', type: 'emote', name: 'Yıldız Gibi', description: 'Hareketli: yıldız gözlüklü havalı onay.', price: 50, value: 'art:starcool', rarity: 'common' },
  { id: 'emote-art-sobbing', type: 'emote', name: 'Hüngür Hüngür', description: 'Hareketli: gözyaşları sel olur.', price: 50, value: 'art:sobbing', rarity: 'common' },
  { id: 'emote-art-hello', type: 'emote', name: 'Selam', description: 'Hareketli: el sallar.', price: 50, value: 'art:hello', rarity: 'common' },
  { id: 'emote-art-handshake', type: 'emote', name: 'Tokalaşma', description: 'Hareketli: iyi oyundu!', price: 50, value: 'art:handshake', rarity: 'common' },
  { id: 'emote-art-hugheart', type: 'emote', name: 'Sevgiler', description: 'Hareketli: kalbi küt küt atar.', price: 50, value: 'art:hugheart', rarity: 'common' },
  { id: 'emote-art-shush', type: 'emote', name: 'Şşş!', description: 'Hareketli: sessiz ol!', price: 50, value: 'art:shush', rarity: 'common' },
  { id: 'emote-art-partytime', type: 'emote', name: 'Parti Zamanı', description: 'Hareketli: düdük öttürür.', price: 50, value: 'art:partytime', rarity: 'common' },
  { id: 'emote-art-panic', type: 'emote', name: 'Süre Bitiyor!', description: 'Hareketli: kum saati panikletir.', price: 50, value: 'art:panic', rarity: 'common' },
  { id: 'emote-art-yawn', type: 'emote', name: 'Esneme', description: 'Hareketli: uykusu gelir.', price: 50, value: 'art:yawn', rarity: 'common' },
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
  { id: 'avatar-season-comet', type: 'avatar', name: 'Kuyruklu Yıldız', description: 'Sezon bileti ödülü.', price: 200, value: '☄️', rarity: 'priceless' },
  { id: 'frame-season-silver', type: 'frame', name: 'Sezon Gümüş Çerçeve', description: 'Sezon bileti ödülü.', price: 300, value: 'linear-gradient(135deg,#f1f5f9,#94a3b8,#e2e8f0)', rarity: 'epic' },
  { id: 'emote-season-trophy', type: 'emote', name: 'Kupa', description: 'Premium sezon bileti ödülü.', price: 150, value: '🏆', rarity: 'epic' },
  { id: 'avatar-season-peacock', type: 'avatar', name: 'Tavus Kuşu', description: 'Premium sezon bileti ödülü.', price: 300, value: '🦚', rarity: 'priceless' },
  { id: 'table-season-galaxy', type: 'table', name: 'Galaksi Masası', description: 'Premium sezon bileti ödülü.', price: 400, value: 'radial-gradient(ellipse at 25% 30%,#7e22ce 0%,transparent 40%),radial-gradient(ellipse at 75% 65%,#1d4ed8 0%,transparent 45%),radial-gradient(circle at 50% 50%,#0f0a2e 0%,#030014 100%)', rarity: 'epic' },
  { id: 'emote-season-gem', type: 'emote', name: 'Elmas', description: 'Premium sezon bileti ödülü.', price: 200, value: '💎', rarity: 'legendary' },
  { id: 'avatar-season-dragon', type: 'avatar', name: 'Sezon Ejderhası', description: 'Premium sezon bileti ödülü.', price: 500, value: '🐉', rarity: 'priceless' },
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
  if ((item.rarity === 'legendary' || item.rarity === 'priceless') && item.price > 0) {
    item.gemPrice = item.gemPrice ?? Math.max(1, Math.round(item.price / 20));
    item.price = 0;
  }
}

CATALOG.push(...SEASON_ITEMS);

/**
 * Taken out of the game for good (2026-12-16): emoji avatars, and frames whose cut-out
 * left a dark halo, ragged edges or a filled background, plus the plain colour rings.
 * On start these are removed from every owner (see retireItems) and never come back.
 */
export const RETIRED_ITEM_IDS: string[] = [
  ...FREE_AVATARS.map((_, i) => `avatar-free-${i}`),
  'frame-fx-fire', 'frame-art-violet', 'frame-fx-electric', 'frame-art-moon', 'frame-fx-ice',
  'frame-art-voidswirl', 'frame-art-saturn', 'frame-art-blackhole', 'frame-fx-rainbow', 'frame-fx-galaxy',
  'frame-emerald', 'frame-ruby', 'frame-gold', 'frame-rainbow', 'frame-fx-toxic',
];
/**
 * Bought emoji avatars (Aslan, Roket, Penguen…): avatars are drawn only, an emoji one showed as
 * the default cat. Taken out on 2026-12-16; owners get back what they paid (see retireItems).
 */
export const RETIRED_PAID_IDS: string[] = CATALOG.filter((i) => i.type === 'avatar' && !SEASON_ONLY_IDS.has(i.id) && !/^(svg|art|img|imgs):/.test(i.value)).map((i) => i.id);
RETIRED_ITEM_IDS.push(...RETIRED_PAID_IDS);
for (let i = CATALOG.length - 1; i >= 0; i--) if (RETIRED_ITEM_IDS.includes(CATALOG[i].id)) CATALOG.splice(i, 1);

/** Old emoji avatars → the free drawn avatar that replaces them (players and bots). */
export const EMOJI_AVATAR_MAP: Record<string, string> = {
  '😎': 'art:coolfrog', '🦊': 'svg:fox', '🐱': 'svg:cat', '🐼': 'svg:panda', '🦉': 'art:meerkat', '🐯': 'art:snackraccoon',
  '🐺': 'art:polarbear', '🐸': 'svg:frog', '🦄': 'art:cloudy', '🐙': 'art:chefhog', '🤖': 'art:hamster', '👾': 'art:koala',
  '🐬': 'art:puppy', '🦅': 'art:bunny',
};

/** Drawn avatars start with one of these prefixes; anything else is an old emoji. */
export const isDrawnAvatar = (v: string) => v.startsWith('svg:') || v.startsWith('art:') || v.startsWith('img:') || v.startsWith('imgs:');

/** Free for everyone: no gold price and no gem price. */
export function isFreeItem(i: { price: number; gemPrice?: number | null }): boolean {
  return i.price === 0 && (i.gemPrice ?? null) === null;
}

export const FREE_AVATAR_VALUES = CATALOG.filter((i) => i.type === 'avatar' && isFreeItem(i)).map((i) => i.value);

type ItemReader = { item: { findUnique: Function; findFirst: Function } };

/** The starter frame id, or null once an admin deleted it. */
export async function starterFrameId(db: ItemReader): Promise<string | null> {
  const it = await db.item.findUnique({ where: { id: STARTER_FRAME_ID }, select: { managed: true } });
  return it && it.managed !== 'deleted' ? STARTER_FRAME_ID : null;
}

/** Avatar a new player starts with (and the fallback for deleted avatars): the first free one still in the shop. */
export async function defaultAvatar(db: ItemReader, skipIds: string[] = []): Promise<string> {
  const first = await db.item.findFirst({
    where: { type: 'avatar', active: true, managed: { not: 'deleted' }, price: 0, gemPrice: null, id: { notIn: skipIds } },
    orderBy: { sortOrder: 'asc' },
    select: { value: true },
  });
  return first?.value ?? FREE_AVATAR_VALUES[0];
}

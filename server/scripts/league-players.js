/**
 * League players: accounts that fill every league of every game (Bronz … Elmas) so the
 * ladders are never empty. They are users with role "bot": no password (nobody can sign in
 * as them), no match rows, left out of the panel's player counts; the ladder reads their rating.
 *
 *   node scripts/league-players.js            create (only what is missing; safe to run again)
 *   node scripts/league-players.js --remove   delete them all
 *
 * PER_TIER players per league per game. One account plays all three games, in different leagues.
 */
const { PrismaClient } = require('@prisma/client');

const PER_TIER = Number(process.env.PER_TIER || 32);
const TIERS = [
  { name: 'Bronz', lo: 880, hi: 1099 },
  { name: 'Gümüş', lo: 1100, hi: 1249 },
  { name: 'Altın', lo: 1250, hi: 1399 },
  { name: 'Platin', lo: 1400, hi: 1599 },
  { name: 'Elmas', lo: 1600, hi: 1920 },
];
const GAMES = ['jigsaw', 'sudoku', 'memory'];

// Small seeded random: the same names and leagues on every machine.
let seed = 20261213;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

const FIRST = ['Kaan', 'Elif', 'Mert', 'Zeynep', 'Emre', 'Selin', 'Burak', 'Ece', 'Can', 'Defne', 'Arda', 'İrem', 'Onur', 'Ayşe', 'Kerem', 'Melis', 'Efe', 'Duru', 'Barış', 'Nehir',
  'Cem', 'Sude', 'Yusuf', 'Esra', 'Alp', 'Ceren', 'Tolga', 'Buse', 'Umut', 'Gizem', 'Deniz', 'Ozan', 'Pelin', 'Batu', 'Ada', 'Eren', 'İpek', 'Serkan', 'Damla', 'Furkan',
  'Hakan', 'Merve', 'Oğuz', 'Beren', 'Sinan', 'Yağmur', 'Kübra', 'Emir', 'Aslı', 'Berk', 'Ahmet', 'Fatma', 'Murat', 'Gamze', 'Volkan', 'Ebru', 'Sena', 'Taylan'];
const FIRST_INT = ['Lukas', 'Mia', 'Leon', 'Sofia', 'Marco', 'Elena', 'Noah', 'Anna', 'Ivan', 'Olga', 'Diego', 'Lucia', 'Max', 'Emma', 'Luca', 'Nina', 'Mateo', 'Clara', 'Tom', 'Lena'];
const LAST_INT = ['Rossi', 'Muller', 'Silva', 'Novak', 'Garcia', 'Petrov', 'Weber', 'Costa', 'Moreau', 'Fischer', 'Romano', 'Lopez'];
const LAST = ['Kaya', 'Demir', 'Yıldız', 'Aydın', 'Öz', 'Çelik', 'Şahin', 'Arslan', 'Koç', 'Kurt', 'Polat', 'Erdem', 'Aksoy', 'Tekin', 'Güneş', 'Ateş', 'Uçar', 'Duman', 'Balcı', 'Toprak'];
const WORDS = ['gece', 'mavi', 'ruzgar', 'kedi', 'panda', 'yildiz', 'deniz', 'bulut', 'kartal', 'tilki', 'ay', 'kar', 'nova', 'lynx', 'pixel', 'echo', 'storm', 'frost', 'luna', 'blaze'];
const CITY = ['34', '06', '35', '16', '07', '01', '41', '27', '61', '55', '42', '26'];

function makeName(taken) {
  for (let tries = 0; tries < 50; tries++) {
    // About one in four is a foreign player, with a foreign surname.
    const foreign = rnd() < 0.25;
    const f = pick(foreign ? FIRST_INT : FIRST);
    const l = pick(foreign ? LAST_INT : LAST);
    const ascii = (x) => x.replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/Ç/g, 'C').replace(/Ğ/g, 'G').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ş/g, 'S').replace(/Ü/g, 'U');
    const w = pick(WORDS);
    const n = [
      () => f.toLowerCase() + pick(CITY),
      () => f + l,
      () => f.toLowerCase() + '_' + w,
      () => w + ascii(f),
      () => f + int(90, 99),
      () => ascii(f).toLowerCase() + ascii(l).toLowerCase(),
      () => f + '_' + l,
      () => w.charAt(0).toUpperCase() + w.slice(1) + int(10, 99),
      () => ascii(f).toLowerCase() + '_' + int(1990, 2009),
      () => (rnd() < 0.5 ? 'The' : 'its') + f,
    ][int(0, 9)]();
    const clean = n.replace(/[^a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]/g, '').slice(0, 20);
    if (clean.length >= 3 && !taken.has(clean.toLowerCase())) {
      taken.add(clean.toLowerCase());
      return clean;
    }
  }
  throw new Error('isim üretilemedi');
}

/** XP at the start of a level (server/src/users/progression.ts xpForLevel). */
function xpForLevel(level) {
  return (100 * level * (level - 1)) / 2;
}

(async () => {
  const prisma = new PrismaClient();
  try {
    if (process.argv.includes('--remove')) {
      const r = await prisma.user.deleteMany({ where: { role: 'bot' } });
      console.log(`${r.count} lig oyuncusu silindi.`);
      return;
    }
    const existing = await prisma.user.count({ where: { role: 'bot' } });
    const need = PER_TIER * TIERS.length;
    if (existing >= need) {
      console.log(`Zaten ${existing} lig oyuncusu var, yeni hesap eklenmedi.`);
      return;
    }
    const all = await prisma.user.findMany({ select: { username: true } });
    const taken = new Set(all.map((u) => u.username.toLowerCase()));
    const avatars = (await prisma.item.findMany({ where: { type: 'avatar', active: true }, select: { value: true, price: true, gemPrice: true } })).map((i) => i.value);
    const frames = (await prisma.item.findMany({ where: { type: 'frame', active: true }, select: { id: true } })).map((i) => i.id).filter((id) => !id.includes('season'));

    const count = need - existing;
    // Per game: the new accounts in a shuffled order, cut into equal league groups.
    const tierOf = {};
    for (const g of GAMES) {
      const order = shuffle([...Array(count).keys()]);
      tierOf[g] = [];
      order.forEach((acc, pos) => (tierOf[g][acc] = Math.min(TIERS.length - 1, Math.floor(pos / (count / TIERS.length)))));
    }
    let made = 0;
    for (let i = 0; i < count; i++) {
      const best = Math.max(...GAMES.map((g) => tierOf[g][i]));
      const level = int(3 + best * 4, 9 + best * 6);
      const created = new Date(Date.now() - int(3, 200) * 86400_000 - int(0, 86400_000));
      const user = await prisma.user.create({
        data: {
          username: makeName(taken),
          role: 'bot',
          passwordHash: null,
          onboarded: true,
          avatar: pick(avatars),
          frameItemId: rnd() < 0.15 + best * 0.15 ? pick(frames) : null,
          xp: xpForLevel(level) + int(0, 90),
          coins: int(50, 3000),
          createdAt: created,
        },
      });
      for (const g of GAMES) {
        const t = TIERS[tierOf[g][i]];
        const rating = int(t.lo, t.hi);
        await prisma.userRating.create({ data: { userId: user.id, gameType: g, rating, peakRating: rating + int(0, 60) } });
      }
      made++;
    }
    console.log(`${made} lig oyuncusu eklendi (her oyunun her liginde ${PER_TIER}).`);
  } finally {
    await prisma.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

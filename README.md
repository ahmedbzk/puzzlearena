# PuzzleArena

Rekabetçi, çok oyunculu bulmaca arenası: Puzzle Yarışı, Hafıza Kartları, Sudoku Düellosu (yakında).
Aynı bulmaca, aynı anda, aynı süre.

## Çalıştırma

```bash
npm install
npx ng serve --port 4300   # http://localhost:4300 (4200 başka projede kullanılıyor)
npm test                   # birim + etkileşim testleri (Chrome gerekir)
```

Hesap olmadan giriş yoktur: tüm sayfalar oturum ister (`authGuard`). Şimdilik kullanıcı adı + şifre ile kayıt olunur;
Steam sürümünde bunun yerini Steam hesabıyla otomatik giriş alacak (`users.steam_id` alanı hazır).

## Sunucu ve veritabanı

1. XAMPP Control Panel'de **MySQL → Start**.
2. İlk kurulumda (`puzzlearena` veritabanı önceden oluşturulmuş olmalı):
   ```bash
   cd server
   npm install
   cp .env.example .env     # sonra JWT_SECRET'i uzun rastgele bir değerle değiştirin
   npx prisma migrate deploy   # tabloları migration geçmişinden oluşturur
   ```
3. `npm run dev` → API: http://localhost:3000/api
4. Tabloları görmek için phpMyAdmin (http://localhost/phpmyadmin) veya `npm run db:studio`.
   Okunaklı özetler (Türkiye saatiyle): **`v_mac_ozet`**, **`v_oyuncu_ozet`**, **`v_lig_ozet`**, **`v_satin_alma`**.
   Sunucu her açılışta görünümleri `prisma/views.sql`'den yeniden kurar ve market kataloğunu `src/shop/catalog.ts`'den senkronize eder.

> Şema değişikliği: `schema.prisma`yı düzenleyip `npm run db:migrate -- --name aciklama` çalıştırın; oluşan klasörü commit edin.
>
> Windows notu: `prisma generate` / `db push` öncesi çalışan API sunucusunu durdurun, yoksa Prisma'nın DLL dosyası kilitli kalır.

| Uç nokta | Açıklama |
|---|---|
| POST /api/auth/register, /api/auth/login | Kayıt / giriş (JWT döner) |
| GET /api/auth/me | Profil: seviye, altın, kuşanılan eşyalar, **oyun başına** lig/kilit bilgisi (`games.jigsaw`, `games.sudoku`, `games.memory`) |
| POST /api/matches | Maç sonucunu kaydet (oyun başına dereceli kuralları, XP, altın, lig puanı) |
| GET /api/matches/mine?limit=15&game=jigsaw | Son maçlar (isteğe bağlı oyun filtresi) |
| GET /api/matches/:id | Maç detayı (sadece katılımcılar) |
| GET /api/matches/stats?game=jigsaw | İstatistikler ve en iyi süreler |
| GET /api/leaderboard?game=jigsaw&mode=48, /rating?game=jigsaw, /xp | En hızlılar, oyunun lig sıralaması, XP sıralaması |
| GET /api/shop, POST /api/shop/:id/buy, /:id/equip, /unequip/:type | Kozmetik market |
| GET /api/shop/coins, POST /api/shop/coins/:id/purchase, GET /api/shop/purchases | Altın paketleri, satın alma, sipariş geçmişi |
| GET /api/rewards/summary, /daily, POST /daily/claim | Günlük giriş ödülü (7 günlük seri) |
| GET /api/rewards/quests, POST /quests/:id/claim | Günlük 3 görev (ilerleme o günün maçlarından hesaplanır) |
| POST /api/auth/password | Şifre değiştirme |

**Kurallar** (sunucu: `src/users/progression.ts`):
- Her oyunun **ayrı ligi** vardır (`user_ratings` tablosu). Herkes her oyunda 1000 puanla Bronz'dan başlar.
- Bir oyunda dereceli, **o oyunda** 3 derecesiz maçtan sonra açılır.
- Puzzle derecelisi 24/48/100/300 parça, resim rastgele; 4 kişilik maçta +30/+13/-3/-20 (büyük puzzle'da biraz daha fazla).
- Herkes 100 altın ve ücretsiz Arena Çerçevesi ile başlar.
- Hafıza Kartları: 16/24/36/64 kart; dereceli 16/24/36.
- Girişte 10 dakikada 5 hatalı deneme sınırı vardır.

**Altın satın alma** (`src/shop/coin-packages.ts`): Her alım `purchases` tablosuna sipariş olarak yazılır.
`ALLOW_DEV_PURCHASES=true` iken ödeme alınmadan tamamlanır (provider `dev`). Steam sürümünde bu bayrak kapatılacak ve
akış Steam mikro işlemlerine (InitTxn → Steam overlay onayı → FinalizeTxn) bağlanacak; altın ancak FinalizeTxn başarılı olunca eklenecek.

## Yapı

```
src/app/
  games/jigsaw/core/     Saf TS: seed'den kesim, dağıtım, isabet testi (ileride sunucu ile ortak)
  games/jigsaw/render/   PixiJS motoru: atlas, kabartma, gölge, sürükle-bırak, gruplama, kamera, efektler
  core/                  API istemcisi, oturum + authGuard, oyun kataloğu (games.ts), ses, botlar, resim temaları
  pages/lobby            Lobi: oyun seçimi (her kartta o oyundaki lig)
  pages/game             Oyun havuzu: Oyna / Sıralama / Rehber sekmeleri, oyuna özel rehber
  pages/play             Puzzle maç ekranı
  pages/memory           Hafıza Kartları maç ekranı (games/memory: seed'den deste)
  pages/profile, match, market, auth
```

Kısayollar (Puzzle): **P** önizleme · **G** hayalet resim · **E** kenarları topla · **F** sığdır · fare tekerleği yakınlaştırma.

## Yol haritası

1. ✅ Tek oyunculu puzzle + bot rakipler
2. ✅ Hesaplar, maç kaydı, XP, oyun başına lig, market, altın siparişleri (NestJS + Prisma + MySQL)
3. ✅ Hafıza Kartları, günlük ödül ve görevler · Sudoku Düellosu oyun motoru
4. Gerçek zamanlı çok oyunculu: Colyseus + Redis, eşleştirme
5. Electron + steamworks.js (Steam girişi, Steam mikro işlemleri, başarımlar, davet)
6. Günlük bulmaca, hayalet yarış

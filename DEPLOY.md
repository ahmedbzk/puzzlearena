# PuzzleArena'yı Oracle Cloud'a Kurma (Ücretsiz)

Bu rehber oyunu Oracle'ın **Always Free** (süresiz ücretsiz) sunucusuna kurar.
Sonunda oyun `http://SUNUCU_IP` adresinden herkese açık olur. İsteğe bağlı son adımda ücretsiz bir alan adı ve HTTPS de eklenir.

Sunucuda üç parça birlikte çalışır (hepsi Docker ile, tek komutla):

| Parça | Ne yapar |
|---|---|
| `db` | MariaDB veritabanı (bilgisayarındaki XAMPP'ın aynısı) |
| `api` | NestJS sunucusu: giriş, maçlar, odalar, Günün Oyunu |
| `web` | Oyun arayüzü. `/api` ve canlı maç bağlantısını API'ye yönlendirir |
| `phpmyadmin` | Veritabanını görmek için. İnternete kapalıdır, sadece SSH tüneliyle açılır |

Toplam süre: yaklaşık **45–60 dakika** (çoğu bekleme).

---

## 0. Kodu GitHub'a gönder

Sunucu kodu GitHub'dan çeker, yani **son hâlinin GitHub'da olması gerekir**.
Bilgisayarında proje klasöründe:

```powershell
git add -A
git commit -m "Sunucu kurulumu"
git push
```

> `server/.env` ve kökteki `.env` dosyaları `.gitignore` içinde, şifreler GitHub'a gitmez.

Depo **gizli (private)** ise 6. adımda sunucunun GitHub'a giriş yapabilmesi için bir token gerekecek:
GitHub → sağ üstte profil → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
Sadece `puzzlearena` deposunu seç, **Contents: Read-only** izni ver, oluşan token'ı bir yere kaydet.

---

## 1. Oracle hesabı aç

1. <https://www.oracle.com/cloud/free/> → **Start for free**.
2. E-posta, ülke (Türkiye), ad soyad. E-postana gelen bağlantıyla doğrula.
3. **Home Region (Ana bölge)**: ⚠️ **Sonradan değiştirilemez.** Ücretsiz sunucu sadece bu bölgede açılır.
   Türkiye'ye yakın olanlar: **Germany Central (Frankfurt)** veya **Netherlands Northwest (Amsterdam)**.
   Frankfurt çok popüler olduğu için bazen "kapasite yok" hatası verir; Amsterdam genelde daha rahattır.
4. Adres ve telefon bilgileri.
5. **Kredi kartı doğrulaması**: Kimlik doğrulama içindir. Küçük bir geçici çekim yapılıp iade edilir.
   Hesabı kendin **"Upgrade to Pay As You Go"** yapmadıkça para çekilmez.
6. Hesabın hazır olması birkaç dakika sürebilir. Hazır olunca Oracle Cloud konsoluna girersin.

---

## 2. Sunucuyu (sanal makine) oluştur

1. Konsolda sol üst menü (☰) → **Compute → Instances** → **Create instance**.
2. **Name**: `puzzlearena`
3. **Image and shape** bölümünde **Edit**:
   - **Image** → **Change image** → **Canonical Ubuntu** → **24.04** (en yeni Ubuntu sürümü) → Select.
   - **Shape** → **Change shape** → **Ampere** → **VM.Standard.A1.Flex**
     → **OCPU: 2**, **Memory: 12 GB** → Select.
     (Yanında *Always Free-eligible* yazmalı.)
4. **Networking**: "Create new virtual cloud network" ve "Create new public subnet" seçili kalsın.
   **Assign a public IPv4 address: Yes** olmalı.
5. **Add SSH keys**: **Generate a key pair for me** → **Save private key** butonuna bas.
   ⚠️ İnen `.key` dosyası sunucunun anahtarıdır. **Kaybedersen sunucuya giremezsin.** Güvenli bir yere sakla, kimseyle paylaşma.
6. **Boot volume**: dokunma (varsayılan 50 GB yeterli, ücretsiz limit 200 GB).
7. **Create**. Birkaç dakika içinde durum **RUNNING** olur.
8. Instance sayfasında **Public IP address** değerini not al. Bundan sonra `SUNUCU_IP` dediğim yer bu.

> **"Out of capacity / Out of host capacity" hatası alırsan:** Bölgede o an boş ARM makinesi yok demektir.
> Şunları dene: farklı bir **Availability Domain** seç (AD-1 / AD-2 / AD-3), 1 OCPU + 6 GB dene, ya da birkaç saat sonra tekrar dene.

---

## 3. Oracle tarafında portları aç (80 ve 443)

Varsayılan olarak sadece SSH (22) açıktır. Oyun için web portlarını açmak gerekiyor.

1. Instance sayfasında **Primary VNIC** bölümündeki **Subnet** bağlantısına tıkla.
2. **Security Lists** → **Default Security List for ...** → **Add Ingress Rules**.
3. İlk kural:
   - Source CIDR: `0.0.0.0/0`
   - IP Protocol: `TCP`
   - Destination Port Range: `80`
4. **+ Another Ingress Rule** ile ikinci kural: aynısı, port `443`.
5. **Add Ingress Rules**.

---

## 4. Sunucuya bağlan (Windows)

1. İndirdiğin anahtarı sabit bir yere taşı ve adını kısalt. PowerShell'de:

   ```powershell
   mkdir $env:USERPROFILE\.ssh -Force
   Move-Item $env:USERPROFILE\Downloads\ssh-key-*.key $env:USERPROFILE\.ssh\oracle-puzzlearena.key
   ```

2. Windows, anahtar dosyasının izinleri çok açıksa bağlanmayı reddeder. İzinleri sadece sana ait yap:

   ```powershell
   icacls "$env:USERPROFILE\.ssh\oracle-puzzlearena.key" /inheritance:r
   icacls "$env:USERPROFILE\.ssh\oracle-puzzlearena.key" /grant:r "$($env:USERNAME):(R)"
   ```

3. Bağlan (`SUNUCU_IP` yerine kendi IP'ni yaz):

   ```powershell
   ssh -i $env:USERPROFILE\.ssh\oracle-puzzlearena.key ubuntu@SUNUCU_IP
   ```

   İlk bağlantıda "Are you sure you want to continue connecting?" sorusuna `yes` yaz.
   Satırın başında `ubuntu@puzzlearena:~$` görüyorsan sunucunun içindesin. Bundan sonraki komutlar **sunucuda** çalışır.

---

## 5. Sunucuyu hazırla (güvenlik duvarı + Docker)

Oracle'ın Ubuntu imajında, 3. adımdaki kurallardan ayrı olarak bir de makinenin kendi güvenlik duvarı var. Onda da 80 ve 443'ü aç:

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

Sistemi güncelle ve Docker'ı kur:

```bash
sudo apt-get update && sudo apt-get upgrade -y
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
exit
```

`exit` ile çıktıktan sonra 4. adımdaki `ssh ...` komutuyla **tekrar bağlan** (Docker yetkisinin geçerli olması için).
Kontrol et:

```bash
docker --version
docker compose version
```

---

## 6. Oyunu indir ve ayarlarını oluştur

```bash
git clone https://github.com/ahmedbzk/puzzlearena.git
cd puzzlearena
```

> Depo gizliyse kullanıcı adı olarak GitHub kullanıcı adını, **şifre olarak 0. adımdaki token'ı** yaz.

Şimdi gizli ayar dosyasını (`.env`) oluştur. Bu komut şifreleri **rastgele ve güçlü** üretir, IP'yi de kendisi bulur. Olduğu gibi yapıştır:

```bash
cat > .env <<EOF
PUBLIC_URL=http://$(curl -s https://ifconfig.me)
SITE_ADDRESS=:80
DB_PASSWORD=$(openssl rand -hex 16)
DB_ROOT_PASSWORD=$(openssl rand -hex 16)
JWT_SECRET=$(openssl rand -hex 32)
EOF
chmod 600 .env
cat .env
```

`PUBLIC_URL=http://SUNUCU_IP` satırının senin IP'nle aynı olduğunu kontrol et.
Bu dosyayı **kimseyle paylaşma**. İçindeki `DB_ROOT_PASSWORD` phpMyAdmin girişinde lazım olacak.

---

## 7. Başlat

```bash
docker compose up -d --build
```

İlk seferde arayüz ve API sunucuda derlendiği için **5–15 dakika** sürer. Sonraki güncellemeler daha hızlıdır.

Bitince durumu kontrol et:

```bash
docker compose ps
docker compose logs api --tail 30
```

`api` loglarında şunları görmelisin:

- `All migrations have been successfully applied.` (veritabanı tabloları kuruldu)
- `Nest application successfully started`

Tarayıcıda **`http://SUNUCU_IP`** adresini aç. Giriş ekranı geliyorsa oyun yayında 🎉

> Sunucudaki veritabanı **sıfırdan** başlar. Bilgisayarındaki hesaplar oraya taşınmaz, yeni hesap aç.

---

## Günlük kullanım

Hepsi sunucuda, `~/puzzlearena` klasöründe çalıştırılır (`cd ~/puzzlearena`).

| İş | Komut |
|---|---|
| **Güncelleme** (GitHub'a yeni kod gönderdikten sonra) | `git pull && docker compose up -d --build` |
| Durum | `docker compose ps` |
| API logları (canlı, çıkmak için Ctrl+C) | `docker compose logs -f api` |
| Yeniden başlat | `docker compose restart api` |
| Durdur | `docker compose down` (veriler silinmez) |
| Yedek al | `docker compose exec db sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" puzzlearena' > yedek-$(date +%F).sql` |

> ⚠️ `docker compose down -v` komutundaki **`-v` veritabanını siler.** Kullanma.

### Gece yedeği (bir kez kur)

Veritabanı her gece 03:30'da `~/backups` klasörüne yedeklenir, son 14 gün saklanır:

```bash
chmod +x ~/puzzlearena/deploy/backup.sh && mkdir -p ~/backups
(crontab -l 2>/dev/null; echo "30 3 * * * $HOME/puzzlearena/deploy/backup.sh >> $HOME/backups/backup.log 2>&1") | crontab -
~/puzzlearena/deploy/backup.sh   # hemen bir tane al, çalıştığını gör
```

Geri yüklemek için komut `deploy/backup.sh` dosyasının başında yazıyor.

### phpMyAdmin (veritabanını görmek)

phpMyAdmin güvenlik için internete kapalı. Bilgisayarından **tünel** açarak girersin. PowerShell'de:

```powershell
ssh -i $env:USERPROFILE\.ssh\oracle-puzzlearena.key -L 8080:localhost:8080 ubuntu@SUNUCU_IP
```

Bu pencere açıkken tarayıcıda <http://localhost:8080> → Kullanıcı: `root`, Şifre: sunucudaki `.env` içindeki `DB_ROOT_PASSWORD`.
`v_mac_ozet`, `v_oyuncu_ozet`, `v_gunun_oyunu` gibi görünümler burada da var.

---

## 8. (İsteğe bağlı) Ücretsiz alan adı + HTTPS

IP adresiyle oyun çalışır, ama HTTPS olmadan tarayıcı bazı özellikleri kısıtlar (ör. oda kodunu **Kopyala** butonu) ve adres "Güvenli değil" görünür.
Ücretsiz bir alt alan adıyla bunu çözebilirsin:

1. <https://www.duckdns.org> → GitHub veya Google ile giriş yap.
2. Bir isim al (ör. `puzzlearena-test`) ve **current ip** kutusuna `SUNUCU_IP` yaz → **update ip**.
3. Sunucuda `.env` dosyasını düzenle:

   ```bash
   nano .env
   ```

   Şu iki satırı değiştir (kaydet: Ctrl+O, Enter; çık: Ctrl+X):

   ```
   PUBLIC_URL=https://puzzlearena-test.duckdns.org
   SITE_ADDRESS=puzzlearena-test.duckdns.org
   ```

4. Uygula:

   ```bash
   docker compose up -d
   ```

Caddy ücretsiz HTTPS sertifikasını (Let's Encrypt) **kendisi** alır ve yeniler. Birkaç saniye sonra <https://puzzlearena-test.duckdns.org> açılır.

---

## Sorun giderme

| Belirti | Çözüm |
|---|---|
| Tarayıcı `http://SUNUCU_IP` açılmıyor | 3. adım (Security List 80/443) ve 5. adım (iptables) yapıldı mı? `docker compose ps` ile `web` çalışıyor mu? |
| `ssh: Permission denied (publickey)` | Kullanıcı adı `ubuntu` olmalı. 4. adımdaki `icacls` komutlarını tekrar çalıştır. Doğru `.key` dosyasını gösterdiğinden emin ol. |
| `UNPROTECTED PRIVATE KEY FILE` | 4. adımdaki `icacls` komutları. |
| Giriş yapılıyor ama online odalar bağlanmıyor | `.env` içindeki `PUBLIC_URL`, tarayıcıdaki adresle **birebir** aynı olmalı (http/https dahil). Değiştirdikten sonra `docker compose up -d`. |
| `api` sürekli yeniden başlıyor | `docker compose logs api --tail 50` çıktısındaki hataya bak. |
| Derleme sırasında bellek hatası | 1 OCPU / 6 GB seçtiysen tekrar dene. Olmazsa instance'ı 2 OCPU / 12 GB yap. |
| Oracle "idle instance" e-postası | Oracle uzun süre neredeyse hiç kullanılmayan ücretsiz sunucuları geri alabilir. Oyunu düzenli kullanmak yeterli. |

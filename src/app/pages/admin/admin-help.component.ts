import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GameIconComponent } from '../../shared/game-icon.component';

/** One "how do I…" line: the situation, then where to click. */
export interface HelpTip {
  q: string;
  a: string;
}

export interface HelpPage {
  path: string;
  title: string;
  /** One line for the "where is what" map on the overview page. */
  what: string;
  tips: HelpTip[];
  /** Things that can go wrong; shown in amber. */
  warn?: string[];
}

/**
 * Short usage notes for every panel page, kept in one place so the overview map and the
 * per-page boxes never drift apart. Internal Turkish tool: texts are written directly.
 */
export const ADMIN_HELP: Record<string, HelpPage> = {
  users: {
    path: '/admin/oyuncular',
    title: 'Oyuncular',
    what: 'Bakiye düzeltme, enerji, eşya hediye/geri alma, yasaklama, yönetici yapma.',
    tips: [
      { q: 'Oyuncu "altınım/elmasım gitti" diyor', a: 'Adını ara → satıra tıkla → altın/elmas geçmişine bak. Haklıysa miktarı yaz → "Altın ekle/çıkar" ya da "Elmas ekle/çıkar". Eksi sayı düşürür.' },
      { q: 'Enerjisi bitti, beklemek istemiyor', a: 'Oyuncuyu aç → enerji sayısını yaz → "Enerjiyi ayarla".' },
      { q: 'Ödül ya da özür hediyesi vermek', a: 'Oyuncuyu aç → ürünü seç → "Hediye et". Yanlış verdiysen eşya listesinde "Geri al".' },
      { q: 'Hile, küfür, sahte hesap', a: 'Oyuncuyu aç → sebep yaz → "Yasakla". Hemen oyundan atılır, tekrar giremez. "Yasağı kaldır" ile geri alınır.' },
      { q: 'Birine panel yetkisi vermek', a: 'Sadece ana yönetici yapabilir: oyuncuyu aç → "Yönetici yap". Sayfayı yenileyince lobi menüsünde Yönetim çıkar.' },
      { q: 'Sohbette küfür, taciz, reklam', a: 'Oyuncuyu aç → "Genel sohbet" satırından 1 saat / 1 gün / 1 hafta sustur. Arkadaş mesajları etkilenmez. Tekrarlarsa yasakla. Genel sohbette tek mesajı silmek için mesajın yanındaki ×.' },
      { q: 'Şifresini unuttu', a: 'E-postası varsa giriş ekranındaki "Şifremi unuttum" ile kendisi sıfırlar. E-postası yoksa: hesabın gerçekten onun olduğundan emin ol → oyuncuyu aç → "Şifre sıfırla". Çıkan geçici şifreyi ona ilet; giriş yapınca Ayarlar → Hesap\'tan değiştirsin.' },
    ],
    warn: ['Yönetici panelde her şeyi değiştirebilir; sadece güvendiğin kişiye ver.', 'Ana yönetici, sunucudaki ADMIN_USERNAMES ayarında yazan hesaptır. Diğer yöneticiler onun ve birbirlerinin hesabına dokunamaz, yönetici veremez/alamaz.', 'Her işlem İşlem Kaydı\'na yazılır.', 'Geçici şifre sadece bir kez gösterilir; sayfayı kapatmadan kopyala.'],
  },
  reports: {
    path: '/admin/sikayetler',
    title: 'Şikâyetler',
    what: 'Oyuncuların oyun içinden gönderdiği şikâyetler (hile, küfür, uygunsuz isim).',
    tips: [
      { q: 'Menüde kırmızı sayı var', a: 'Açık şikâyet sayısıdır. Şikâyetler → en çok şikâyet alan oyuncudan başla.' },
      { q: 'Şikâyet haklı', a: 'Oyuncu adına tıkla → oyuncu sayfasında sebep yaz → "Yasakla" → geri dön → "Hepsini kapat".' },
      { q: 'Şikâyet haksız / boş', a: '"Kapat" yeter. Aynı kişi sürekli boş şikâyet atıyorsa onun da oyuncu sayfasına bak.' },
    ],
    warn: ['Kapatmak oyuncuya bir şey yapmaz; sadece listeden düşer.', 'Bir oyuncu günde en fazla 20 şikâyet gönderebilir.'],
  },
  mail: {
    path: '/admin/posta',
    title: 'Posta & Hediye',
    what: 'Herkese ya da seçili oyunculara mesaj ve hediye (altın, elmas, enerji, eşya).',
    tips: [
      { q: 'Bakım sonrası özür hediyesi', a: 'Kime: Tüm oyuncular → başlık + mesaj yaz → örn. 200 altın → Herkese gönder.' },
      { q: 'Tek bir oyuncuya telafi', a: 'Kime: Belirli oyuncular → kullanıcı adını yaz → hediyeyi ekle → Gönder.' },
      { q: 'Duyuru (hediyesiz)', a: 'Hediye alanlarını 0 bırak; sadece mesaj gider.' },
      { q: 'Yanlış gönderdim', a: 'Gönderilenler listesinde "Sil". Henüz almamış olanlar artık göremez.' },
    ],
    warn: ['Alınmış hediyeler silinse de geri alınmaz.', '"Tüm oyuncular" mesajını sonradan kayıt olanlar görmez.', 'Başlığı diğer dillerde boş bırakırsan o oyunculara Türkçe görünür.'],
  },
  analytics: {
    path: '/admin/analiz',
    title: 'Analiz',
    what: 'Günlük aktif oyuncu, oyuncu tutma (D1/D3/D7) ve altın/elmas akışı.',
    tips: [
      { q: 'D1 / D7 ne demek?', a: 'O gün kayıt olanların yüzde kaçı 1 (ya da 7) gün sonra tekrar girdi. D1 %30+, D7 %10+ iyi sayılır.' },
      { q: 'Ekonomi şişiyor mu?', a: 'Altın akışında kazanılan (mavi) sürekli harcanandan (turuncu) çok fazlaysa ödülleri düşür ya da markete yeni ürün ekle.' },
      { q: 'Hangi ödül çok para dağıtıyor?', a: '"Nereden geldi" tablosuna bak; en üstteki kaynağı Oyun Ayarları → Ekonomi\'den ayarla.' },
    ],
    warn: ['Bugünün sayıları gün bitene kadar eksik görünür.', 'Henüz 7 günü dolmamış kayıt günlerinde D7 boş ("—") kalır.'],
  },
  items: {
    path: '/admin/urunler',
    title: 'Mağaza Ürünleri',
    what: 'Avatar, çerçeve, masa, ifade: fiyat, ad, görünüm, nadirlik, satışta olup olmadığı.',
    tips: [
      { q: 'Fiyat değiştirmek', a: 'Ürüne tıkla → Altın fiyatı / Elmas fiyatı → Kaydet. Daha önce alanlar etkilenmez.' },
      { q: 'Ürünü satıştan kaldırmak', a: 'Ürüne tıkla → "Markette satışta" işaretini kaldır → Kaydet. Satın almış olanlarda kalır.' },
      { q: 'Kendi çizimimle yeni ürün', a: 'Önce Görseller & İkonlar\'dan resmi yükle → burada "+ Yeni ürün" → Görünüm\'den resmi seç → Kaydet.' },
      { q: 'Ücretsiz / sadece elmasla ürün', a: 'Altın 0 + elmas boş = herkese ücretsiz. Altın 0 + elmas fiyatı = sadece elmasla.' },
      { q: 'Ürün adını başka dilde düzeltmek', a: 'Diller & Metinler → "item.<ürün kodu>.name" metni.' },
      { q: 'Bir ürünü bozdum', a: 'Ürüne tıkla → "Kod tanımına dön" ilk haline getirir.' },
    ],
    warn: ['Market açıkken fiyatı değiştirirsen eski fiyatı gören oyuncu "Fiyat değişti" uyarısı alır; para fazla kesilmez.'],
  },
  packages: {
    path: '/admin/paketler',
    title: 'Paketler & Fiyatlar',
    what: 'Gerçek parayla altın/elmas paketleri ve elmasla altın teklifleri.',
    tips: [
      { q: 'Paket miktarı, bonusu ya da rozeti', a: 'Satırdaki alanı değiştir → Kaydet. Sıra için ↑ ↓.' },
      { q: 'Elmasla altın teklifi eklemek', a: '"Elmasla altın teklifleri" → "+ Teklif ekle" → elmas ve altın miktarını yaz → Kaydet.' },
      { q: 'Kaydetmeden önce vazgeçtim', a: '"Değişiklikleri geri al". Tamamen ilk hale: "Varsayılan paketlere dön".' },
    ],
    warn: [
      'Gerçek para satışı şu an kapalı; markette "Yakında" görünür. Mağaza (Google/Apple) doğrulaması bağlanmadan açılmamalı.',
      'Mağaza sürümlerinde fiyatı mağazanın paneli belirler; paket kodunu (ör. gems-330) değiştirme.',
    ],
  },
  campaigns: {
    path: '/admin/kampanyalar',
    title: 'Kampanyalar',
    what: 'Tarihli duyuru, açılış penceresi, indirim ve çift ödül etkinlikleri.',
    tips: [
      { q: 'Hafta sonu çift altın/XP', a: '"+ Yeni kampanya" → Tür: Ödül çarpanı (boost) → çarpan 200 → başlangıç/bitiş → Kaydet.' },
      { q: 'Markette indirim', a: 'Tür: İndirim / bonus (sale) → Ürün indirimi % → hedefleri işaretle (hepsi için ek kutuya *) → Kaydet.' },
      { q: 'Duyuru yapmak', a: 'Tür: Lobi kartı (lobide durur) ya da Açılış penceresi (her oyuncuya bir kez çıkar). Başlık/metni her dil için yaz.' },
      { q: 'Kampanyayı erken bitirmek', a: 'Bitiş tarihini şimdiye çek ya da "Sil".' },
      { q: 'Geçen ayki kampanyayı tekrarlamak', a: 'Listede "Kopyala" → tarihleri değiştir → Kaydet.' },
    ],
    warn: ['Hedef seçilmemiş indirim hiçbir şeye uygulanmaz.', 'Saat gelince kendisi başlar ve biter; kaydetmeden önce Önizleme\'ye bak.'],
  },
  i18n: {
    path: '/admin/ceviriler',
    title: 'Diller & Metinler',
    what: 'Oyundaki her yazı ve dil: yazım hatası düzeltme, yeni dil ekleme.',
    tips: [
      { q: 'Oyunda bir yazım hatası gördüm', a: 'Hatalı kelimeyi ara → dili seç → kutuyu düzelt → Kaydet. Birkaç dakikada açık oyunlara gelir.' },
      { q: 'Değiştirdiğim metni eski haline döndürmek', a: 'Kutuyu boşalt → Kaydet. Uygulamadaki metin geri gelir.' },
      { q: 'Yeni dil eklemek', a: '"+ Dil ekle" → "JSON dışa aktar" → çevirt → "JSON içe aktar". Çevrilmeyen yerler İngilizce görünür.' },
    ],
    warn: ['{n}, {coins} gibi süslü parantezli parçaları silme; oraya sayı gelir.'],
  },
  assets: {
    path: '/admin/gorseller',
    title: 'Görseller & İkonlar',
    what: 'Resim yükleme ve oyundaki ikonları değiştirme.',
    tips: [
      { q: 'Resim yüklemek', a: '"Görsel yükle" → dosyayı seç. WEBP, saydam arka plan, kare, en az 256×256 önerilir (en fazla 3 MB).' },
      { q: 'Bir ikonu değiştirmek', a: 'Oyun ikonları listesinde ikonu bul → yüklediğin resmi seç → "İkonları kaydet". Oyunun her yerinde değişir.' },
      { q: 'İkonu eski haline döndürmek', a: 'İkonun yanında "Varsayılan" → "İkonları kaydet".' },
    ],
    warn: ['Bir üründe ya da kampanyada kullanılan resmi silersen orada boş görünür.'],
  },
  settings: {
    path: '/admin/ayarlar',
    title: 'Oyun Ayarları',
    what: 'Bakım modu, oyun/mod açma-kapama, market ve kayıt anahtarları, ekonomi ve enerji.',
    tips: [
      { q: 'Sunucuda sorun var / güncelleme yapacağım', a: '"Bakım modu"nu işaretle → mesaj yaz → Anahtarları kaydet. Sen yönetici olarak girip test edebilirsin, bitince kaldır.' },
      { q: 'Bir oyunda ya da modda hata çıktı', a: 'O oyunun/modun işaretini kaldır → kaydet. Oyuncular "Yakında"/kapalı görür, sunucu da başlatmaz. Düzelince tekrar aç.' },
      { q: 'Markette yanlış fiyat fark ettim', a: 'Önce "Market açık"ı kapat → fiyatı düzelt → tekrar aç.' },
      { q: 'Çok sayıda sahte kayıt geliyor', a: '"Yeni kayıtlar açık"ı geçici olarak kapat.' },
      { q: 'Oyun çok kolay/zor ilerliyor', a: 'Ekonomi: maç altın/XP % (100 = normal), günlük ödül, enerji süresi, sezon bileti → Ekonomiyi kaydet.' },
      { q: 'Davet ödülünü değiştirmek', a: 'Ekonomi → Davet ödülü: yeni gelenin altını, davet edenin altın/elması, gereken seviye ve kişi başı sınır → Ekonomiyi kaydet.' },
    ],
    warn: ['Turuncu çizgili alanlar varsayılandan farklıdır. Bozduysan "Varsayılana dön".', 'Açık oyunlar yeni ayarı en geç 3 dakikada alır.'],
  },
  quests: {
    path: '/admin/gorevler',
    title: 'Görevler',
    what: 'Günlük/haftalık/aylık görev havuzları: hedef, ödül, yeni görev.',
    tips: [
      { q: 'Görev ödülünü ya da hedefini değiştirmek', a: 'Dönem sekmesini seç → sayıyı değiştir → "Görevleri kaydet".' },
      { q: 'Yeni görev eklemek', a: '"+ Görev ekle" → türü, hedefi ve ödülü seç → başlık yaz → kaydet. Diğer diller: "quest.<kod>.title".' },
    ],
    warn: ['Her havuzda en az 3 görev olmalı.', 'Değişiklik yeni dönemde (ya da oyuncu görev panelini açınca) görünür.'],
  },
  purchases: {
    path: '/admin/satin-almalar',
    title: 'Satın Almalar',
    what: 'Gerçek para siparişleri ve iade.',
    tips: [
      { q: 'Oyuncu iade istedi / ödeme hatalı', a: 'Oyuncu adıyla ara → siparişte "İade". Verdiğimiz altın/elması geri alır; harcadıysa bakiyesi eksiye düşer.' },
    ],
    warn: ['Şu an sadece "dev" test siparişleri olabilir; gerçek para alınmıyor.'],
  },
  errors: {
    path: '/admin/hatalar',
    title: 'Hatalar',
    what: 'Oyuncuların tarayıcısında ve Android uygulamasında çıkan program hataları.',
    tips: [
      { q: 'Hangisine önce bakmalı?', a: 'Sayısı yüksek ve yakın tarihli olanlara. Satıra tıkla → hatanın nerede çıktığını gör.' },
      { q: 'Düzelttim, ne yapayım?', a: '"Çözüldü" ile sil. Hata yine çıkarsa satır yeniden gelir.' },
    ],
  },
  logs: {
    path: '/admin/kayitlar',
    title: 'İşlem Kaydı',
    what: 'Panelde kim, ne zaman, neyi değiştirdi.',
    tips: [
      { q: 'Bir ayar bozuldu, kim değiştirdi?', a: 'Listede satıra tıkla → ne değiştiğini gör → ilgili sayfadan elle düzelt.' },
    ],
  },
};

/** Collapsible "how do I…" box shown under a panel page's lead text. */
@Component({
  selector: 'app-admin-help',
  standalone: true,
  imports: [GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (help(); as h) {
      <details class="adm-help">
        <summary>💡 Bu sayfada ne yapılır? <span class="muted">· sık düzeltmeler</span></summary>
        <ul>
          @for (t of h.tips; track t.q) {
            <li><b>{{ t.q }}:</b>&nbsp;{{ t.a }}</li>
          }
        </ul>
        @for (w of h.warn ?? []; track w) {
          <p class="warn"><app-icon name="report" [size]="18" /> {{ w }}</p>
        }
      </details>
    }
  `,
})
export class AdminHelpComponent {
  readonly page = input.required<string>();
  readonly help = computed(() => ADMIN_HELP[this.page()]);
}

/** Overview map: every page, what it changes, and the most common fix there. */
@Component({
  selector: 'app-admin-help-map',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card adm-map">
      <h2 style="margin-top: 0">🧭 Ne nerede?</h2>
      <div class="grid cols-2">
        <div>
          <h3>Acil durumlar</h3>
          <ul>
            <li><b>Oyunda büyük hata / sunucu sorunu:</b>&nbsp;<a routerLink="/admin/ayarlar">Oyun Ayarları</a> → Bakım modu.</li>
            <li><b>Tek bir oyun ya da mod bozuk:</b>&nbsp;<a routerLink="/admin/ayarlar">Oyun Ayarları</a> → o oyunu/modu kapat.</li>
            <li><b>Markette yanlış fiyat:</b>&nbsp;<a routerLink="/admin/ayarlar">Oyun Ayarları</a> → Market açık işaretini kaldır, sonra <a routerLink="/admin/urunler">Mağaza Ürünleri</a>'nden düzelt.</li>
            <li><b>Hileci / küfürbaz oyuncu:</b>&nbsp;<a routerLink="/admin/oyuncular">Oyuncular</a> → Yasakla.</li>
            <li><b>Oyuncu kaybettiğini söylüyor:</b>&nbsp;<a routerLink="/admin/oyuncular">Oyuncular</a> → geçmişe bak → bakiye düzelt.</li>
            <li><b>Bir ayarı kim bozdu:</b>&nbsp;<a routerLink="/admin/kayitlar">İşlem Kaydı</a>.</li>
          </ul>
        </div>
        <table>
          @for (p of pages; track p.path) {
            <tr><td style="white-space: nowrap"><a [routerLink]="p.path">{{ p.title }}</a></td><td class="muted">{{ p.what }}</td></tr>
          }
        </table>
      </div>
      <p class="note">Her sayfanın üstündeki "💡 Bu sayfada ne yapılır?" kutusuna tıklayınca o sayfanın sık düzeltmeleri açılır.</p>
    </div>
  `,
})
export class AdminHelpMapComponent {
  readonly pages = Object.values(ADMIN_HELP);
}

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { APP_VERSION } from '../../core/live/app-version';
import { AdminApi, GAME_LABEL, KIND_LABEL, LocalText } from './admin-api.service';
import { LocalTextComponent } from './local-text.component';

interface Economy {
  signupCoins: number;
  energyMax: number;
  energyRegenMinutes: number;
  energyHardCap: number;
  energyOffers: { coins: { energy: number; coins: number }; gems: { energy: number; gems: number } };
  dailyRewards: number[];
  matchCoinPct: number;
  matchXpPct: number;
  passPremiumGems: number;
  passXpPerTier: number;
  weeklyQuestGems: number;
  dailyDay7Gems: number;
  rankedQuestMin: number;
  tournamentGems: number[];
  tournamentCoins: number;
  seasonEndCoins: Record<string, number>;
  attackCost: number;
  referral?: { inviteeCoins: number; inviterCoins: number; inviterGems: number; level: number; maxRewards: number };
}

interface Flags {
  maintenance: { on: boolean; message: LocalText };
  minVersion: Record<string, string>;
  storeUrls: Record<string, string>;
  games: Record<string, boolean>;
  modes: Record<string, boolean>;
  market: boolean;
  registration: boolean;
}

interface Live {
  values: { economy: Economy; flags: Flags };
  defaults: { economy: Economy; flags: Flags };
}

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule, LocalTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Oyun Ayarları</h1>
    <p class="lead">Oyunun kuralları ve anahtarları. Her bölüm ayrı kaydedilir; turuncu çizgili alanlar varsayılandan farklıdır.</p>
    <app-admin-help page="settings" />

    @if (flags(); as f) {
      <div class="card">
        <h2 style="margin-top: 0">Anahtarlar</h2>
        <div class="grid cols-2">
          <div>
            <label class="chk" [class.changed]="f.maintenance.on"><input type="checkbox" [(ngModel)]="f.maintenance.on" /> <b>Bakım modu</b> (oyuncular oyuna giremez, maç başlatamaz; yöneticiler girebilir)</label>
            <div class="f" style="margin-top: 8px"><span class="note">Bakım mesajı</span><app-local-text [(value)]="f.maintenance.message" [multiline]="true" /></div>
          </div>
          <div class="grid" style="align-content: start">
            <label class="chk"><input type="checkbox" [(ngModel)]="f.registration" /> Yeni kayıtlar açık</label>
            <label class="chk"><input type="checkbox" [(ngModel)]="f.market" /> Market açık (satın alma yapılabilir)</label>
          </div>
        </div>

        <h2>Oyunlar</h2>
        <div class="row">
          @for (g of gameIds; track g) {
            <label class="chk" [class.changed]="f.games[g] === false"><input type="checkbox" [(ngModel)]="f.games[g]" /> {{ gameLabel[g] }}</label>
          }
        </div>
        <p class="note">Kapalı oyun "Yakında" olarak kilitli görünür.</p>

        <h2>Oyun modları</h2>
        <div class="row">
          @for (m of modeIds; track m) {
            <label class="chk" [class.changed]="f.modes[m] === false"><input type="checkbox" [(ngModel)]="f.modes[m]" /> {{ kindLabel[m] }}</label>
          }
        </div>
        <p class="note">Kapalı mod seçim ekranında görünmez ve sunucu da başlatmayı reddeder.</p>

        <h2>Zorunlu güncelleme (mağaza sürümleri)</h2>
        <p class="note">Bu sürümden eski uygulamalar "Güncelle" ekranında durur. 0 = sınır yok. Şu anki uygulama sürümü: {{ appVersion }}</p>
        <table>
          <tr><th>Platform</th><th>En düşük sürüm</th><th>Mağaza adresi (Güncelle butonu)</th></tr>
          @for (p of platforms; track p.id) {
            <tr>
              <td>{{ p.label }}</td>
              <td><input [(ngModel)]="f.minVersion[p.id]" style="width: 100px" placeholder="1.0.0" /></td>
              <td>@if (p.id !== 'web') {<input [(ngModel)]="f.storeUrls[p.id]" style="width: 100%" [placeholder]="p.hint" />} @else {<span class="muted">web her zaman güncel</span>}</td>
            </tr>
          }
        </table>
        <div class="row" style="margin-top: 14px">
          <button class="primary" (click)="save('flags', f)">Anahtarları kaydet</button>
          <button class="danger" (click)="reset('flags')">Varsayılana dön</button>
        </div>
      </div>
    }

    @if (eco(); as e) {
      <div class="card" style="margin-top: 16px">
        <h2 style="margin-top: 0">Ekonomi</h2>
        <div class="form">
          <label class="f" [class.changed]="diff('signupCoins')">Yeni hesaba hediye altın<input type="number" min="0" [(ngModel)]="e.signupCoins" /><small>Yeni kayıt olan herkese bir kez verilir.</small></label>
          <label class="f" [class.changed]="diff('matchCoinPct')">Maç altın ödülü %<input type="number" min="0" [(ngModel)]="e.matchCoinPct" /><small>100 = normal. 150 = maçlardan %50 fazla altın.</small></label>
          <label class="f" [class.changed]="diff('matchXpPct')">Maç XP ödülü %<input type="number" min="0" [(ngModel)]="e.matchXpPct" /><small>100 = normal. Seviye atlama hızını belirler.</small></label>
          <label class="f" [class.changed]="diff('attackCost')">Düello sabotaj bedeli (enerji)<input type="number" min="0" [(ngModel)]="e.attackCost" /><small>Çevrimiçi düelloda rakibe sabotaj atmanın enerji bedeli.</small></label>
        </div>
        <h2>Enerji</h2>
        <div class="form">
          <label class="f" [class.changed]="diff('energyMax')">Üst sınır<input type="number" min="1" [(ngModel)]="e.energyMax" /><small>Kendiliğinden dolan enerji bu sayıda durur.</small></label>
          <label class="f" [class.changed]="diff('energyRegenMinutes')">+1 enerji süresi (dakika)<input type="number" min="1" [(ngModel)]="e.energyRegenMinutes" /><small>Kaç dakikada 1 enerji dolar.</small></label>
          <label class="f" [class.changed]="diff('energyHardCap')">Satın alınan enerji en fazla<input type="number" min="1" [(ngModel)]="e.energyHardCap" /><small>Satın alarak çıkılabilecek en yüksek enerji.</small></label>
          <label class="f">Altınla: kaç enerji<input type="number" min="1" [(ngModel)]="e.energyOffers.coins.energy" /></label>
          <label class="f">Altınla: kaç altın<input type="number" min="0" [(ngModel)]="e.energyOffers.coins.coins" /></label>
          <label class="f">Elmasla: kaç enerji<input type="number" min="1" [(ngModel)]="e.energyOffers.gems.energy" /></label>
          <label class="f">Elmasla: kaç elmas<input type="number" min="0" [(ngModel)]="e.energyOffers.gems.gems" /></label>
        </div>
        <p class="note">Altınla enerji fiyatı, tek maçın verdiği en yüksek altından fazla olmalı; yoksa oyuncular altını enerjiye çevirip sonsuz döngü kurar.</p>
        <h2>Günlük giriş ödülü (altın)</h2>
        <p class="note">Oyuncu her gün girip "Günlük Ödül"ü aldıkça sıradaki günün altınını alır; son günden sonra başa döner.</p>
        <div class="row">
          @for (d of e.dailyRewards; let i = $index; track i) {
            <label class="f">{{ i + 1 }}. gün<input class="num" type="number" min="0" [(ngModel)]="e.dailyRewards[i]" /></label>
          }
          <button class="small" (click)="e.dailyRewards.push(50)">+ gün</button>
          @if (e.dailyRewards.length > 1) {<button class="small danger" (click)="e.dailyRewards.pop()">− gün</button>}
        </div>
        <h2>Sezon bileti</h2>
        <div class="form">
          <label class="f" [class.changed]="diff('passPremiumGems')">Premium bilet fiyatı (elmas)<input type="number" min="0" [(ngModel)]="e.passPremiumGems" /><small>Sezon biletinin premium ödül yolunu açma bedeli.</small></label>
          <label class="f" [class.changed]="diff('passXpPerTier')">Kademe başına XP<input type="number" min="1" [(ngModel)]="e.passXpPerTier" /><small>Bir kademe atlamak için gereken XP. Büyürse bilet zorlaşır.</small></label>
          @for (t of tierNames(e); track t) {
            <label class="f">Sezon sonu · {{ t }} ligi altını<input type="number" min="0" [(ngModel)]="e.seasonEndCoins[t]" /></label>
          }
        </div>
        <h2>Elmas akışı ve turnuva</h2>
        <p class="note">Oyunculara düzenli, küçük elmas kaynakları. Elmasın tek kaynağı satın alma olmasın diye.</p>
        <div class="form">
          <label class="f" [class.changed]="diff('weeklyQuestGems')">Haftalık görev bonusu (elmas)<input type="number" min="0" [(ngModel)]="e.weeklyQuestGems" /><small>Haftanın 3 görevi de alınınca verilir.</small></label>
          <label class="f" [class.changed]="diff('dailyDay7Gems')">Günlük ödül 7. gün (elmas)<input type="number" min="0" [(ngModel)]="e.dailyDay7Gems" /><small>Seri 7. güne ulaşınca altına ek olarak.</small></label>
          <label class="f" [class.changed]="diff('rankedQuestMin')">Dereceli görev eşiği<input type="number" min="0" [(ngModel)]="e.rankedQuestMin" /><small>Son 7 günde bu kadar dereceli maç oynanmadıysa dereceli görevi çıkmaz (rakip bulunamayan görev olmasın).</small></label>
          <label class="f" [class.changed]="diff('tournamentCoins')">Turnuva katılım altını<input type="number" min="0" [(ngModel)]="e.tournamentCoins" /><small>Cumartesi turnuvasında puan alan herkese.</small></label>
          @for (g of e.tournamentGems; track i; let i = $index) {
            <label class="f" [class.changed]="diff('tournamentGems')">Turnuva {{ i + 1 }}. elması<input type="number" min="0" [(ngModel)]="e.tournamentGems[i]" /></label>
          }
        </div>
        @if (e.referral; as r) {
          <h2>Davet ödülü</h2>
          <p class="note">Oyuncu Arkadaşlar → Davet sekmesinden linkini paylaşır. Linkle kayıt olan hemen altın alır; davet eden, yeni oyuncu belirlenen seviyeye gelince ödülünü kendisi alır.</p>
          <div class="form" [class.changed]="diff('referral')">
            <label class="f">Yeni gelenin altını<input type="number" min="0" [(ngModel)]="r.inviteeCoins" /><small>Davet linkiyle kayıt olana hemen verilir.</small></label>
            <label class="f">Davet edenin altını<input type="number" min="0" [(ngModel)]="r.inviterCoins" /></label>
            <label class="f">Davet edenin elması<input type="number" min="0" [(ngModel)]="r.inviterGems" /></label>
            <label class="f">Gereken seviye<input type="number" min="1" [(ngModel)]="r.level" /><small>Sahte hesapla ödül toplanmasın diye yeni oyuncunun ulaşması gereken seviye.</small></label>
            <label class="f">Kişi başı en fazla ödül<input type="number" min="0" [(ngModel)]="r.maxRewards" /><small>Bir oyuncu en fazla bu kadar davet ödülü alabilir.</small></label>
          </div>
        }
        <div class="row" style="margin-top: 14px">
          <button class="primary" (click)="save('economy', e)">Ekonomiyi kaydet</button>
          <button class="danger" (click)="reset('economy')">Varsayılana dön</button>
        </div>
      </div>
    }
  `,
})
export class AdminSettingsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly eco = signal<Economy | null>(null);
  readonly flags = signal<Flags | null>(null);
  private defaults: Live['defaults'] | null = null;
  readonly appVersion = APP_VERSION;
  readonly gameIds = ['jigsaw', 'sudoku', 'memory'];
  readonly modeIds = ['bots', 'quick', 'ranked', 'duel', 'royale', 'private', 'daily', 'rush', 'dailyChallenge'];
  readonly gameLabel = GAME_LABEL;
  readonly kindLabel = KIND_LABEL;
  readonly platforms = [
    { id: 'web', label: 'Web', hint: '' },
    { id: 'android', label: 'Android (Google Play)', hint: 'https://play.google.com/store/apps/details?id=…' },
    { id: 'ios', label: 'iOS (App Store)', hint: 'https://apps.apple.com/app/id…' },
    { id: 'steam', label: 'Steam', hint: 'https://store.steampowered.com/app/…' },
  ];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const r = await this.api.run(this.api.get<Live>('live'));
    if (!r) return;
    this.defaults = r.defaults;
    this.eco.set(structuredClone(r.values.economy));
    this.flags.set(structuredClone(r.values.flags));
  }

  diff(key: keyof Economy): boolean {
    const e = this.eco();
    return !!e && !!this.defaults && JSON.stringify(e[key]) !== JSON.stringify(this.defaults.economy[key]);
  }

  tierNames(e: Economy): string[] {
    return Object.keys(e.seasonEndCoins);
  }

  async save(section: 'economy' | 'flags', value: Economy | Flags): Promise<void> {
    if (section === 'flags' && (value as Flags).maintenance.on && !confirm('Bakım modu açılacak: oyuncular oyuna giremez. Emin misin?')) return;
    const r = await this.api.run(this.api.put<Economy | Flags>('live/' + section, { value }), 'Kaydedildi; oyuna yansıyor.');
    if (r) (section === 'economy' ? this.eco : this.flags).set(structuredClone(r) as never);
  }

  async reset(section: 'economy' | 'flags'): Promise<void> {
    if (!confirm('Bu bölüm koddaki varsayılan değerlere dönsün mü?')) return;
    const r = await this.api.run(this.api.post<Economy | Flags>(`live/${section}/reset`), 'Varsayılana döndü.');
    if (r) (section === 'economy' ? this.eco : this.flags).set(structuredClone(r) as never);
  }
}

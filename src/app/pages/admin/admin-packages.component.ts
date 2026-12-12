import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { AdminApi, AdminItem, money } from './admin-api.service';
import { AssetPickerComponent } from './asset-picker.component';

interface Pack {
  id: string;
  name: string;
  amount: number;
  bonus: number;
  priceCents: number;
  badge?: string;
  image?: string;
  active: boolean;
}
interface Offer {
  id: string;
  name: string;
  coins: number;
  gems: number;
  badge?: string;
  image?: string;
  active: boolean;
}
type Text = Record<string, string>;
interface Bundle {
  id: string;
  name: Text;
  description: Text;
  itemIds: string[];
  gems: number;
  badge?: Text;
  image?: string;
  startsAt?: string;
  endsAt?: string;
  active: boolean;
}
interface Store {
  coinPackages: Pack[];
  gemPackages: Pack[];
  goldOffers: Offer[];
  bundles: Bundle[];
}

@Component({
  selector: 'app-admin-packages',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule, AssetPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Paketler, Kampanyalar & Fiyatlar</h1>
    <p class="lead">
      Gerçek parayla satılan altın ve elmas paketleri, elmasla alınan altın teklifleri. Kaydedince markette hemen değişir.
      <b>Mağaza sürümlerinde dikkat:</b> Google Play, App Store ve Steam'de fiyatı mağazanın kendi panelindeki ürün belirler.
      Paket kodu (ör. gems-330) mağazadaki ürün kimliğiyle aynı olmalı; buradaki fiyat sadece web için ve gösterim içindir.
    </p>
    <app-admin-help page="packages" />

    @if (store(); as s) {
      @for (sec of sections; track sec.key) {
        <h2>{{ sec.title }}</h2>
        <div class="table-wrap">
          <table>
            <tr><th>Kod</th><th>Ad</th><th class="num">{{ sec.unit }}</th><th class="num">Bonus</th><th class="num">Fiyat (USD)</th><th>Rozet</th><th>Görsel</th><th>Satışta</th><th></th></tr>
            @for (p of s[sec.key]; let i = $index; track i) {
              <tr>
                <td><input [(ngModel)]="p.id" style="width: 120px" /></td>
                <td><input [(ngModel)]="p.name" style="width: 150px" /></td>
                <td class="num"><input class="num" type="number" min="0" [(ngModel)]="p.amount" /></td>
                <td class="num"><input class="num" type="number" min="0" [(ngModel)]="p.bonus" /></td>
                <td class="num"><input class="num" type="number" min="0" step="0.01" [ngModel]="p.priceCents / 100" (ngModelChange)="p.priceCents = toCents($event)" /></td>
                <td><input [(ngModel)]="p.badge" placeholder="En popüler" style="width: 120px" /></td>
                <td><app-asset-picker [value]="p.image" (changed)="p.image = $event" /></td>
                <td><input type="checkbox" [(ngModel)]="p.active" /></td>
                <td><div class="row" style="gap: 4px; flex-wrap: nowrap">
                  <button class="small" (click)="move(s[sec.key], i, -1)" [disabled]="i === 0">↑</button>
                  <button class="small" (click)="move(s[sec.key], i, 1)" [disabled]="i === s[sec.key].length - 1">↓</button>
                  <button class="small danger" (click)="remove(s[sec.key], i)">Sil</button>
                </div></td>
              </tr>
            }
          </table>
        </div>
        <button class="small" style="margin-top: 8px" (click)="addPack(s[sec.key], sec.prefix)">+ Paket ekle</button>
        <p class="note">Oyuncuya {{ sec.unit.toLowerCase() }} + bonus verilir. Kod "{{ sec.prefix }}" ile başlamalı. En düşük: {{ cheapest(s[sec.key]) }}</p>
      }

      <h2>Elmasla altın teklifleri</h2>
      <div class="table-wrap">
        <table>
          <tr><th>Kod</th><th>Ad</th><th class="num">Altın</th><th class="num">Elmas</th><th>Rozet</th><th>Görsel</th><th>Satışta</th><th></th></tr>
          @for (o of s.goldOffers; let i = $index; track i) {
            <tr>
              <td><input [(ngModel)]="o.id" style="width: 120px" /></td>
              <td><input [(ngModel)]="o.name" style="width: 150px" /></td>
              <td class="num"><input class="num" type="number" min="0" [(ngModel)]="o.coins" /></td>
              <td class="num"><input class="num" type="number" min="0" [(ngModel)]="o.gems" /></td>
              <td><input [(ngModel)]="o.badge" style="width: 100px" /></td>
              <td><app-asset-picker [value]="o.image" (changed)="o.image = $event" /></td>
              <td><input type="checkbox" [(ngModel)]="o.active" /></td>
              <td><div class="row" style="gap: 4px; flex-wrap: nowrap">
                <button class="small" (click)="move(s.goldOffers, i, -1)" [disabled]="i === 0">↑</button>
                <button class="small" (click)="move(s.goldOffers, i, 1)" [disabled]="i === s.goldOffers.length - 1">↓</button>
                <button class="small danger" (click)="remove(s.goldOffers, i)">Sil</button>
              </div></td>
            </tr>
          }
        </table>
      </div>
      <button class="small" style="margin-top: 8px" (click)="addOffer(s.goldOffers)">+ Teklif ekle</button>
      <h2>Kampanya paketleri (sadece elmas)</h2>
      <p class="note">Birkaç market ürünü bir arada, tek tek almaktan ucuza. Markette en baştaki "Kampanyalar" sekmesinde görünür. Oyuncunun zaten sahip olduğu ürünler fiyattan aynı indirim oranıyla düşer. Ürün kodları "Ürünler" sayfasındakilerle aynı (virgülle ayır). Tarih boşsa süresiz.</p>
      <datalist id="bundle-items">
        @for (i of items(); track i.id) {
          <option [value]="i.id">{{ i.name }}</option>
        }
      </datalist>
      <div class="table-wrap">
        <table>
          <tr><th>Kod</th><th>Ad (TR / EN)</th><th>Açıklama (TR / EN)</th><th>Ürünler</th><th class="num">Elmas</th><th>Rozet (TR / EN)</th><th>Başlangıç / Bitiş</th><th>Görsel</th><th>Satışta</th><th></th></tr>
          @for (b of s.bundles; let i = $index; track i) {
            <tr>
              <td><input [(ngModel)]="b.id" style="width: 130px" /></td>
              <td><input [(ngModel)]="b.name['tr']" placeholder="Türkçe" style="width: 140px" /><br /><input [(ngModel)]="b.name['en']" placeholder="English" style="width: 140px" /></td>
              <td><textarea [(ngModel)]="b.description['tr']" rows="2" placeholder="Türkçe" style="width: 180px"></textarea><br /><textarea [(ngModel)]="b.description['en']" rows="2" placeholder="English" style="width: 180px"></textarea></td>
              <td>
                <textarea [ngModel]="b.itemIds.join(', ')" (ngModelChange)="b.itemIds = splitIds($event)" rows="3" style="width: 200px"></textarea>
                <br /><input list="bundle-items" placeholder="+ ürün ekle" style="width: 200px" (change)="addItem(b, $any($event.target))" />
                <br /><small>Tek tek değeri: 💎 {{ worth(b) }} · indirim %{{ savePct(b) }}</small>
              </td>
              <td class="num"><input class="num" type="number" min="1" [(ngModel)]="b.gems" /></td>
              <td><input [ngModel]="b.badge?.['tr'] ?? ''" (ngModelChange)="setBadge(b, 'tr', $event)" placeholder="Sınırlı süre" style="width: 110px" /><br /><input [ngModel]="b.badge?.['en'] ?? ''" (ngModelChange)="setBadge(b, 'en', $event)" placeholder="Limited time" style="width: 110px" /></td>
              <td><input type="datetime-local" [ngModel]="toLocal(b.startsAt)" (ngModelChange)="b.startsAt = fromLocal($event)" /><br /><input type="datetime-local" [ngModel]="toLocal(b.endsAt)" (ngModelChange)="b.endsAt = fromLocal($event)" /></td>
              <td><app-asset-picker [value]="b.image" (changed)="b.image = $event" /></td>
              <td><input type="checkbox" [(ngModel)]="b.active" /></td>
              <td><div class="row" style="gap: 4px; flex-wrap: nowrap">
                <button class="small" (click)="move(s.bundles, i, -1)" [disabled]="i === 0">↑</button>
                <button class="small" (click)="move(s.bundles, i, 1)" [disabled]="i === s.bundles.length - 1">↓</button>
                <button class="small danger" (click)="remove(s.bundles, i)">Sil</button>
              </div></td>
            </tr>
          }
        </table>
      </div>
      <button class="small" style="margin-top: 8px" (click)="addBundle(s.bundles)">+ Kampanya paketi ekle</button>

      <p class="note">Bir paketin adı ve rozeti diğer dillerde "pack.&lt;kod&gt;.name" / "pack.&lt;kod&gt;.badge" metinleriyle çevrilir (Diller & Metinler).</p>

      <div class="sticky-bar">
        <button class="primary" (click)="save()">Kaydet</button>
        <button (click)="load()">Değişiklikleri geri al</button>
        <span class="spacer"></span>
        <button class="danger" (click)="reset()">Varsayılan paketlere dön</button>
      </div>
    }
  `,
})
export class AdminPackagesComponent implements OnInit {
  private api = inject(AdminApi);
  readonly store = signal<Store | null>(null);
  readonly sections = [
    { key: 'gemPackages' as const, title: 'Elmas paketleri (gerçek para)', unit: 'Elmas', prefix: 'gems-' },
    { key: 'coinPackages' as const, title: 'Altın paketleri (gerçek para)', unit: 'Altın', prefix: 'coins-' },
  ];

  /** Market items (for the bundle value and the item picker). */
  readonly items = signal<AdminItem[]>([]);

  ngOnInit(): void {
    void this.load();
    void this.api.run(this.api.get<AdminItem[]>('items')).then((r) => r && this.items.set(r));
  }

  splitIds(v: string): string[] {
    return v.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  }

  addItem(b: Bundle, el: HTMLInputElement): void {
    const id = el.value.trim();
    if (id && !b.itemIds.includes(id)) b.itemIds = [...b.itemIds, id];
    el.value = '';
    this.store.set({ ...this.store()! });
  }

  /** The items' gem value bought one by one (gold at 20 per gem). */
  worth(b: Bundle): number {
    const map = new Map(this.items().map((i) => [i.id, i]));
    return b.itemIds.reduce((sum, id) => {
      const i = map.get(id);
      return sum + (i ? (i.gemPrice ?? Math.max(1, Math.round(i.price / 20))) : 0);
    }, 0);
  }

  savePct(b: Bundle): number {
    const w = this.worth(b);
    return w > b.gems ? Math.round((1 - b.gems / w) * 100) : 0;
  }

  setBadge(b: Bundle, lang: string, v: string): void {
    b.badge = { ...(b.badge ?? {}), [lang]: v };
  }

  /** ISO time ⇄ the datetime-local box (local time). */
  toLocal(iso?: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  fromLocal(v: string): string | undefined {
    return v ? new Date(v).toISOString() : undefined;
  }

  addBundle(list: Bundle[]): void {
    list.push({ id: `bundle-${Date.now() % 100000}`, name: { tr: 'Yeni kampanya', en: 'New deal' }, description: { tr: '', en: '' }, itemIds: [], gems: 50, active: false });
    this.store.set({ ...this.store()! });
  }

  async load(): Promise<void> {
    const r = await this.api.run(this.api.get<{ values: { store: Store } }>('live'));
    if (r) this.store.set(structuredClone(r.values.store));
  }

  toCents(v: unknown): number {
    return Math.max(0, Math.round(Number(v) * 100) || 0);
  }

  cheapest(list: Pack[]): string {
    const a = list.filter((p) => p.active);
    return a.length ? money(Math.min(...a.map((p) => p.priceCents))) : '—';
  }

  move<T>(list: T[], i: number, d: number): void {
    const [x] = list.splice(i, 1);
    list.splice(i + d, 0, x);
    this.store.set({ ...this.store()! });
  }

  remove<T>(list: T[], i: number): void {
    if (!confirm('Bu satır silinsin mi? (Kaydet ile kesinleşir.)')) return;
    list.splice(i, 1);
    this.store.set({ ...this.store()! });
  }

  addPack(list: Pack[], prefix: string): void {
    list.push({ id: `${prefix}${Date.now() % 100000}`, name: 'Yeni paket', amount: 100, bonus: 0, priceCents: 99, active: false });
    this.store.set({ ...this.store()! });
  }

  addOffer(list: Offer[]): void {
    list.push({ id: `gold-${Date.now() % 100000}`, name: 'Yeni teklif', coins: 500, gems: 25, active: false });
    this.store.set({ ...this.store()! });
  }

  async save(): Promise<void> {
    const s = this.store();
    if (!s) return;
    const clean = (p: { badge?: string; image?: string }) => ({ ...p, badge: p.badge?.trim() || undefined, image: p.image || undefined });
    const bundles = s.bundles.map((b) => {
      const badge = Object.fromEntries(Object.entries(b.badge ?? {}).filter(([, v]) => v?.trim()));
      return { ...b, badge: Object.keys(badge).length ? badge : undefined, image: b.image || undefined, startsAt: b.startsAt || undefined, endsAt: b.endsAt || undefined };
    });
    const value = { coinPackages: s.coinPackages.map(clean), gemPackages: s.gemPackages.map(clean), goldOffers: s.goldOffers.map(clean), bundles };
    const r = await this.api.run(this.api.put<Store>('live/store', { value }), 'Paketler kaydedildi; markette güncel.');
    if (r) this.store.set(structuredClone(r));
  }

  async reset(): Promise<void> {
    if (!confirm('Tüm paketler koddaki varsayılanlara dönsün mü?')) return;
    const r = await this.api.run(this.api.post<Store>('live/store/reset'), 'Varsayılan paketler geri geldi.');
    if (r) this.store.set(structuredClone(r));
  }
}

import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { AvatarComponent } from '../../shared/avatar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { tableCss } from '../../shared/table-bg/table-bg.component';
import { AdminApi, AdminItem, ITEM_TYPE_LABEL, RARITY_LABEL } from './admin-api.service';
import { AssetPickerComponent } from './asset-picker.component';

type Draft = Partial<AdminItem> & { isNew?: boolean };

@Component({
  selector: 'app-admin-items',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule, AvatarComponent, FaceComponent, AssetPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <h1>Mağaza Ürünleri</h1>
      <span class="spacer"></span>
      <button class="primary" (click)="create()">+ Yeni ürün</button>
    </div>
    <p class="lead">
      Avatar, çerçeve, masa ve ifadeler. Fiyat, ad, görünüm, nadirlik ve satışta olup olmadığı buradan değişir; oyuncular marketi açtığında yeni hali görür.
      Kendi çizdiğin görseli "Görsel" ile yükleyip yeni ürün yapabilirsin. Satıştan kaldırılan ürün, sahiplerinde kalır.
    </p>
    <app-admin-help page="items" />
    <div class="row" style="margin-bottom: 12px">
      <div class="tabs" style="margin: 0">
        <button [class.on]="type() === ''" (click)="type.set('')">Hepsi ({{ items().length }})</button>
        @for (t of types; track t) {
          <button [class.on]="type() === t" (click)="type.set(t)">{{ typeLabel[t] }}</button>
        }
      </div>
      <input [ngModel]="q()" (ngModelChange)="q.set($event)" placeholder="Ara (ad veya kod)" style="width: 220px" />
      <label class="chk"><input type="checkbox" [ngModel]="hideInactive()" (ngModelChange)="hideInactive.set($event)" /> Satışta olmayanları gizle</label>
    </div>
    <div class="table-wrap">
      <table>
        <tr><th>Görünüm</th><th>Ad / kod</th><th>Tür</th><th>Nadirlik</th><th class="num">Altın</th><th class="num">Elmas</th><th class="num">Sahip</th><th>Durum</th><th>Kaynak</th></tr>
        @for (i of shown(); track i.id) {
          <tr class="click" (click)="edit(i)">
            <td><span class="thumb" [style.background]="i.type === 'table' ? css(i.value) : null">
              @switch (i.type) {
                @case ('avatar') { <app-avatar [emoji]="i.value" [size]="38" /> }
                @case ('frame') { <app-avatar emoji="😎" [frame]="i.value" [size]="38" /> }
                @case ('emote') { <app-face [value]="i.value" style="font-size: 30px; width: 38px; height: 38px" /> }
              }
            </span></td>
            <td><b>{{ i.name }}</b><br /><span class="muted">{{ i.id }}</span></td>
            <td>{{ typeLabel[i.type] }}</td>
            <td>{{ rarityLabel[i.rarity] }}</td>
            <td class="num">{{ i.price || '—' }}</td>
            <td class="num">{{ i.gemPrice ?? '—' }}</td>
            <td class="num">{{ i.owners }}</td>
            <td>
              @if (!i.active) {<span class="pill bad">satışta değil</span>}
              @else if (isSeason(i)) {<span class="pill acc">sezon ödülü</span>}
              @else if (!i.price && i.gemPrice === null) {<span class="pill ok">ücretsiz</span>}
              @else {<span class="pill ok">satışta</span>}
            </td>
            <td>@if (i.managed === 'admin') {<span class="pill warn">panel</span>} @else {<span class="pill">kod</span>}</td>
          </tr>
        }
      </table>
    </div>

    @if (draft(); as d) {
      <div class="drawer-bg" (click)="draft.set(null)">
        <div class="drawer" (click)="$event.stopPropagation()">
          <div class="row">
            <h1>{{ d.isNew ? 'Yeni ürün' : d.name }}</h1>
            <span class="spacer"></span>
            <button (click)="draft.set(null)">Kapat</button>
          </div>
          <div class="preview" [style.background]="d.type === 'table' ? css(d.value ?? '') : null">
            @switch (d.type) {
              @case ('avatar') { <app-avatar [emoji]="d.value" [size]="110" /> }
              @case ('frame') { <app-avatar emoji="😎" [frame]="d.value" [size]="110" /> }
              @case ('emote') { <app-face [value]="d.value" style="font-size: 80px; width: 110px; height: 110px" /> }
            }
          </div>
          <div class="form" style="margin-top: 14px">
            <label class="f">Ürün kodu
              <input [(ngModel)]="d.id" [disabled]="!d.isNew" placeholder="avatar-kaplan-2" />
            </label>
            <label class="f">Tür
              <select [(ngModel)]="d.type">
                @for (t of types; track t) {<option [value]="t">{{ typeLabel[t] }}</option>}
              </select>
            </label>
            <label class="f wide">Ad (Türkçe; diğer diller Diller & Metinler'de "item.{{ d.id }}.name")
              <input [(ngModel)]="d.name" maxlength="48" />
            </label>
            <label class="f wide">Açıklama
              <input [(ngModel)]="d.description" maxlength="160" />
            </label>
            <label class="f">Altın fiyatı (0 = altınla satılmaz)
              <input type="number" min="0" [(ngModel)]="d.price" />
            </label>
            <label class="f">Elmas fiyatı (boş = elmasla satılmaz)
              <input type="number" min="0" [ngModel]="d.gemPrice" (ngModelChange)="d.gemPrice = $event === '' || $event === null ? null : +$event" />
            </label>
            <label class="f">Nadirlik
              <select [(ngModel)]="d.rarity">
                @for (r of rarities; track r) {<option [value]="r">{{ rarityLabel[r] }}</option>}
              </select>
            </label>
            <label class="f">Sıra (küçük önce)
              <input type="number" [(ngModel)]="d.sortOrder" />
            </label>
            <label class="chk wide"><input type="checkbox" [(ngModel)]="d.active" /> Markette satışta</label>
            <div class="f wide">
              <span>Görsel (yüklenen resim bu ürünün görünümü olur)</span>
              <app-asset-picker [value]="imageOf(d.value)" (changed)="setImage(d, $event)" />
            </div>
            <label class="f wide">Görünüm değeri (gelişmiş)
              <input [(ngModel)]="d.value" />
              <span class="note">Emoji (🦊), çizili avatar (art:astronaut), hareketli (svg:cat), çerçeve/masa için CSS renk geçişi, ya da yüklenen görsel (img:… / ifade için imgs:…).</span>
            </label>
          </div>
          <p class="note">Altın fiyatı 0 ve elmas fiyatı boş = herkese ücretsiz. Altın 0 + elmas fiyatı = sadece elmasla (premium).</p>
          <div class="row" style="margin-top: 16px">
            <button class="primary" (click)="save(d)">Kaydet</button>
            @if (!d.isNew && d.managed === 'admin' && !d.id?.startsWith('custom')) {
              <button (click)="release(d)" title="Ürünü koddaki tanımına geri döndürür (sunucu yeniden başlayınca)">Kod tanımına dön</button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [`.preview { display: grid; place-items: center; height: 150px; border-radius: 14px; background: #0b1122; }`],
})
export class AdminItemsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly items = signal<AdminItem[]>([]);
  readonly type = signal('');
  readonly q = signal('');
  readonly hideInactive = signal(false);
  readonly draft = signal<Draft | null>(null);
  readonly types = ['avatar', 'frame', 'table', 'emote'] as const;
  readonly rarities = ['common', 'rare', 'epic', 'legendary'] as const;
  readonly typeLabel = ITEM_TYPE_LABEL;
  readonly rarityLabel = RARITY_LABEL;

  readonly shown = computed(() => {
    const q = this.q().toLowerCase();
    return this.items().filter(
      (i) => (!this.type() || i.type === this.type()) && (!this.hideInactive() || i.active) && (!q || i.name.toLowerCase().includes(q) || i.id.includes(q)),
    );
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const l = await this.api.run(this.api.get<AdminItem[]>('items'));
    if (l) this.items.set(l);
  }

  css(v: string): string | null {
    return tableCss(v);
  }

  isSeason(i: AdminItem): boolean {
    return i.id.includes('-season-');
  }

  create(): void {
    const type = (this.type() || 'avatar') as AdminItem['type'];
    this.draft.set({ isNew: true, id: `custom-${type}-`, type, name: '', description: '', price: 100, gemPrice: null, value: '⭐', rarity: 'common', active: true });
  }

  edit(i: AdminItem): void {
    this.draft.set({ ...i });
  }

  imageOf(v: string | undefined): string {
    if (v?.startsWith('imgs:')) return v.slice(5);
    if (v?.startsWith('img:')) return v.slice(4);
    return '';
  }

  setImage(d: Draft, url: string): void {
    if (!url) return;
    d.value = (d.type === 'emote' ? 'imgs:' : 'img:') + url;
    this.draft.set({ ...d });
  }

  async save(d: Draft): Promise<void> {
    const body = { id: d.id, type: d.type, name: d.name, description: d.description ?? '', price: Number(d.price ?? 0), gemPrice: d.gemPrice, value: d.value, rarity: d.rarity, sortOrder: d.sortOrder, active: d.active };
    const res = d.isNew ? await this.api.run(this.api.post('items', body), 'Ürün eklendi.') : await this.api.run(this.api.put('items/' + d.id, body), 'Ürün kaydedildi.');
    if (res) {
      this.draft.set(null);
      void this.load();
    }
  }

  async release(d: Draft): Promise<void> {
    if (!confirm('Panel değişiklikleri bırakılsın ve ürün koddaki tanımına dönsün mü? (Sunucu yeniden başlayınca uygulanır.)')) return;
    if (await this.api.run(this.api.post(`items/${d.id}/release`), 'Ürün kod tanımına bırakıldı.')) {
      this.draft.set(null);
      void this.load();
    }
  }
}

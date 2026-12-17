import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AvatarComponent } from '../../shared/avatar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { GameIconComponent } from '../../shared/game-icon.component';
import { tableCss } from '../../shared/table-bg/table-bg.component';
import { AdminApi, AdminItem, ITEM_TYPE_LABEL, RARITY_LABEL } from './admin-api.service';
import { AssetPickerComponent } from './asset-picker.component';

type Draft = Partial<AdminItem> & { isNew?: boolean };
type Status = '' | 'sale' | 'free' | 'gem' | 'off' | 'season';
type Sort = 'order' | 'priceUp' | 'priceDown' | 'owners' | 'name';

/** Rough gold value of an item, to sort by price: gems count as 20 gold. */
const worth = (i: AdminItem) => (i.price || 0) + (i.gemPrice ?? 0) * 20;

@Component({
  selector: 'app-admin-items',
  standalone: true,
  imports: [AdminHelpComponent, DecimalPipe, FormsModule, AvatarComponent, FaceComponent, GameIconComponent, AssetPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <h1>Mağaza Ürünleri</h1>
      <span class="spacer"></span>
      <button class="primary" (click)="create()">+ Yeni ürün</button>
    </div>
    <p class="lead">
      Karta tıkla: düzenle. Sol üstteki kutuyla seç, alttaki çubuktan toplu sil ya da satışa aç/kapat.
      Satıştan kaldırılan ürün sahiplerinde kalır; <b>silinen ürün herkesten alınır</b>.
    </p>
    <app-admin-help page="items" />

    <div class="kpis stats">
      @for (t of types; track t) {
        <button class="kpi" [class.on]="type() === t" (click)="type.set(type() === t ? '' : t)">
          <small>{{ typeLabel[t] }}</small><b>{{ counts()[t].all }}</b><span>{{ counts()[t].sale }} satışta</span>
        </button>
      }
    </div>

    <div class="bar">
      <div class="seg">
        <button [class.on]="type() === ''" (click)="type.set('')">Hepsi <em>{{ items().length }}</em></button>
        @for (t of types; track t) {
          <button [class.on]="type() === t" (click)="type.set(t)">{{ typeLabel[t] }} <em>{{ counts()[t].all }}</em></button>
        }
      </div>
      <input class="search" [ngModel]="q()" (ngModelChange)="q.set($event)" placeholder="Ara: ad veya kod" />
    </div>
    <div class="bar">
      <div class="seg small">
        @for (s of statuses; track s.id) {
          <button [class.on]="status() === s.id" (click)="status.set(s.id)">{{ s.label }}</button>
        }
      </div>
      <div class="seg small">
        <button [class.on]="rarity() === ''" (click)="rarity.set('')">Her nadirlik</button>
        @for (r of rarities; track r) {
          <button [class]="'r-' + r" [class.on]="rarity() === r" (click)="rarity.set(r)">{{ rarityLabel[r] }}</button>
        }
      </div>
      <span class="spacer"></span>
      <label class="sort">Sırala
        <select [ngModel]="sort()" (ngModelChange)="sort.set($event)">
          <option value="order">Market sırası</option>
          <option value="priceUp">Fiyat: ucuzdan pahalıya</option>
          <option value="priceDown">Fiyat: pahalıdan ucuza</option>
          <option value="owners">En çok sahip olunan</option>
          <option value="name">Ada göre</option>
        </select>
      </label>
    </div>

    <div class="row picks">
      <label class="chk"><input type="checkbox" [checked]="allShownSelected()" (change)="toggleAll()" /> Görünen {{ shown().length }} ürünün hepsini seç</label>
    </div>

    <div class="cards">
      @for (i of page(); track i.id) {
        <div class="it" [class]="'it r-' + i.rarity" [class.picked]="selected().has(i.id)" [class.off]="!i.active" (click)="edit(i)">
          <label class="pick" (click)="$event.stopPropagation()" title="Seç">
            <input type="checkbox" [checked]="selected().has(i.id)" (change)="toggle(i.id)" />
          </label>
          <span class="rar">{{ rarityLabel[i.rarity] }}</span>
          <div class="pv" [style.background]="i.type === 'table' ? css(i.value) : null">
            @switch (i.type) {
              @case ('avatar') { <app-avatar [emoji]="i.value" [size]="84" /> }
              @case ('frame') { <app-avatar emoji="svg:cat" [frame]="i.value" [size]="88" /> }
              @case ('emote') { <app-face [value]="i.value" style="font-size: 60px; width: 76px; height: 76px" /> }
            }
          </div>
          <div class="nm" [title]="i.name">{{ i.name }}</div>
          <div class="code">{{ typeLabel[i.type] }} · {{ i.id }}</div>
          <div class="price">
            @if (isSeason(i)) {
              <span class="tag acc">Sezon ödülü</span>
            } @else if (!i.price && i.gemPrice === null) {
              <span class="tag ok">Ücretsiz</span>
            } @else {
              @if (i.price) { <span class="cur gold"><app-icon name="coin" [size]="20" /> {{ i.price | number }}</span> }
              @if (i.price && i.gemPrice !== null) { <span class="or">ya da</span> }
              @if (i.gemPrice !== null) { <span class="cur gem"><app-icon name="gem" [size]="20" /> {{ i.gemPrice }}</span> }
            }
          </div>
          <div class="foot">
            <span class="own" title="Bu ürüne sahip oyuncu sayısı"><app-icon name="friends" [size]="16" /> {{ i.owners }}</span>
            @if (i.active) { <span class="state on">Satışta</span> } @else { <span class="state">Satışta değil</span> }
            @if (i.managed === 'admin') { <span class="state pnl" title="Panelde düzenlendi">Panel</span> }
          </div>
          <div class="quick" (click)="$event.stopPropagation()">
            <button class="small" (click)="setActive([i.id], !i.active)">{{ i.active ? 'Satıştan kaldır' : 'Satışa aç' }}</button>
            <button class="small danger" (click)="remove([i.id])" title="Ürünü sil">Sil</button>
          </div>
        </div>
      } @empty {
        <p class="note">Bu filtrede ürün yok.</p>
      }
    </div>
    @if (shown().length > page().length) {
      <div class="more"><button (click)="limit.set(limit() + 48)">Daha fazla göster ({{ shown().length - page().length }} ürün daha)</button></div>
    }

    @if (selected().size) {
      <div class="bulk">
        <div class="brow">
          <b>{{ selected().size }} ürün seçili</b>
          <span class="sum">{{ selectedOwners() }} oyuncuda var</span>
          <span class="spacer"></span>
          <button (click)="setActive(selectedIds(), true)">Satışa aç</button>
          <button (click)="setActive(selectedIds(), false)">Satıştan kaldır</button>
          <button class="del" (click)="remove(selectedIds())">Seçilenleri sil</button>
          <button class="link" (click)="clearSel()">Seçimi temizle</button>
        </div>
        <div class="brow edit">
          <span class="lbl">Seçilenlere uygula:</span>
          <label class="bf gold"><app-icon name="coin" [size]="18" /> Altın
            <input type="number" min="0" placeholder="aynı kalsın" [ngModel]="bulkGold()" (ngModelChange)="bulkGold.set($event)" />
          </label>
          <label class="bf gem"><app-icon name="gem" [size]="18" /> Elmas
            <input type="number" min="0" placeholder="aynı kalsın" [ngModel]="bulkGem()" (ngModelChange)="bulkGem.set($event)" />
          </label>
          <label class="bf">Nadirlik
            <select [ngModel]="bulkRarity()" (ngModelChange)="bulkRarity.set($event)">
              <option value="">aynı kalsın</option>
              @for (r of rarities; track r) {<option [value]="r">{{ rarityLabel[r] }}</option>}
            </select>
          </label>
          <button class="primary" [disabled]="!bulkReady()" (click)="applyBulk()">Uygula</button>
          <span class="hint">Boş bırakılan alan değişmez. Elmasa 0 yazarsan elmasla satılmaz.</span>
        </div>
      </div>
    }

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
              @case ('frame') { <app-avatar emoji="svg:cat" [frame]="d.value" [size]="110" /> }
              @case ('emote') { <app-face [value]="d.value" style="font-size: 80px; width: 110px; height: 110px" /> }
            }
          </div>
          <div class="prices">
            <label class="pbox gold"><app-icon name="coin" [size]="28" />
              <span>Altın fiyatı<small>0 = altınla satılmaz</small></span>
              <input type="number" min="0" [(ngModel)]="d.price" />
            </label>
            <label class="pbox gem"><app-icon name="gem" [size]="28" />
              <span>Elmas fiyatı<small>boş = elmasla satılmaz</small></span>
              <input type="number" min="0" [ngModel]="d.gemPrice" (ngModelChange)="d.gemPrice = $event === '' || $event === null ? null : +$event" />
            </label>
          </div>
          <p class="note">Altın 0 ve elmas boş = herkese ücretsiz. Altın 0 + elmas fiyatı = sadece elmasla (premium).</p>
          <div class="form" style="margin-top: 10px">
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
              <span class="note">Çizili avatar (art:astronaut), hareketli (svg:cat), çerçeve/masa için CSS renk geçişi, ya da yüklenen görsel (img:… / ifade için imgs:…).</span>
            </label>
          </div>
          <div class="row" style="margin-top: 16px">
            <button class="primary" (click)="save(d)">Kaydet</button>
            @if (!d.isNew && d.managed === 'admin' && !d.id?.startsWith('custom')) {
              <button (click)="release(d)" title="Ürünü koddaki tanımına geri döndürür (sunucu yeniden başlayınca)">Kod tanımına dön</button>
            }
            @if (!d.isNew && d.id) {
              <span class="spacer"></span>
              <button class="danger" (click)="remove([d.id])">Ürünü sil</button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .stats { margin-bottom: 14px; }
      .stats .kpi { text-align: left; cursor: pointer; }
      .stats .kpi.on { border-color: var(--a-acc); background: rgba(124, 92, 255, 0.14); }
      .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 10px; }
      .seg { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 12px; background: rgba(0, 0, 0, 0.25); border: 1px solid var(--a-line); }
      .seg button { border: none; background: transparent; padding: 7px 12px; border-radius: 9px; font-weight: 800; color: var(--a-dim); }
      .seg button em { font-style: normal; margin-left: 4px; padding: 0 6px; border-radius: 99px; background: rgba(255, 255, 255, 0.08); font-size: 11px; }
      .seg button.on { background: var(--a-acc); color: #fff; }
      .seg.small button { padding: 5px 10px; font-size: 12px; }
      .seg .r-rare.on { background: #2563eb; }
      .seg .r-epic.on { background: #9333ea; }
      .seg .r-legendary.on { background: #d97706; }
      .seg .r-priceless.on { background: linear-gradient(90deg, #db2777, #7c3aed); }
      .search { width: 240px; }
      .sort { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; color: var(--a-dim); font-size: 13px; }
      .picks { margin: 4px 0 10px; color: var(--a-dim); }

      .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 12px; padding-bottom: 80px; }
      .it {
        --rc: #64748b; position: relative; display: grid; gap: 6px; padding: 12px; border-radius: 16px; cursor: pointer;
        background: linear-gradient(180deg, color-mix(in srgb, var(--rc) 22%, #111a33), #0e1529 70%);
        border: 2px solid color-mix(in srgb, var(--rc) 45%, transparent); transition: border-color 0.12s;
      }
      .it:hover { border-color: var(--rc); }
      .it.r-rare { --rc: #3b82f6; }
      .it.r-epic { --rc: #a855f7; }
      .it.r-legendary { --rc: #f59e0b; }
      .it.r-priceless { --rc: #ff5fd2; }
      .it.off { opacity: 0.62; }
      .it.off:hover { opacity: 1; }
      .it.picked { border-color: #ef4444; box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.3); opacity: 1; }
      .pick { position: absolute; top: 6px; left: 6px; z-index: 2; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: rgba(0, 0, 0, 0.45); cursor: pointer; }
      .pick input { width: 20px !important; height: 20px !important; cursor: pointer; }
      .rar { position: absolute; top: 10px; right: 10px; padding: 2px 8px; border-radius: 99px; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; background: var(--rc); color: #fff; }
      .pv { display: grid; place-items: center; height: 112px; margin-top: 18px; border-radius: 12px; background: radial-gradient(circle, color-mix(in srgb, var(--rc) 30%, transparent), transparent 70%); }
      .nm { font-weight: 900; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .code { font-size: 11px; color: var(--a-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .price { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 32px; }
      .cur { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px 4px 6px; border-radius: 99px; font-weight: 900; font-size: 15px; }
      .cur.gold { background: rgba(250, 204, 21, 0.14); color: #fde047; }
      .cur.gem { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; }
      .or { font-size: 11px; color: var(--a-dim); }
      .tag { padding: 5px 12px; border-radius: 99px; font-weight: 900; font-size: 13px; }
      .tag.ok { background: rgba(34, 197, 94, 0.16); color: #86efac; }
      .tag.acc { background: rgba(168, 85, 247, 0.18); color: #d8b4fe; }
      .foot { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; }
      .own { display: inline-flex; align-items: center; gap: 4px; font-weight: 800; color: var(--a-dim); margin-right: auto; }
      .state { padding: 2px 8px; border-radius: 99px; font-weight: 800; background: rgba(239, 68, 68, 0.15); color: #fca5a5; }
      .state.on { background: rgba(34, 197, 94, 0.15); color: #86efac; }
      .state.pnl { background: rgba(250, 204, 21, 0.14); color: #fde047; }
      .quick { display: flex; gap: 6px; }
      .quick button { flex: 1; }

      .bulk {
        position: sticky; bottom: 12px; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: -60px;
        padding: 12px 16px; border-radius: 16px; background: #1b2140; border: 1px solid rgba(239, 68, 68, 0.5); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.55);
      }
      .bulk { flex-direction: column; align-items: stretch; }
      .brow { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      .brow.edit { padding-top: 10px; border-top: 1px solid var(--a-line); }
      .brow .lbl { font-weight: 900; }
      .bf { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; font-size: 13px; }
      .bf input { width: 110px; }
      .bf.gold { color: #fde047; }
      .bf.gem { color: #7dd3fc; }
      .hint { font-size: 12px; color: var(--a-dim); }
      .more { display: flex; justify-content: center; margin: -60px 0 90px; }
      /* 180+ animated previews at once made the page crawl: previews here stay still. */
      .cards ::ng-deep * { animation: none !important; }
      .it { content-visibility: auto; contain-intrinsic-size: 300px; }
      .bulk .sum { color: var(--a-dim); }
      .bulk .del { background: #dc2626; border-color: #dc2626; color: #fff; font-weight: 900; }

      .preview { display: grid; place-items: center; height: 150px; border-radius: 14px; background: #0b1122; }
      .prices { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
      .pbox { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 4px 10px; padding: 12px; border-radius: 14px; font-weight: 900; }
      .pbox span { display: grid; font-size: 14px; }
      .pbox small { font-weight: 600; font-size: 11px; color: var(--a-dim); }
      .pbox input { grid-column: 1 / -1; font-size: 20px; font-weight: 900; }
      .pbox.gold { background: rgba(250, 204, 21, 0.1); border: 1px solid rgba(250, 204, 21, 0.35); color: #fde047; }
      .pbox.gem { background: rgba(56, 189, 248, 0.1); border: 1px solid rgba(56, 189, 248, 0.35); color: #7dd3fc; }
    `,
  ],
})
export class AdminItemsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly items = signal<AdminItem[]>([]);
  readonly type = signal('');
  readonly q = signal('');
  readonly status = signal<Status>('');
  readonly rarity = signal('');
  readonly sort = signal<Sort>('order');
  readonly draft = signal<Draft | null>(null);
  readonly selected = signal<Set<string>>(new Set());
  /** How many cards are drawn; more come with "Daha fazla göster". */
  readonly limit = signal(48);
  readonly bulkGold = signal<number | string | null>(null);
  readonly bulkGem = signal<number | string | null>(null);
  readonly bulkRarity = signal('');
  readonly bulkReady = computed(() => this.filled(this.bulkGold()) || this.filled(this.bulkGem()) || !!this.bulkRarity());
  readonly types = ['avatar', 'frame', 'table', 'emote'] as const;
  readonly rarities = ['common', 'rare', 'epic', 'legendary', 'priceless'] as const;
  readonly typeLabel = ITEM_TYPE_LABEL;
  readonly rarityLabel = RARITY_LABEL;
  readonly statuses: { id: Status; label: string }[] = [
    { id: '', label: 'Her durum' },
    { id: 'sale', label: 'Satışta' },
    { id: 'free', label: 'Ücretsiz' },
    { id: 'gem', label: 'Elmasla' },
    { id: 'season', label: 'Sezon ödülü' },
    { id: 'off', label: 'Satışta değil' },
  ];

  readonly shown = computed(() => {
    const q = this.q().toLowerCase();
    const st = this.status();
    const list = this.items().filter((i) => {
      if (this.type() && i.type !== this.type()) return false;
      if (this.rarity() && i.rarity !== this.rarity()) return false;
      if (q && !i.name.toLowerCase().includes(q) && !i.id.includes(q)) return false;
      const free = !i.price && i.gemPrice === null;
      if (st === 'sale') return i.active;
      if (st === 'off') return !i.active;
      if (st === 'free') return free && !this.isSeason(i);
      if (st === 'gem') return i.gemPrice !== null;
      if (st === 'season') return this.isSeason(i);
      return true;
    });
    const s = this.sort();
    if (s === 'priceUp') list.sort((a, b) => worth(a) - worth(b));
    if (s === 'priceDown') list.sort((a, b) => worth(b) - worth(a));
    if (s === 'owners') list.sort((a, b) => b.owners - a.owners);
    if (s === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    return list;
  });

  readonly page = computed(() => this.shown().slice(0, this.limit()));
  readonly counts = computed(() => {
    const c: Record<string, { all: number; sale: number }> = {};
    for (const t of this.types) c[t] = { all: 0, sale: 0 };
    for (const i of this.items()) {
      const x = c[i.type];
      if (!x) continue;
      x.all++;
      if (i.active) x.sale++;
    }
    return c;
  });

  readonly allShownSelected = computed(() => {
    const l = this.shown();
    return l.length > 0 && l.every((i) => this.selected().has(i.id));
  });
  readonly selectedIds = computed(() => [...this.selected()]);
  readonly selectedOwners = computed(() => this.items().reduce((n, i) => n + (this.selected().has(i.id) ? i.owners : 0), 0));

  constructor() {
    // A new filter starts from the first page again.
    effect(() => {
      this.type();
      this.q();
      this.status();
      this.rarity();
      this.sort();
      untracked(() => this.limit.set(48));
    }, { allowSignalWrites: true });
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const l = await this.api.run(this.api.get<AdminItem[]>('items'));
    if (l) {
      this.items.set(l);
      // Drop selections of items that are gone.
      const ids = new Set(l.map((i) => i.id));
      this.selected.set(new Set([...this.selected()].filter((id) => ids.has(id))));
    }
  }

  css(v: string): string | null {
    return tableCss(v);
  }

  isSeason(i: AdminItem): boolean {
    return i.id.includes('-season-');
  }

  create(): void {
    const type = (this.type() || 'avatar') as AdminItem['type'];
    this.draft.set({ isNew: true, id: `custom-${type}-`, type, name: '', description: '', price: 100, gemPrice: null, value: 'svg:cat', rarity: 'common', active: true });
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

  clearSel(): void {
    this.selected.set(new Set());
  }

  toggle(id: string): void {
    const s = new Set(this.selected());
    if (s.has(id)) s.delete(id);
    else s.add(id);
    this.selected.set(s);
  }

  toggleAll(): void {
    const s = new Set(this.selected());
    const all = this.allShownSelected();
    for (const i of this.shown()) {
      if (all) s.delete(i.id);
      else s.add(i.id);
    }
    this.selected.set(s);
  }

  private filled(v: unknown): boolean {
    return v !== null && v !== undefined && v !== '';
  }

  /** Puts items on sale or takes them off (owners keep them). */
  async setActive(ids: string[], active: boolean): Promise<void> {
    const list = this.items().filter((i) => ids.includes(i.id) && i.active !== active);
    if (!list.length) return;
    await this.bulk(list.map((i) => i.id), { active }, `${list.length} ürün ${active ? 'satışa açıldı' : 'satıştan kaldırıldı'}.`);
  }

  /** Gold / gem price and rarity for every selected item at once. */
  async applyBulk(): Promise<void> {
    const set: Record<string, unknown> = {};
    if (this.filled(this.bulkGold())) set['price'] = Number(this.bulkGold());
    if (this.filled(this.bulkGem())) set['gemPrice'] = Number(this.bulkGem()) > 0 ? Number(this.bulkGem()) : null;
    if (this.bulkRarity()) set['rarity'] = this.bulkRarity();
    const ids = this.selectedIds();
    const parts = [
      set['price'] !== undefined ? `altın: ${set['price'] || 'altınla satılmaz'}` : '',
      set['gemPrice'] !== undefined ? `elmas: ${set['gemPrice'] ?? 'elmasla satılmaz'}` : '',
      set['rarity'] ? `nadirlik: ${this.rarityLabel[set['rarity'] as string]}` : '',
    ].filter(Boolean);
    if (!confirm(`${ids.length} ürüne uygulansın mı?\n\n${parts.join('\n')}`)) return;
    if (await this.bulk(ids, set, `${ids.length} ürün güncellendi.`)) {
      this.bulkGold.set(null);
      this.bulkGem.set(null);
      this.bulkRarity.set('');
    }
  }

  private async bulk(ids: string[], set: Record<string, unknown>, ok: string): Promise<boolean> {
    const res = await this.api.run(this.api.post('items/bulk', { ids, set }), ok);
    if (res) void this.load();
    return !!res;
  }

  async remove(ids: string[]): Promise<void> {
    const list = this.items().filter((i) => ids.includes(i.id));
    if (!list.length) return;
    const owners = list.reduce((n, i) => n + i.owners, 0);
    const names = list.slice(0, 8).map((i) => '• ' + i.name).join('\n') + (list.length > 8 ? `\n… ve ${list.length - 8} ürün daha` : '');
    const warn = owners ? `\n\nBu ürünler toplam ${owners} oyuncuda var: hepsinden alınacak, kuşanılmışsa çıkarılacak.` : '';
    const starter = list.some((i) => i.id === 'frame-starter')
      ? '\n\nDikkat: başlangıç çerçevesi de seçili. Yeni oyuncular çerçevesiz başlayacak.'
      : '';
    if (!confirm(`${list.length} ürün kalıcı olarak silinsin mi?\n\n${names}${warn}${starter}\n\nBu işlem geri alınamaz.`)) return;
    const res = await this.api.run(this.api.post<{ deleted: number }>('items/delete', { ids: list.map((i) => i.id) }), `${list.length} ürün silindi.`);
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

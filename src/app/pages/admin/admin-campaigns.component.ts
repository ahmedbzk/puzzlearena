import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { mediaUrl } from '../../core/live/live.service';
import { AdminApi, AdminCampaign, LocalText, dateTime } from './admin-api.service';
import { AssetPickerComponent } from './asset-picker.component';
import { LocalTextComponent } from './local-text.component';

interface Draft {
  id?: number;
  name: string;
  kind: AdminCampaign['kind'];
  title: LocalText;
  body: LocalText;
  ctaLabel: LocalText;
  imageUrl: string;
  ctaRoute: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
  priority: number;
  discountPct: number;
  bonusPct: number;
  boostPct: number;
  targets: string[];
}

const parse = (s: string | null): LocalText => {
  try {
    return s ? (JSON.parse(s) as LocalText) : {};
  } catch {
    return {};
  }
};
/** datetime-local value in the browser's time zone. */
const local = (d: Date | string): string => {
  const x = new Date(d);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

@Component({
  selector: 'app-admin-campaigns',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule, AssetPickerComponent, LocalTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <h1>Kampanyalar</h1>
      <span class="spacer"></span>
      <button class="primary" (click)="create()">+ Yeni kampanya</button>
    </div>
    <p class="lead">
      Tarihli kampanyalar: lobide kart (banner), oyuncuya bir kez gösterilen pencere (popup), indirim / bonus (sale) ve ödül çarpanı (boost).
      Başlangıç saati gelince kendiliğinden başlar, bitince kalkar. İndirim ve çarpanlar sunucuda uygulanır.
    </p>
    <app-admin-help page="campaigns" />
    <div class="table-wrap">
      <table>
        <tr><th>Kampanya</th><th>Tür</th><th>Etki</th><th>Başlangıç</th><th>Bitiş</th><th>Durum</th></tr>
        @for (c of list(); track c.id) {
          <tr class="click" (click)="edit(c)">
            <td><b>{{ c.name }}</b><br /><span class="muted">{{ titleOf(c) }}</span></td>
            <td>{{ kindLabel[c.kind] }}</td>
            <td>{{ effect(c) }}</td>
            <td class="muted">{{ dt(c.startsAt) }}</td>
            <td class="muted">{{ dt(c.endsAt) }}</td>
            <td><span class="pill" [class.ok]="status(c) === 'Yayında'" [class.warn]="status(c) === 'Planlandı'" [class.bad]="status(c) === 'Kapalı'">{{ status(c) }}</span></td>
          </tr>
        } @empty {
          <tr><td colspan="6" class="muted">Henüz kampanya yok.</td></tr>
        }
      </table>
    </div>

    @if (draft(); as d) {
      <div class="drawer-bg" (click)="draft.set(null)">
        <div class="drawer" (click)="$event.stopPropagation()">
          <div class="row">
            <h1>{{ d.id ? d.name : 'Yeni kampanya' }}</h1>
            <span class="spacer"></span>
            <button (click)="draft.set(null)">Kapat</button>
          </div>
          <div class="form" style="margin-top: 12px">
            <label class="f wide">İç ad (sadece panelde görünür)
              <input [(ngModel)]="d.name" placeholder="Yılbaşı elmas bonusu" />
            </label>
            <label class="f">Tür
              <select [(ngModel)]="d.kind">
                <option value="banner">Lobi kartı (banner)</option>
                <option value="popup">Açılış penceresi (popup)</option>
                <option value="sale">İndirim / bonus (sale)</option>
                <option value="boost">Ödül çarpanı (boost)</option>
              </select>
            </label>
            <label class="f">Öncelik (büyük önce)
              <input type="number" [(ngModel)]="d.priority" />
            </label>
            <label class="f">Başlangıç
              <input type="datetime-local" [(ngModel)]="d.startsAt" />
            </label>
            <label class="f">Bitiş
              <input type="datetime-local" [(ngModel)]="d.endsAt" />
            </label>
            <label class="chk wide"><input type="checkbox" [(ngModel)]="d.active" /> Açık (kapatırsan tarihi gelse de görünmez)</label>

            @if (d.kind === 'sale') {
              <label class="f">Ürün indirimi % (altın/elmas fiyatları)
                <input type="number" min="0" max="90" [(ngModel)]="d.discountPct" />
              </label>
              <label class="f">Paket bonusu % (gerçek para paketlerine ek altın/elmas)
                <input type="number" min="0" max="500" [(ngModel)]="d.bonusPct" />
              </label>
              <div class="f wide">
                <span>Neye uygulanır</span>
                <div class="row" style="gap: 6px">
                  @for (t of targetOptions; track t.id) {
                    <label class="chk" style="font-weight: 600"><input type="checkbox" [checked]="d.targets.includes(t.id)" (change)="toggleTarget(d, t.id)" /> {{ t.label }}</label>
                  }
                </div>
                <input [ngModel]="extraTargets(d)" (ngModelChange)="setExtraTargets(d, $event)" placeholder="Ek ürün/paket kodları (virgülle): frame-gold, gems-700" />
                <span class="note">En az bir hedef seç. Her şey için ek kutuya <b>*</b> yaz.</span>
              </div>
            }
            @if (d.kind === 'boost') {
              <label class="f">Maç ödülü çarpanı %
                <input type="number" min="100" max="500" step="10" [(ngModel)]="d.boostPct" />
                <span class="note">200 = çift altın ve XP. Tüm maçlara uygulanır.</span>
              </label>
            }

            <div class="f wide"><span>Başlık</span><app-local-text [(value)]="d.title" /></div>
            <div class="f wide"><span>Metin (popup'ta görünür)</span><app-local-text [(value)]="d.body" [multiline]="true" /></div>
            <div class="f wide"><span>Buton yazısı</span><app-local-text [(value)]="d.ctaLabel" /></div>
            <label class="f">Buton / kart nereye gider
              <select [(ngModel)]="d.ctaRoute">
                <option value="">Hiçbir yere</option>
                @for (r of routes; track r.path) {<option [value]="r.path">{{ r.label }}</option>}
              </select>
            </label>
            <div class="f"><span>Görsel</span><app-asset-picker [value]="d.imageUrl" (changed)="d.imageUrl = $event" /></div>
          </div>

          <h2>Önizleme</h2>
          <div class="camp-prev" [style.--img]="d.imageUrl ? 'url(' + media(d.imageUrl) + ')' : null" [class.img]="!!d.imageUrl">
            <b>{{ d.title['tr'] || 'Başlık' }}</b><small>{{ d.body['tr'] }}</small>
          </div>

          <div class="row" style="margin-top: 18px">
            <button class="primary" (click)="save(d)">Kaydet</button>
            @if (d.id) {
              <button (click)="duplicate(d)">Kopyala</button>
              <span class="spacer"></span>
              <button class="danger" (click)="remove(d)">Sil</button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .camp-prev { display: grid; gap: 4px; max-width: 360px; padding: 14px; border-radius: 16px; color: #fff; background: linear-gradient(135deg, #e11d48, #7c3aed); }
      .camp-prev.img { background: linear-gradient(90deg, rgba(15, 10, 40, 0.85), rgba(15, 10, 40, 0.2)), var(--img) center / cover no-repeat; }
      .camp-prev small { color: rgba(255, 255, 255, 0.85); white-space: pre-line; }
    `,
  ],
})
export class AdminCampaignsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly list = signal<AdminCampaign[]>([]);
  readonly draft = signal<Draft | null>(null);
  readonly dt = dateTime;
  readonly kindLabel: Record<string, string> = { banner: 'Lobi kartı', popup: 'Popup', sale: 'İndirim / bonus', boost: 'Ödül çarpanı' };
  readonly targetOptions = [
    { id: 'items:*', label: 'Tüm ürünler' },
    { id: 'items:avatar', label: 'Avatarlar' },
    { id: 'items:frame', label: 'Çerçeveler' },
    { id: 'items:table', label: 'Masalar' },
    { id: 'items:emote', label: 'İfadeler' },
    { id: 'packages:*', label: 'Tüm paketler' },
    { id: 'gems:*', label: 'Elmas paketleri' },
    { id: 'coins:*', label: 'Altın paketleri' },
  ];
  readonly routes = [
    { path: '/market', label: 'Market' },
    { path: '/gunun-oyunu', label: 'Günün Oyunu' },
    { path: '/oyunlar', label: 'Oyun seçimi' },
    { path: '/oyun/jigsaw', label: 'Puzzle' },
    { path: '/oyun/sudoku', label: 'Sudoku' },
    { path: '/oyun/memory', label: 'Hafıza' },
    { path: '/profil', label: 'Profil' },
  ];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const l = await this.api.run(this.api.get<AdminCampaign[]>('campaigns'));
    if (l) this.list.set(l);
  }

  media(u: string): string {
    return mediaUrl(u);
  }

  titleOf(c: AdminCampaign): string {
    const t = parse(c.title);
    return t['tr'] ?? Object.values(t)[0] ?? '';
  }

  status(c: AdminCampaign): string {
    const now = Date.now();
    if (!c.active) return 'Kapalı';
    if (new Date(c.endsAt).getTime() <= now) return 'Bitti';
    if (new Date(c.startsAt).getTime() > now) return 'Planlandı';
    return 'Yayında';
  }

  effect(c: AdminCampaign): string {
    if (c.kind === 'sale') return [c.discountPct ? `%${c.discountPct} indirim` : '', c.bonusPct ? `+%${c.bonusPct} paket bonusu` : ''].filter(Boolean).join(', ') || '—';
    if (c.kind === 'boost') return `${c.boostPct / 100}x maç ödülü`;
    return '—';
  }

  create(): void {
    const start = new Date();
    this.draft.set({
      name: '',
      kind: 'banner',
      title: {},
      body: {},
      ctaLabel: {},
      imageUrl: '',
      ctaRoute: '/market',
      startsAt: local(start),
      endsAt: local(new Date(start.getTime() + 7 * 86_400_000)),
      active: true,
      priority: 0,
      discountPct: 0,
      bonusPct: 0,
      boostPct: 200,
      targets: [],
    });
  }

  edit(c: AdminCampaign): void {
    this.draft.set({
      id: c.id,
      name: c.name,
      kind: c.kind,
      title: parse(c.title),
      body: parse(c.body),
      ctaLabel: parse(c.ctaLabel),
      imageUrl: c.imageUrl ?? '',
      ctaRoute: c.ctaRoute ?? '',
      startsAt: local(c.startsAt),
      endsAt: local(c.endsAt),
      active: c.active,
      priority: c.priority,
      discountPct: c.discountPct,
      bonusPct: c.bonusPct,
      boostPct: c.boostPct,
      targets: c.targets.split(',').map((t) => t.trim()).filter(Boolean),
    });
  }

  duplicate(d: Draft): void {
    this.draft.set({ ...structuredClone(d), id: undefined, name: d.name + ' (kopya)', active: false });
  }

  toggleTarget(d: Draft, id: string): void {
    d.targets = d.targets.includes(id) ? d.targets.filter((t) => t !== id) : [...d.targets, id];
  }

  extraTargets(d: Draft): string {
    return d.targets.filter((t) => !this.targetOptions.some((o) => o.id === t)).join(', ');
  }

  setExtraTargets(d: Draft, v: string): void {
    const fixed = d.targets.filter((t) => this.targetOptions.some((o) => o.id === t));
    d.targets = [...fixed, ...v.split(',').map((t) => t.trim()).filter(Boolean)];
  }

  async save(d: Draft): Promise<void> {
    const body = {
      ...d,
      startsAt: new Date(d.startsAt).toISOString(),
      endsAt: new Date(d.endsAt).toISOString(),
      targets: d.targets.join(','),
      imageUrl: d.imageUrl || null,
    };
    const res = d.id ? await this.api.run(this.api.put('campaigns/' + d.id, body), 'Kampanya kaydedildi.') : await this.api.run(this.api.post('campaigns', body), 'Kampanya oluşturuldu.');
    if (res) {
      this.draft.set(null);
      void this.load();
    }
  }

  async remove(d: Draft): Promise<void> {
    if (!d.id || !confirm(`"${d.name}" silinsin mi?`)) return;
    if (await this.api.run(this.api.delete('campaigns/' + d.id), 'Kampanya silindi.')) {
      this.draft.set(null);
      void this.load();
    }
  }
}

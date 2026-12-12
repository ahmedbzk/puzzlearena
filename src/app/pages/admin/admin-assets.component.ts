import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { mediaUrl } from '../../core/live/live.service';
import { ICON_NAMES } from '../../shared/game-icon.component';
import { AdminApi, AdminAsset, dateTime } from './admin-api.service';
import { AssetPickerComponent } from './asset-picker.component';

interface IconRow {
  name: string;
  label: string;
  /** Picture shipped with the app. */
  builtIn: string;
}

const LABELS: Record<string, string> = {
  logo: 'Oyun logosu', coin: 'Altın', gem: 'Elmas', energy: 'Enerji', chest: 'Sandık / sezon', gift: 'Hediye / günlük ödül', basket: 'Market',
  trophy: 'Kupa', crown: 'Taç', shieldlevel: 'Seviye / lig kalkanı', calendar: 'Takvim', hourglass: 'Kum saati', scroll: 'Görevler',
  friends: 'Arkadaşlar', gear: 'Ayarlar', bulb: 'İpucu', learn: 'Eğitim', profile: 'Profil', key: 'Anahtar (özel oda)', bot: 'Bot', swords: 'Düello',
  jigsaw: 'Puzzle', sudoku: 'Sudoku', memory: 'Hafıza', close: 'Kapat', 'snd-master': 'Ana ses', 'snd-game': 'Oyun sesi',
  'snd-ui': 'Arayüz sesi', 'snd-music': 'Müzik', 'snd-mute': 'Sessiz', 'disp-full': 'Tam ekran', 'disp-monitor': 'Ekran', 'disp-window': 'Pencere',
  'flag-world': 'Dünya bayrağı',
};

@Component({
  selector: 'app-admin-assets',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule, AssetPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Görseller & İkonlar</h1>
    <p class="lead">
      Görsel kütüphanesi: buraya yüklediğin resimler ürünlerde, paketlerde, kampanyalarda ve ikonlarda kullanılabilir.
      Aşağıdaki listeden bir ikonu yeni bir resimle değiştirirsen oyunun her yerinde o ikon değişir. "Varsayılan" uygulamadaki çizime döner.
    </p>
    <app-admin-help page="assets" />

    <div class="card">
      <div class="row">
        <h2 style="margin: 0">Kütüphane ({{ assets().length }})</h2>
        <span class="spacer"></span>
        <label class="btn primary">Görsel yükle<input type="file" multiple accept="image/webp,image/png,image/jpeg,image/gif" hidden (change)="upload($event)" /></label>
      </div>
      <p class="note">WEBP, PNG, JPG, GIF · dosya başına en fazla 3 MB. İkonlar için saydam arka planlı, kare, en az 256×256 px önerilir.</p>
      <div class="lib">
        @for (a of assets(); track a.id) {
          <div class="lib-item">
            <img [src]="media(a)" alt="" loading="lazy" />
            <small [title]="a.label">{{ a.label }}</small>
            <span class="muted" style="font-size: 11px">{{ kb(a.size) }} · {{ dt(a.createdAt) }}</span>
            <div class="row" style="gap: 4px">
              <button class="small" (click)="copy(a)">Adresi kopyala</button>
              <button class="small danger" (click)="remove(a)">Sil</button>
            </div>
          </div>
        } @empty {
          <p class="muted">Henüz görsel yüklenmedi.</p>
        }
      </div>
    </div>

    <h2>Oyun ikonları</h2>
    <div class="row" style="margin-bottom: 10px">
      <input [ngModel]="q()" (ngModelChange)="q.set($event)" placeholder="Ara" style="width: 220px" />
      <label class="chk"><input type="checkbox" [ngModel]="onlyChanged()" (ngModelChange)="onlyChanged.set($event)" /> Sadece değiştirilenler</label>
      <span class="spacer"></span>
      <input [(ngModel)]="customName" placeholder="Başka ikon adı (ör. flag-pt)" style="width: 220px" />
      <button (click)="addCustom()">Ekle</button>
    </div>
    <div class="table-wrap">
      <table>
        <tr><th>İkon</th><th>Uygulamadaki</th><th>Panelden</th><th>Ad</th><th></th></tr>
        @for (r of rows(); track r.name) {
          <tr [class.changed]="!!icons()[r.name]">
            <td><b>{{ r.label }}</b></td>
            <td><span class="thumb">@if (r.builtIn) {<img [src]="r.builtIn" alt="" />} @else {<span class="muted">—</span>}</span></td>
            <td><app-asset-picker [value]="icons()[r.name]" (changed)="setIcon(r.name, $event)" /></td>
            <td class="muted">{{ r.name }}</td>
            <td>@if (icons()[r.name]) {<button class="small" (click)="setIcon(r.name, '')">Varsayılan</button>}</td>
          </tr>
        }
      </table>
    </div>
    <div class="sticky-bar">
      <button class="primary" [disabled]="!dirty()" (click)="saveIcons()">İkonları kaydet</button>
      <button [disabled]="!dirty()" (click)="loadIcons()">Vazgeç</button>
      <span class="note">Kaydedince açık oyunlar birkaç dakika içinde yeni ikonları gösterir.</span>
    </div>
  `,
  styles: [
    `
      .lib { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin-top: 12px; }
      .lib-item { display: grid; gap: 4px; justify-items: center; padding: 10px; border-radius: 12px; background: #0b1122; border: 1px solid var(--a-line); }
      .lib-item img { width: 96px; height: 96px; object-fit: contain; }
      .lib-item small { width: 100%; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
    `,
  ],
})
export class AdminAssetsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly assets = signal<AdminAsset[]>([]);
  readonly icons = signal<Record<string, string>>({});
  private saved = signal<Record<string, string>>({});
  readonly q = signal('');
  readonly onlyChanged = signal(false);
  private custom = signal<string[]>([]);
  customName = '';
  readonly dt = dateTime;

  private readonly all: IconRow[] = [
    { name: 'logo', label: LABELS['logo'], builtIn: 'assets/brand/logo-250.webp' },
    ...ICON_NAMES.map((n) => ({ name: n, label: LABELS[n] ?? n.replace('flag-', 'Bayrak: ').toUpperCase(), builtIn: `assets/icons/${n}-64.webp` })),
    ...['laugh', 'cry', 'angry', 'wave', 'sleep', 'party', 'skull', 'fire', 'popper', 'heart', 'rocket', 'like'].map((n) => ({
      name: `art/emotes/${n}`,
      label: `İfade çizimi: ${n}`,
      builtIn: `assets/art/emotes/${n}-64.webp`,
    })),
  ];

  readonly rows = computed(() => {
    const q = this.q().toLowerCase();
    const extra = [...new Set([...this.custom(), ...Object.keys(this.icons())])]
      .filter((n) => !this.all.some((r) => r.name === n))
      .map((n) => ({ name: n, label: n, builtIn: '' }));
    return [...this.all, ...extra].filter(
      (r) => (!this.onlyChanged() || this.icons()[r.name]) && (!q || r.name.includes(q) || r.label.toLowerCase().includes(q)),
    );
  });
  readonly dirty = computed(() => JSON.stringify(this.icons()) !== JSON.stringify(this.saved()));

  ngOnInit(): void {
    void this.loadAssets();
    void this.loadIcons();
  }

  media(a: AdminAsset): string {
    return mediaUrl(`/api/media/${a.file}`);
  }

  kb(n: number): string {
    return n > 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
  }

  async loadAssets(): Promise<void> {
    const l = await this.api.run(this.api.get<AdminAsset[]>('assets'));
    if (l) this.assets.set(l);
  }

  async loadIcons(): Promise<void> {
    const r = await this.api.run(this.api.get<{ values: { icons: Record<string, string> } }>('live'));
    if (r) {
      this.icons.set({ ...r.values.icons });
      this.saved.set({ ...r.values.icons });
    }
  }

  async upload(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    for (const f of files) {
      const a = await this.api.run(this.api.upload(f, f.name.replace(/\.[^.]+$/, '')));
      if (a) this.assets.update((l) => [a, ...l]);
    }
    if (files.length) this.api.notify(`${files.length} görsel yüklendi.`);
  }

  copy(a: AdminAsset): void {
    void navigator.clipboard?.writeText(`/api/media/${a.file}`);
    this.api.notify('Adres kopyalandı.');
  }

  async remove(a: AdminAsset): Promise<void> {
    if (!confirm(`"${a.label}" silinsin mi?`)) return;
    if (await this.api.run(this.api.delete('assets/' + a.id), 'Görsel silindi.')) this.assets.update((l) => l.filter((x) => x.id !== a.id));
  }

  setIcon(name: string, url: string): void {
    const next = { ...this.icons() };
    if (url) next[name] = url;
    else delete next[name];
    this.icons.set(next);
  }

  addCustom(): void {
    const n = this.customName.trim();
    if (!/^[a-z0-9/_-]{2,80}$/.test(n)) return this.api.notify('İkon adı küçük harf, rakam, - ve / içerebilir.', true);
    this.custom.update((c) => [...c, n]);
    this.customName = '';
  }

  async saveIcons(): Promise<void> {
    // The section is replaced as a whole: send every icon, including removals.
    const r = await this.api.run(this.api.put<Record<string, string>>('live/icons', { value: this.icons() }), 'İkonlar kaydedildi.');
    if (r) {
      this.icons.set({ ...r });
      this.saved.set({ ...r });
    }
  }
}

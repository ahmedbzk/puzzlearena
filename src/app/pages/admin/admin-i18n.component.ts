import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { LANGUAGES, LanguageInfo, loadBuiltinDict } from '../../core/i18n/i18n.service';
import { AdminApi, AdminItem } from './admin-api.service';

type Dict = Record<string, string>;

interface Languages {
  extra: LanguageInfo[];
  disabled: string[];
  fallback: string;
}

interface Row {
  key: string;
  tr: string;
  en: string;
  builtin: string;
}

const PAGE = 80;

@Component({
  selector: 'app-admin-i18n',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Diller & Metinler</h1>
    <p class="lead">
      Oyundaki her yazı buradan değiştirilebilir ve yeni dil eklenebilir. Panelde yazdığın metin, uygulamanın içindekinin yerine geçer;
      boş bırakırsan uygulamadaki metne döner. Açık oyunlar yeni metni birkaç dakika içinde alır, güncelleme gerekmez.
    </p>
    <app-admin-help page="i18n" />

    @if (langs(); as L) {
      <div class="card">
        <h2 style="margin-top: 0">Diller</h2>
        <table>
          <tr><th>Kod</th><th>Ad</th><th>İngilizce adı</th><th>Biçim</th><th>Kaynak</th><th>Seçicide</th><th></th></tr>
          @for (l of builtins; track l.id) {
            <tr>
              <td><b>{{ l.id }}</b></td><td>{{ l.label }}</td><td>{{ l.english }}</td><td class="muted">{{ l.locale }}</td><td><span class="pill">uygulamada</span></td>
              <td><input type="checkbox" [checked]="!L.disabled.includes(l.id)" (change)="toggleBuiltin(L, l.id)" [disabled]="l.id === 'tr' || l.id === 'en'" /></td>
              <td></td>
            </tr>
          }
          @for (l of L.extra; track l.id; let i = $index) {
            <tr>
              <td><b>{{ l.id }}</b></td>
              <td><input [(ngModel)]="l.label" style="width: 130px" /></td>
              <td><input [(ngModel)]="l.english" style="width: 130px" /></td>
              <td><input [(ngModel)]="l.locale" style="width: 80px" /> <label class="chk" style="font-weight: 600"><input type="checkbox" [(ngModel)]="l.rtl" /> sağdan sola</label></td>
              <td><span class="pill acc">panel · {{ countFor(l.id) }}</span></td>
              <td><span class="pill ok">açık</span></td>
              <td><button class="small danger" (click)="removeLang(L, i)">Kaldır</button></td>
            </tr>
          }
        </table>
        <div class="row" style="margin-top: 10px">
          <input [(ngModel)]="newLang.id" placeholder="Kod: pt-BR" style="width: 100px" />
          <input [(ngModel)]="newLang.label" placeholder="Kendi adı: Português" style="width: 170px" />
          <input [(ngModel)]="newLang.english" placeholder="İngilizce adı: Portuguese" style="width: 170px" />
          <input [(ngModel)]="newLang.locale" placeholder="Biçim: pt-BR" style="width: 100px" />
          <button (click)="addLang(L)">+ Dil ekle</button>
          <span class="spacer"></span>
          <button class="primary" (click)="saveLangs(L)">Dilleri kaydet</button>
        </div>
        <p class="note">Yeni dil eklenince oyuncuların dil seçicisinde çıkar. Metinlerini aşağıdan doldur (ya da JSON içe aktar); çevrilmeyen metinler İngilizce görünür.
          Bayrak için Görseller'den "flag-&lt;kod&gt;" adlı bir ikon atayabilirsin (yoksa dünya bayrağı).</p>
      </div>
    }

    <h2>Metinler</h2>
    <div class="row" style="margin-bottom: 10px">
      <select [ngModel]="lang()" (ngModelChange)="selectLang($event)">
        @for (l of allLangs(); track l.id) {<option [value]="l.id">{{ l.id.toUpperCase() }} · {{ l.label }}</option>}
      </select>
      <select [ngModel]="group()" (ngModelChange)="group.set($event); page.set(0)">
        <option value="">Tüm bölümler</option>
        @for (g of groups(); track g) {<option [value]="g">{{ g }}</option>}
      </select>
      <select [ngModel]="filter()" (ngModelChange)="filter.set($event); page.set(0)">
        <option value="all">Hepsi</option>
        <option value="changed">Panelde değiştirilenler</option>
        <option value="missing">Bu dilde eksik olanlar</option>
      </select>
      <input [ngModel]="q()" (ngModelChange)="q.set($event); page.set(0)" placeholder="Ara: anahtar veya metin" style="width: 240px" />
      <span class="spacer"></span>
      <button (click)="exportJson()">JSON dışa aktar</button>
      <label class="btn">JSON içe aktar<input type="file" accept="application/json" hidden (change)="importJson($event)" /></label>
    </div>
    <p class="note">{{ filtered().length }} metin · {{ countFor(lang()) }} tanesi panelde değiştirilmiş. {{ '{' }}placeholder{{ '}' }} parçalarını aynen koru (ör. {{ '{n}' }}).</p>
    <div class="table-wrap">
      <table>
        <tr><th style="width: 18%">Anahtar</th><th style="width: 22%">Türkçe</th>@if (lang() !== 'en' && lang() !== 'tr') {<th style="width: 20%">English</th>}<th>{{ lang().toUpperCase() }} (panel metni)</th></tr>
        @for (r of pageRows(); track r.key) {
          <tr [class.changed]="edits()[r.key] !== undefined || overrides()[r.key] !== undefined">
            <td class="muted" style="font-size: 12px; word-break: break-all">{{ r.key }}</td>
            <td style="font-size: 13px">{{ r.tr }}</td>
            @if (lang() !== 'en' && lang() !== 'tr') {<td style="font-size: 13px" class="muted">{{ r.en }}</td>}
            <td>
              <textarea rows="1" style="min-height: 34px" [placeholder]="r.builtin || '(boş: İngilizce görünür)'" [ngModel]="current(r.key)" (ngModelChange)="edit(r.key, $event)"></textarea>
            </td>
          </tr>
        }
      </table>
    </div>
    <div class="pager">
      <button class="small" [disabled]="page() === 0" (click)="page.set(page() - 1)">‹</button>
      <span>{{ page() + 1 }} / {{ pages() }}</span>
      <button class="small" [disabled]="page() + 1 >= pages()" (click)="page.set(page() + 1)">›</button>
    </div>

    <div class="sticky-bar">
      <button class="primary" [disabled]="!dirtyCount()" (click)="save()">Kaydet ({{ dirtyCount() }})</button>
      <button [disabled]="!dirtyCount()" (click)="edits.set({})">Vazgeç</button>
      <span class="note">Boş bırakılan alan uygulamadaki metni (soluk yazı) kullanır.</span>
    </div>
  `,
})
export class AdminI18nComponent implements OnInit {
  private api = inject(AdminApi);
  readonly builtins = LANGUAGES;
  readonly langs = signal<Languages | null>(null);
  readonly lang = signal('en');
  readonly q = signal('');
  readonly group = signal('');
  readonly filter = signal<'all' | 'changed' | 'missing'>('all');
  readonly page = signal(0);
  private tr = signal<Dict>({});
  private en = signal<Dict>({});
  private builtin = signal<Dict>({});
  /** Server-content texts (items, packages, quests) the bundles may not list. */
  private content = signal<Dict>({});
  readonly overrides = signal<Dict>({});
  readonly edits = signal<Dict>({});
  private counts = signal<Record<string, number>>({});
  newLang: LanguageInfo = { id: '', label: '', english: '', locale: '' };

  readonly allLangs = computed(() => [...LANGUAGES, ...(this.langs()?.extra ?? [])]);
  readonly rows = computed<Row[]>(() => {
    const tr = { ...this.content(), ...this.tr() };
    const keys = new Set([...Object.keys(tr), ...Object.keys(this.en()), ...Object.keys(this.overrides())]);
    return [...keys].sort().map((key) => ({ key, tr: tr[key] ?? '', en: this.en()[key] ?? '', builtin: this.builtin()[key] ?? '' }));
  });
  readonly groups = computed(() => [...new Set(this.rows().map((r) => r.key.split('.')[0]))].sort());
  readonly filtered = computed(() => {
    const q = this.q().toLowerCase();
    const g = this.group();
    const f = this.filter();
    const ov = this.overrides();
    return this.rows().filter((r) => {
      if (g && !r.key.startsWith(g + '.')) return false;
      if (f === 'changed' && ov[r.key] === undefined) return false;
      if (f === 'missing' && (r.builtin || ov[r.key])) return false;
      if (q && !(r.key.toLowerCase().includes(q) || r.tr.toLowerCase().includes(q) || r.en.toLowerCase().includes(q) || (ov[r.key] ?? '').toLowerCase().includes(q))) return false;
      return true;
    });
  });
  readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE)));
  readonly pageRows = computed(() => this.filtered().slice(this.page() * PAGE, (this.page() + 1) * PAGE));
  readonly dirtyCount = computed(() => Object.keys(this.edits()).length);

  async ngOnInit(): Promise<void> {
    const [live, items, stats] = await Promise.all([
      this.api.run(this.api.get<{ values: { languages: Languages; store: { coinPackages: { id: string; name: string; badge?: string }[]; gemPackages: { id: string; name: string; badge?: string }[] }; quests: Record<string, { id: string; title: string }[]> } }>('live')),
      this.api.run(this.api.get<AdminItem[]>('items')),
      this.api.run(this.api.get<{ translations: Record<string, number> }>('stats')),
    ]);
    if (live) this.langs.set(structuredClone(live.values.languages));
    if (stats) this.counts.set(stats.translations);
    const content: Dict = {};
    for (const i of items ?? []) {
      content[`item.${i.id}.name`] = i.name;
      content[`item.${i.id}.desc`] = i.description;
    }
    for (const p of [...(live?.values.store.coinPackages ?? []), ...(live?.values.store.gemPackages ?? [])]) {
      content[`pack.${p.id}.name`] = p.name;
      if (p.badge) content[`pack.${p.id}.badge`] = p.badge;
    }
    for (const list of Object.values(live?.values.quests ?? {})) for (const q of list) content[`quest.${q.id}.title`] = q.title;
    this.content.set(content);
    this.tr.set({ ...(await loadBuiltinDict('tr')) });
    this.en.set({ ...(await loadBuiltinDict('en')) });
    await this.selectLang('en');
  }

  countFor(lang: string): number {
    return this.counts()[lang] ?? 0;
  }

  async selectLang(lang: string): Promise<void> {
    if (this.dirtyCount() && !confirm('Kaydedilmemiş değişiklikler var. Dil değişsin mi?')) return;
    this.lang.set(lang);
    this.edits.set({});
    this.page.set(0);
    this.builtin.set({ ...(await loadBuiltinDict(lang)) });
    const ov = await this.api.run(this.api.get<Dict>('translations/' + lang));
    this.overrides.set(ov ?? {});
  }

  current(key: string): string {
    return this.edits()[key] ?? this.overrides()[key] ?? '';
  }

  edit(key: string, value: string): void {
    const next = { ...this.edits() };
    if (value === (this.overrides()[key] ?? '')) delete next[key];
    else next[key] = value;
    this.edits.set(next);
  }

  async save(): Promise<void> {
    const res = await this.api.run(this.api.put<Dict>('translations/' + this.lang(), { entries: this.edits() }), 'Metinler kaydedildi; oyunda güncelleniyor.');
    if (res) {
      this.overrides.set(res);
      this.edits.set({});
      this.counts.update((c) => ({ ...c, [this.lang()]: Object.keys(res).length }));
    }
  }

  /** Every text of the language as the game shows it now (for a translator). */
  exportJson(): void {
    const out: Dict = {};
    for (const r of this.rows()) out[r.key] = this.overrides()[r.key] ?? r.builtin ?? '';
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `puzzlearena-${this.lang()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /** A translated JSON back in: only texts that differ from the built-in ones become panel texts. */
  async importJson(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      this.api.notify('Dosya geçerli bir JSON değil.', true);
      return;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return this.api.notify('JSON bir anahtar → metin listesi olmalı.', true);
    const next = { ...this.edits() };
    let n = 0;
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (typeof v !== 'string' || !/^[A-Za-z0-9_.-]{1,120}$/.test(k)) continue;
      const builtin = this.builtin()[k] ?? '';
      const want = v === builtin ? '' : v;
      if (want !== (this.overrides()[k] ?? '')) {
        next[k] = want;
        n++;
      }
    }
    this.edits.set(next);
    this.api.notify(`${n} metin içe aktarıldı. Kontrol edip Kaydet'e bas.`);
  }

  toggleBuiltin(L: Languages, id: string): void {
    L.disabled = L.disabled.includes(id) ? L.disabled.filter((d) => d !== id) : [...L.disabled, id];
  }

  addLang(L: Languages): void {
    const l = { ...this.newLang, id: this.newLang.id.trim() };
    if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(l.id)) return this.api.notify('Dil kodu "pt" ya da "pt-BR" biçiminde olmalı.', true);
    if (this.allLangs().some((x) => x.id === l.id)) return this.api.notify('Bu dil zaten var.', true);
    if (!l.label) return this.api.notify('Dilin adını yaz.', true);
    L.extra = [...L.extra, { ...l, english: l.english || l.label, locale: l.locale || l.id }];
    this.newLang = { id: '', label: '', english: '', locale: '' };
    this.langs.set({ ...L });
  }

  removeLang(L: Languages, i: number): void {
    if (!confirm(`${L.extra[i].label} dil seçicisinden kaldırılsın mı? (Metinleri silinmez.)`)) return;
    L.extra = L.extra.filter((_, j) => j !== i);
    this.langs.set({ ...L });
  }

  async saveLangs(L: Languages): Promise<void> {
    const r = await this.api.run(this.api.put<Languages>('live/languages', { value: L }), 'Diller kaydedildi.');
    if (r) this.langs.set(structuredClone(r));
  }
}

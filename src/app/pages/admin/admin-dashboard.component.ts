import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AdminHelpMapComponent } from './admin-help.component';
import { RouterLink } from '@angular/router';
import { AdminApi, AdminStats, GAME_LABEL, KIND_LABEL, money } from './admin-api.service';

interface Bar {
  day: string;
  count: number;
  h: number;
}

/** Fills missing days with 0 so the bars line up with the calendar (last 14 days, Turkey time). */
function days14(rows: { day: string; count: number }[]): Bar[] {
  const out: Bar[] = [];
  const now = Date.now() + 3 * 3600_000;
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ day, count: rows.find((r) => r.day === day)?.count ?? 0, h: 0 });
  }
  const max = Math.max(1, ...out.map((b) => b.count));
  for (const b of out) b.h = (b.count / max) * 100;
  return out;
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [AdminHelpMapComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <h1>Özet</h1>
      <span class="spacer"></span>
      <button (click)="load()">Yenile</button>
    </div>
    <p class="lead">Oyunun genel durumu. Buradaki tüm değişiklik ekranları oyuna anında yansır: uygulama güncellemesi gerekmez, açık oyunlar en geç 3 dakika içinde yeni ayarları alır.</p>
    <app-admin-help-map />

    @if (s(); as s) {
      <div class="kpis">
        <div class="kpi"><small>Toplam oyuncu</small><b>{{ s.users }}</b><span>{{ s.banned }} yasaklı</span></div>
        <div class="kpi"><small>Şu an çevrimiçi</small><b>{{ s.onlineNow }}</b><span>son 2 dakika</span></div>
        <div class="kpi"><small>Aktif (24 saat)</small><b>{{ s.activeDay }}</b><span>7 gün: {{ s.activeWeek }}</span></div>
        <div class="kpi"><small>Yeni kayıt (24 saat)</small><b>{{ s.newDay }}</b><span>7 gün: {{ s.newWeek }}</span></div>
        <div class="kpi"><small>Maç (24 saat)</small><b>{{ s.matchesDay }}</b><span>7 gün: {{ s.matchesWeek }}</span></div>
        <div class="kpi"><small>Gerçek gelir (toplam)</small><b>{{ realRevenue() }}</b><span>test satın almaları hariç</span></div>
      </div>

      <div class="grid cols-2" style="margin-top: 14px">
        <div class="card">
          <h2 style="margin-top: 0">Yeni kayıtlar · son 14 gün</h2>
          <div class="bars" role="img" [attr.aria-label]="'Son 14 günde ' + sum(signups()) + ' yeni kayıt'">
            @for (b of signups(); track b.day) {
              <div class="bar" [title]="b.day + ': ' + b.count + ' kayıt'"><i [style.height.%]="b.h"></i></div>
            }
          </div>
          <div class="axis"><span>{{ signups()[0].day.slice(5) }}</span><span>bugün · {{ signups()[13].count }}</span></div>
        </div>
        <div class="card">
          <h2 style="margin-top: 0">Oynanan maçlar · son 14 gün</h2>
          <div class="bars" role="img" [attr.aria-label]="'Son 14 günde ' + sum(matches()) + ' maç'">
            @for (b of matches(); track b.day) {
              <div class="bar" [title]="b.day + ': ' + b.count + ' maç'"><i [style.height.%]="b.h"></i></div>
            }
          </div>
          <div class="axis"><span>{{ matches()[0].day.slice(5) }}</span><span>bugün · {{ matches()[13].count }}</span></div>
        </div>
      </div>

      <div class="grid cols-3" style="margin-top: 14px">
        <div>
          <h2>Gelir (sağlayıcıya göre)</h2>
          <table>
            <tr><th>Sağlayıcı</th><th class="num">Sipariş</th><th class="num">Toplam</th><th class="num">7 gün</th></tr>
            @for (r of s.revenue; track r.provider) {
              <tr>
                <td>{{ r.provider }} @if (r.provider === 'dev') {<span class="pill warn">test</span>}</td>
                <td class="num">{{ r.count }}</td>
                <td class="num">{{ money(r.cents) }}</td>
                <td class="num">{{ money(week(r.provider)) }}</td>
              </tr>
            } @empty {
              <tr><td colspan="4" class="muted">Henüz satın alma yok.</td></tr>
            }
          </table>
          <p class="note">"dev" = yerel test satın alması (para alınmaz). Mağazalara çıkınca steam / google / apple satırları görünür.</p>
        </div>
        <div>
          <h2>Mod kullanımı (7 gün)</h2>
          <table>
            <tr><th>Oyun</th><th>Mod</th><th class="num">Maç</th></tr>
            @for (r of byKind(); track r.game + r.kind) {
              <tr><td>{{ game[r.game] ?? r.game }}</td><td>{{ kind[r.kind] ?? r.kind }}</td><td class="num">{{ r.count }}</td></tr>
            }
          </table>
        </div>
        <div>
          <h2>En çok satan ürünler</h2>
          <table>
            <tr><th>Ürün</th><th class="num">Satış</th></tr>
            @for (r of s.topItems; track r.id) {
              <tr><td>{{ r.name }} <span class="muted">· {{ r.id }}</span></td><td class="num">{{ r.sold }}</td></tr>
            } @empty {
              <tr><td colspan="2" class="muted">Henüz satış yok.</td></tr>
            }
          </table>
          <p class="note">Panel çevirileri: {{ translationSummary() }} · <a routerLink="/admin/ceviriler">düzenle</a></p>
        </div>
      </div>
    } @else {
      <p class="muted">Yükleniyor…</p>
    }
  `,
  styles: [
    `
      .bars { display: grid; grid-template-columns: repeat(14, 1fr); gap: 2px; align-items: end; height: 140px; border-bottom: 1px solid rgba(255, 255, 255, 0.15); }
      .bar { height: 100%; display: flex; align-items: flex-end; padding: 0 3px; cursor: default; }
      .bar i { display: block; width: 100%; min-height: 2px; border-radius: 4px 4px 0 0; background: #8b7cff; }
      .bar:hover i { background: #b3a8ff; }
      .axis { display: flex; justify-content: space-between; margin-top: 6px; font-size: 12px; color: var(--a-dim); }
    `,
  ],
})
export class AdminDashboardComponent implements OnInit {
  private api = inject(AdminApi);
  readonly s = signal<AdminStats | null>(null);
  readonly money = money;
  readonly game: Record<string, string | undefined> = GAME_LABEL;
  readonly kind: Record<string, string | undefined> = KIND_LABEL;

  readonly signups = computed(() => days14(this.s()?.signups ?? []));
  readonly matches = computed(() => days14(this.s()?.matchesPerDay ?? []));
  readonly byKind = computed(() => [...(this.s()?.matchesByKind ?? [])].sort((a, b) => b.count - a.count));
  readonly realRevenue = computed(() => money((this.s()?.revenue ?? []).filter((r) => r.provider !== 'dev').reduce((a, r) => a + r.cents, 0)));
  readonly translationSummary = computed(() => {
    const t = this.s()?.translations ?? {};
    const parts = Object.entries(t).map(([l, n]) => `${l.toUpperCase()} ${n}`);
    return parts.length ? parts.join(', ') : 'değişiklik yok';
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const s = await this.api.run(this.api.get<AdminStats>('stats'));
    if (s) this.s.set(s);
  }

  week(provider: string): number {
    return this.s()?.revenueWeek.find((r) => r.provider === provider)?.cents ?? 0;
  }

  sum(b: Bar[]): number {
    return b.reduce((a, x) => a + x.count, 0);
  }
}

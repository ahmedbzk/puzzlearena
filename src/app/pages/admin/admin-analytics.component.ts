import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AdminApi } from './admin-api.service';
import { AdminHelpComponent } from './admin-help.component';

interface Rate {
  pct: number | null;
  players: number;
}
interface Flow {
  day: string;
  in: number;
  out: number;
}
interface ReasonRow {
  reason: string;
  in: number;
  out: number;
}
interface Analytics {
  days: number;
  dau: { day: string; users: number }[];
  retention: { day: string; registered: number; d1: number | null; d3: number | null; d7: number | null }[];
  summary: { d1: Rate; d3: Rate; d7: Rate; avgDau: number };
  economy: {
    coins: Flow[];
    gems: Flow[];
    coinReasons: ReasonRow[];
    gemReasons: ReasonRow[];
    circulation: { coins: number; gems: number; players: number };
    topItems: { item: string; sold: number; coins: number; gems: number }[];
  };
  cheats: { id: number; userId: number; username: string; kind: string; detail: string | null; at: string }[];
}

/** Cheat flag kind → panel label. */
const CHEAT: Record<string, string> = {
  speed: 'Maçta insan üstü hız',
  daily_proof: 'Günün Oyunu: kanıt yok',
  daily_time: 'Günün Oyunu: imkânsız süre',
  match_proof: 'Bot maçı: doğrulanamayan çözüm',
};

/** Ledger reason → panel label. */
const REASON: Record<string, string> = {
  signup: 'Kayıt hediyesi',
  match: 'Maç ödülü',
  daily: 'Günlük ödül',
  quest: 'Görev ödülü',
  clan: 'Klan (kurma / sandık)',
  coin_purchase: 'Altın paketi (para)',
  gem_purchase: 'Elmas paketi (para)',
  item_purchase: 'Market alışverişi',
  opening_balance: 'Açılış bakiyesi',
  season_pass: 'Premium sezon bileti',
  season_reward: 'Sezon bileti ödülü',
  season_end: 'Sezon sonu lig ödülü',
  gem_exchange: 'Elmasla altın alma',
  gold_exchange: 'Elmasla altın alma',
  energy_purchase: 'Enerji alımı',
  daily_challenge: 'Günün Oyunu',
  admin: 'Panelden düzeltme',
  refund: 'İade',
  referral: 'Davet ödülü',
  achievement: 'Başarım ödülü',
  mail: 'Posta hediyesi',
  gift: 'Arkadaşa hediye',
  tournament: 'Cumartesi turnuvası',
};

/** One chart column: bar heights in % of the chart and the tooltip lines. */
interface Col {
  day: string;
  up: number;
  down: number;
  tip: string[];
}

const fmt = (n: number) => n.toLocaleString('tr-TR');
const shortDay = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/**
 * Analiz: are players coming back (retention, daily actives) and is the economy healthy
 * (gold/gems earned vs spent, by source). Numbers come from /admin/analytics.
 */
@Component({
  selector: 'app-admin-analytics',
  standalone: true,
  imports: [AdminHelpComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <h1>Analiz</h1>
      <span class="spacer"></span>
      <div class="tabs" style="margin: 0">
        @for (d of ranges; track d) {
          <button [class.on]="days() === d" (click)="load(d)">Son {{ d }} gün</button>
        }
      </div>
    </div>
    <p class="lead">Oyuncular geri geliyor mu, ekonomi dengede mi? Gün sınırları Türkiye saatine göredir. Grafiklerde bir sütunun üstüne gelince o günün sayıları görünür.</p>
    <app-admin-help page="analytics" />

    @if (a(); as a) {
      <div class="kpis">
        <div class="kpi"><small>Ertesi gün dönen (D1)</small><b>{{ pct(a.summary.d1) }}</b><span>{{ a.summary.d1.players }} yeni oyuncu içinde</span></div>
        <div class="kpi"><small>3. gün dönen (D3)</small><b>{{ pct(a.summary.d3) }}</b><span>{{ a.summary.d3.players }} yeni oyuncu içinde</span></div>
        <div class="kpi"><small>7. gün dönen (D7)</small><b>{{ pct(a.summary.d7) }}</b><span>{{ a.summary.d7.players }} yeni oyuncu içinde</span></div>
        <div class="kpi"><small>Günlük aktif (ortalama)</small><b>{{ a.summary.avgDau }}</b><span>son {{ a.days }} gün</span></div>
        <div class="kpi"><small>Oyuncuların elindeki altın</small><b>{{ n(a.economy.circulation.coins) }}</b><span>kişi başı {{ n(perHead(a.economy.circulation.coins, a.economy.circulation.players)) }}</span></div>
        <div class="kpi"><small>Oyuncuların elindeki elmas</small><b>{{ n(a.economy.circulation.gems) }}</b><span>kişi başı {{ n(perHead(a.economy.circulation.gems, a.economy.circulation.players)) }}</span></div>
      </div>
      <p class="note">D1 = o gün kayıt olanların yüzde kaçı ertesi gün tekrar oyuna girdi. Mobil oyunlarda D1 için %35-40, D7 için %15 iyi kabul edilir. Henüz dolmamış günler hesaba katılmaz.</p>

      <div class="grid cols-2" style="margin-top: 14px">
        <div class="card">
          <h2 style="margin-top: 0">Günlük aktif oyuncu</h2>
          <div class="chart" [style.--n]="dauCols().length">
            @for (c of dauCols(); track c.day) {
              <div class="col" (mouseenter)="hover.set({ chart: 'dau', day: c.day, tip: c.tip })" (mouseleave)="hover.set(null)">
                <i class="up s1" [style.height.%]="c.up"></i>
                @if (hover()?.chart === 'dau' && hover()?.day === c.day) {
                  <div class="tip">@for (l of c.tip; track $index) {<div>{{ l }}</div>}</div>
                }
              </div>
            }
          </div>
          <div class="axis"><span>{{ short(a.dau[0].day) }}</span><span>bugün</span></div>
        </div>

        <div class="card">
          <h2 style="margin-top: 0">Altın akışı</h2>
          <div class="legend"><span><i class="s1"></i> Kazanılan (yukarı)</span><span><i class="s2"></i> Harcanan (aşağı)</span></div>
          <div class="chart mirror" [style.--n]="coinCols().length">
            @for (c of coinCols(); track c.day) {
              <div class="col" (mouseenter)="hover.set({ chart: 'coins', day: c.day, tip: c.tip })" (mouseleave)="hover.set(null)">
                <span class="half top"><i class="up s1" [style.height.%]="c.up"></i></span>
                <span class="half bottom"><i class="down s2" [style.height.%]="c.down"></i></span>
                @if (hover()?.chart === 'coins' && hover()?.day === c.day) {
                  <div class="tip">@for (l of c.tip; track $index) {<div>{{ l }}</div>}</div>
                }
              </div>
            }
          </div>
          <div class="axis"><span>{{ short(a.economy.coins[0].day) }}</span><span>bugün</span></div>
          <p class="note">Kazanılan sürekli harcanandan çok fazlaysa altın değer kaybeder (enflasyon): ödülleri azaltmayı ya da yeni harcama yerleri eklemeyi düşün.</p>
        </div>
      </div>

      <div class="grid cols-2" style="margin-top: 12px">
        <div>
          <h2>Altın: nereden geldi, nereye gitti</h2>
          <div class="table-wrap">
            <table>
              <tr><th>Kaynak</th><th class="num">Kazanılan</th><th class="num">Harcanan</th></tr>
              @for (r of a.economy.coinReasons; track r.reason) {
                <tr><td>{{ label(r.reason) }}</td><td class="num">{{ r.in ? '+' + n(r.in) : '—' }}</td><td class="num">{{ r.out ? '−' + n(r.out) : '—' }}</td></tr>
              } @empty {
                <tr><td colspan="3" class="muted">Bu dönemde hareket yok.</td></tr>
              }
              <tr class="total"><td>Toplam</td><td class="num">+{{ n(sumIn(a.economy.coinReasons)) }}</td><td class="num">−{{ n(sumOut(a.economy.coinReasons)) }}</td></tr>
            </table>
          </div>
        </div>
        <div>
          <h2>Elmas: nereden geldi, nereye gitti</h2>
          <div class="table-wrap">
            <table>
              <tr><th>Kaynak</th><th class="num">Kazanılan</th><th class="num">Harcanan</th></tr>
              @for (r of a.economy.gemReasons; track r.reason) {
                <tr><td>{{ label(r.reason) }}</td><td class="num">{{ r.in ? '+' + n(r.in) : '—' }}</td><td class="num">{{ r.out ? '−' + n(r.out) : '—' }}</td></tr>
              } @empty {
                <tr><td colspan="3" class="muted">Bu dönemde hareket yok.</td></tr>
              }
              <tr class="total"><td>Toplam</td><td class="num">+{{ n(sumIn(a.economy.gemReasons)) }}</td><td class="num">−{{ n(sumOut(a.economy.gemReasons)) }}</td></tr>
            </table>
          </div>
        </div>
      </div>

      <h2>En çok satan ürünler</h2>
      <div class="table-wrap">
        <table>
          <tr><th>Ürün</th><th class="num">Satış</th><th class="num">Altın</th><th class="num">Elmas</th></tr>
          @for (r of a.economy.topItems; track r.item) {
            <tr><td>{{ r.item }}</td><td class="num">{{ n(r.sold) }}</td><td class="num">{{ r.coins ? n(r.coins) : '—' }}</td><td class="num">{{ r.gems ? n(r.gems) : '—' }}</td></tr>
          } @empty {
            <tr><td colspan="4" class="muted">Bu dönemde satış yok.</td></tr>
          }
        </table>
      </div>

      <h2>Hile şüphesi</h2>
      <p class="note">Sunucunun reddettiği, ancak hileyle yapılabilecek hamleler. Oyuncu başına türe göre 10 dakikada en fazla bir kayıt. Tek kayıt bağlantı kopması olabilir; tekrar edenlere bak.</p>
      <div class="table-wrap">
        <table>
          <tr><th>Zaman</th><th>Oyuncu</th><th>Tür</th><th>Ayrıntı</th></tr>
          @for (c of a.cheats; track c.id) {
            <tr><td>{{ c.at.slice(0, 16).replace('T', ' ') }}</td><td>{{ c.username }} <span class="muted">#{{ c.userId }}</span></td><td>{{ cheat(c.kind) }}</td><td class="muted">{{ c.detail }}</td></tr>
          } @empty {
            <tr><td colspan="4" class="muted">Kayıt yok.</td></tr>
          }
        </table>
      </div>

      <h2>Kayıt gününe göre geri dönüş</h2>
      <p class="note">Her satır o gün kayıt olan oyuncular. "—" = o gün henüz gelmedi.</p>
      <div class="table-wrap">
        <table>
          <tr><th>Kayıt günü</th><th class="num">Yeni oyuncu</th><th class="num">D1</th><th class="num">D3</th><th class="num">D7</th><th class="num">Aktif oyuncu (o gün)</th></tr>
          @for (r of cohortRows(); track r.day) {
            <tr>
              <td>{{ r.day }}</td>
              <td class="num">{{ r.registered }}</td>
              <td class="num">{{ cell(r.d1, r.registered) }}</td>
              <td class="num">{{ cell(r.d3, r.registered) }}</td>
              <td class="num">{{ cell(r.d7, r.registered) }}</td>
              <td class="num">{{ dauOf(r.day) }}</td>
            </tr>
          }
        </table>
      </div>
    } @else {
      <p class="muted">Yükleniyor…</p>
    }
  `,
  styles: [
    `
      .chart { position: relative; display: grid; grid-template-columns: repeat(var(--n), 1fr); align-items: end; height: 170px; border-bottom: 1px solid rgba(255, 255, 255, 0.18); }
      .chart.mirror { align-items: stretch; height: 220px; border-bottom: none; }
      .col { position: relative; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; padding: 0 1px; cursor: default; }
      .col:hover { background: rgba(255, 255, 255, 0.05); }
      .mirror .col { justify-content: stretch; }
      .half { flex: 1; display: flex; padding: 0 0; }
      .half.top { align-items: flex-end; border-bottom: 1px solid rgba(255, 255, 255, 0.25); }
      .half.bottom { align-items: flex-start; }
      .col i { display: block; width: 100%; min-height: 0; }
      .up { border-radius: 4px 4px 0 0; }
      .down { border-radius: 0 0 4px 4px; }
      .s1 { background: #338ced; }
      .s2 { background: #e76624; }
      .tip {
        position: absolute; bottom: calc(100% + 6px); left: 50%; transform: translateX(-50%); z-index: 3; white-space: nowrap;
        padding: 6px 9px; border-radius: 8px; font-size: 12px; line-height: 1.45; color: var(--a-text);
        background: #0b1122; border: 1px solid rgba(255, 255, 255, 0.18); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5); pointer-events: none;
      }
      .tip div:first-child { font-weight: 800; }
      .axis { display: flex; justify-content: space-between; margin-top: 6px; font-size: 12px; color: var(--a-dim); }
      .legend { display: flex; gap: 16px; margin: -4px 0 8px; font-size: 12px; color: var(--a-text); }
      .legend i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; border-radius: 3px; vertical-align: -1px; }
      tr.total td { font-weight: 800; border-top: 1px solid rgba(255, 255, 255, 0.2); }
    `,
  ],
})
export class AdminAnalyticsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly ranges = [14, 30, 60, 90];
  readonly days = signal(30);
  readonly a = signal<Analytics | null>(null);
  readonly hover = signal<{ chart: string; day: string; tip: string[] } | null>(null);

  readonly dauCols = computed<Col[]>(() => {
    const a = this.a();
    if (!a) return [];
    const max = Math.max(1, ...a.dau.map((d) => d.users));
    return a.dau.map((d) => ({ day: d.day, up: (d.users / max) * 100, down: 0, tip: [d.day, `${fmt(d.users)} aktif oyuncu`] }));
  });

  readonly coinCols = computed<Col[]>(() => {
    const a = this.a();
    if (!a) return [];
    const max = Math.max(1, ...a.economy.coins.flatMap((d) => [d.in, d.out]));
    return a.economy.coins.map((d) => ({
      day: d.day,
      up: (d.in / max) * 100,
      down: (d.out / max) * 100,
      tip: [d.day, `Kazanılan: +${fmt(d.in)}`, `Harcanan: −${fmt(d.out)}`, `Fark: ${d.in - d.out >= 0 ? '+' : '−'}${fmt(Math.abs(d.in - d.out))}`],
    }));
  });

  /** Newest first; days with nobody signing up are skipped. */
  readonly cohortRows = computed(() => [...(this.a()?.retention ?? [])].filter((r) => r.registered > 0).reverse());

  ngOnInit(): void {
    void this.load(30);
  }

  async load(days: number): Promise<void> {
    this.days.set(days);
    const r = await this.api.run(this.api.get<Analytics>('analytics', { days }));
    if (r) this.a.set(r);
  }

  pct(r: Rate): string {
    return r.pct === null ? '—' : `%${r.pct.toLocaleString('tr-TR')}`;
  }

  cell(back: number | null, reg: number): string {
    if (back === null) return '—';
    return `${back} (%${Math.round((back / reg) * 100)})`;
  }

  dauOf(day: string): number {
    return this.a()?.dau.find((d) => d.day === day)?.users ?? 0;
  }

  n(v: number): string {
    return fmt(v);
  }

  short(d: string): string {
    return shortDay(d);
  }

  perHead(total: number, players: number): number {
    return players ? Math.round(total / players) : 0;
  }

  cheat(kind: string): string {
    return CHEAT[kind] ?? kind;
  }

  label(reason: string): string {
    return REASON[reason] ?? reason;
  }

  sumIn(rows: ReasonRow[]): number {
    return rows.reduce((s, r) => s + r.in, 0);
  }

  sumOut(rows: ReasonRow[]): number {
    return rows.reduce((s, r) => s + r.out, 0);
  }
}

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApi, dateTime } from './admin-api.service';
import { AdminHelpComponent } from './admin-help.component';

interface ReportRow {
  id: number;
  reason: 'cheat' | 'abuse' | 'name' | 'other';
  note: string | null;
  context: string | null;
  status: 'open' | 'closed';
  handledBy: string | null;
  createdAt: string;
  reporter: { id: number; username: string };
  target: { id: number; username: string; avatar: string; banned: boolean; openReports: number };
  /** Last private messages between the two (deleted ones too, as evidence). */
  messages?: { id: number; fromTarget: boolean; text: string; at: string; deleted: boolean }[];
}
interface ReportPage {
  total: number;
  open: number;
  pages: number;
  reports: ReportRow[];
}

const REASON: Record<string, string> = { cheat: 'Hile', abuse: 'Küfür / hakaret', name: 'Uygunsuz isim', other: 'Diğer' };

/** Player reports ("Şikâyet et" in the game): look, ban if needed, close. */
@Component({
  selector: 'app-admin-reports',
  standalone: true,
  imports: [RouterLink, AdminHelpComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Şikâyetler</h1>
    <p class="lead">Oyuncuların oyun içinden gönderdiği şikâyetler. Aynı oyuncu hakkında çok şikâyet varsa önce ona bak. Yasaklamak için oyuncuyu aç; işin bitince şikâyeti kapat.</p>
    <app-admin-help page="reports" />

    <div class="row" style="margin-bottom: 12px">
      <div class="tabs" style="margin: 0">
        <button [class.on]="status() === 'open'" (click)="go('open', 1)">Açık ({{ data()?.open ?? 0 }})</button>
        <button [class.on]="status() === 'closed'" (click)="go('closed', 1)">Kapatılan</button>
        <button [class.on]="status() === 'all'" (click)="go('all', 1)">Hepsi</button>
      </div>
      <span class="spacer"></span>
      <span class="muted">{{ data()?.total ?? 0 }} şikâyet</span>
    </div>

    <div class="table-wrap">
      <table>
        <tr><th>Tarih</th><th>Şikâyet edilen</th><th>Sebep</th><th>Not</th><th>Nerede</th><th>Şikâyet eden</th><th></th></tr>
        @for (r of data()?.reports ?? []; track r.id) {
          <tr>
            <td class="muted" style="white-space: nowrap">{{ dt(r.createdAt) }}</td>
            <td>
              <a [routerLink]="['/admin/oyuncular']" [queryParams]="{ id: r.target.id }"><b>{{ r.target.username }}</b></a>
              @if (r.target.openReports > 1) {<span class="pill bad" style="margin-left: 6px">{{ r.target.openReports }} açık şikâyet</span>}
              @if (r.target.banned) {<span class="pill" style="margin-left: 6px">yasaklı</span>}
            </td>
            <td><span class="pill" [class.warn]="r.reason === 'cheat'" [class.bad]="r.reason === 'abuse'">{{ reason(r.reason) }}</span></td>
            <td style="max-width: 320px">{{ r.note || '—' }}
              @if (r.messages?.length) {
                <details class="dm-ev">
                  <summary>Özel mesajlar ({{ r.messages!.length }})</summary>
                  @for (m of r.messages; track m.id) {
                    <div [style.opacity]="m.deleted ? 0.6 : 1"><b>{{ m.fromTarget ? r.target.username : r.reporter.username }}:</b> {{ m.text }}@if (m.deleted) { <i>(silindi)</i>}</div>
                  }
                </details>
              }
            </td>
            <td class="muted">{{ where(r.context) }}</td>
            <td><a [routerLink]="['/admin/oyuncular']" [queryParams]="{ id: r.reporter.id }">{{ r.reporter.username }}</a></td>
            <td style="white-space: nowrap">
              @if (r.status === 'open') {
                <button class="small" (click)="close(r, false)">Kapat</button>
                @if (r.target.openReports > 1) {
                  <button class="small" (click)="close(r, true)" title="Bu oyuncu hakkındaki bütün açık şikâyetleri kapat">Hepsini kapat</button>
                }
              } @else {
                <span class="muted">{{ r.handledBy }}</span>
              }
            </td>
          </tr>
        } @empty {
          <tr><td colspan="7" class="muted">{{ status() === 'open' ? 'Açık şikâyet yok. 🎉' : 'Kayıt yok.' }}</td></tr>
        }
      </table>
    </div>
    @if ((data()?.pages ?? 1) > 1) {
      <div class="pager">
        <button [disabled]="page() <= 1" (click)="go(status(), page() - 1)">‹ Önceki</button>
        <span>{{ page() }} / {{ data()?.pages }}</span>
        <button [disabled]="page() >= (data()?.pages ?? 1)" (click)="go(status(), page() + 1)">Sonraki ›</button>
      </div>
    }
  `,
})
export class AdminReportsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly status = signal<'open' | 'closed' | 'all'>('open');
  readonly page = signal(1);
  readonly data = signal<ReportPage | null>(null);
  readonly dt = dateTime;

  ngOnInit(): void {
    void this.go('open', 1);
  }

  async go(status: 'open' | 'closed' | 'all', page: number): Promise<void> {
    this.status.set(status);
    this.page.set(page);
    const r = await this.api.run(this.api.get<ReportPage>('reports', { status, page }));
    if (r) this.data.set(r);
  }

  reason(r: string): string {
    return REASON[r] ?? r;
  }

  where(ctx: string | null): string {
    if (!ctx) return '—';
    const [kind, ref] = ctx.split(':');
    const names: Record<string, string> = { friends: 'Arkadaş listesi', ladder: 'Sıralama', match: 'Maç sonucu', room: 'Oda' };
    return `${names[kind] ?? kind}${ref ? ' · ' + ref : ''}`;
  }

  async close(r: ReportRow, all: boolean): Promise<void> {
    const res = await this.api.run(this.api.post<{ closed: number }>(`reports/${r.id}/close${all ? '?all=1' : ''}`), all ? 'Şikâyetler kapatıldı.' : 'Şikâyet kapatıldı.');
    if (res) {
      void this.go(this.status(), this.page());
      this.api.refreshReportCount();
    }
  }
}

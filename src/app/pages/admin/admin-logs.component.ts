import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { AdminApi, AdminLogRow, Paged, dateTime } from './admin-api.service';

const ACTIONS: Record<string, string> = {
  user: 'Oyuncu',
  item: 'Ürün',
  live: 'Ayar',
  campaign: 'Kampanya',
  i18n: 'Metin',
  asset: 'Görsel',
  purchase: 'Satın alma',
};

@Component({
  selector: 'app-admin-logs',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>İşlem Kaydı</h1>
    <p class="lead">Panelde yapılan her değişiklik: kim, ne zaman, neyi değiştirdi.</p>
    <app-admin-help page="logs" />
    <div class="row" style="margin-bottom: 10px">
      <select [(ngModel)]="action" (change)="go(1)">
        <option value="">Hepsi</option>
        @for (a of actionKeys; track a) {<option [value]="a">{{ actions[a] }}</option>}
      </select>
      <span class="muted">{{ data()?.total ?? 0 }} kayıt</span>
    </div>
    <div class="table-wrap">
      <table>
        <tr><th>Tarih</th><th>Yönetici</th><th>İşlem</th><th>Hedef</th><th>Ayrıntı</th></tr>
        @for (r of data()?.rows ?? []; track r.id) {
          <tr>
            <td class="muted">{{ dt(r.createdAt) }}</td>
            <td>{{ r.adminName }}</td>
            <td><span class="pill acc">{{ r.action }}</span></td>
            <td>{{ r.target }}</td>
            <td>
              @if (r.detail) {
                @if (open() === r.id) {
                  <pre class="detail" (click)="open.set(null)">{{ pretty(r.detail) }}</pre>
                } @else {
                  <button class="link" (click)="open.set(r.id)">göster</button>
                }
              }
            </td>
          </tr>
        } @empty {
          <tr><td colspan="5" class="muted">Kayıt yok.</td></tr>
        }
      </table>
    </div>
    @if ((data()?.pages ?? 1) > 1) {
      <div class="pager">
        <button class="small" [disabled]="page() <= 1" (click)="go(page() - 1)">‹</button>
        <span>{{ page() }} / {{ data()?.pages }}</span>
        <button class="small" [disabled]="page() >= (data()?.pages ?? 1)" (click)="go(page() + 1)">›</button>
      </div>
    }
  `,
  styles: [`.detail { max-width: 560px; max-height: 300px; overflow: auto; margin: 0; padding: 8px; border-radius: 8px; background: #0b1122; font-size: 12px; white-space: pre-wrap; cursor: pointer; }`],
})
export class AdminLogsComponent implements OnInit {
  private api = inject(AdminApi);
  action = '';
  readonly actions = ACTIONS;
  readonly actionKeys = Object.keys(ACTIONS);
  readonly page = signal(1);
  readonly open = signal<number | null>(null);
  readonly data = signal<Paged<AdminLogRow> | null>(null);
  readonly dt = dateTime;

  ngOnInit(): void {
    void this.go(1);
  }

  pretty(s: string): string {
    try {
      return JSON.stringify(JSON.parse(s), null, 2);
    } catch {
      return s;
    }
  }

  async go(p: number): Promise<void> {
    this.page.set(p);
    const d = await this.api.run(this.api.get<Paged<AdminLogRow>>('logs', { page: p, action: this.action }));
    if (d) this.data.set(d);
  }
}

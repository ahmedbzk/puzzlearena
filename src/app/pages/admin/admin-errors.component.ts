import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { AdminApi, dateTime } from './admin-api.service';

interface ClientErrorRow {
  id: number;
  message: string;
  stack: string | null;
  url: string | null;
  platform: string;
  userAgent: string | null;
  userId: number | null;
  count: number;
  firstAt: string;
  lastAt: string;
}

@Component({
  selector: 'app-admin-errors',
  standalone: true,
  imports: [AdminHelpComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Hatalar</h1>
    <p class="lead">Oyuncuların tarayıcısında ve telefonunda çıkan hatalar. Aynı hata tek satırdır, sayısı artar.</p>
    <app-admin-help page="errors" />
    <div class="row" style="margin-bottom: 10px">
      <button class="small" (click)="load()">Yenile</button>
      @if (rows().length) {<button class="small danger" (click)="clearAll()">Hepsini sil</button>}
      <span class="muted">{{ rows().length }} farklı hata</span>
    </div>
    <div class="table-wrap">
      <table>
        <tr><th>Son</th><th>Sayı</th><th>Yer</th><th>Hata</th><th>Ekran</th><th></th></tr>
        @for (r of rows(); track r.id) {
          <tr>
            <td class="muted">{{ dt(r.lastAt) }}</td>
            <td><b>{{ r.count }}</b></td>
            <td><span class="pill" [class.acc]="r.platform === 'android'">{{ r.platform === 'android' ? 'Android' : 'Web' }}</span></td>
            <td>
              <button class="link msg" (click)="open.set(open() === r.id ? null : r.id)">{{ r.message }}</button>
              @if (open() === r.id) {
                <pre class="detail">{{ r.stack || '(yığın yok)' }}

İlk: {{ dt(r.firstAt) }} · Oyuncu: {{ r.userId ?? 'giriş yapmamış' }}
{{ r.userAgent }}</pre>
              }
            </td>
            <td class="muted">{{ r.url }}</td>
            <td><button class="small" (click)="remove(r)">Çözüldü</button></td>
          </tr>
        } @empty {
          <tr><td colspan="6" class="muted">Hata yok. 🎉</td></tr>
        }
      </table>
    </div>
  `,
  styles: [
    `.detail { max-width: 640px; max-height: 320px; overflow: auto; margin: 6px 0 0; padding: 8px; border-radius: 8px; background: #0b1122; font-size: 12px; white-space: pre-wrap; }
     .msg { text-align: left; max-width: 520px; word-break: break-word; }`,
  ],
})
export class AdminErrorsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly rows = signal<ClientErrorRow[]>([]);
  readonly open = signal<number | null>(null);
  readonly dt = dateTime;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const d = await this.api.run(this.api.get<ClientErrorRow[]>('client-errors'));
    if (d) this.rows.set(d);
  }

  async remove(r: ClientErrorRow): Promise<void> {
    if (await this.api.run(this.api.delete(`client-errors/${r.id}`), 'Silindi')) this.rows.update((l) => l.filter((x) => x.id !== r.id));
  }

  async clearAll(): Promise<void> {
    if (!confirm('Bütün hata kayıtları silinsin mi?')) return;
    if (await this.api.run(this.api.delete('client-errors'), 'Hepsi silindi')) this.rows.set([]);
  }
}

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, LocalText, dateTime } from './admin-api.service';
import { LocalTextComponent } from './local-text.component';

interface NotifRow {
  id: number;
  to: string | null;
  title: LocalText;
  body: LocalText;
  route: string | null;
  sentBy: string | null;
  createdAt: string;
  expiresAt: string | null;
  read: number;
}
interface NotifPage {
  total: number;
  pages: number;
  items: NotifRow[];
}

const empty = () => ({
  audience: 'all' as 'all' | 'users',
  usernames: '',
  title: {} as LocalText,
  body: {} as LocalText,
  route: '',
  expiresDays: 7,
});

/** Quick in-app routes for the notification button. */
const ROUTES = [
  { path: '', label: '— bağlantı yok —' },
  { path: '/market', label: 'Market' },
  { path: '/market?tab=gems', label: 'Market · Elmas' },
  { path: '/gunun-oyunu', label: 'Günün Oyunu' },
  { path: '/profil', label: 'Profil' },
  { path: '/profil?sekme=hesap', label: 'Profil · Hesap' },
  { path: '/oyunlar', label: 'Oyunlar' },
];

/**
 * Bell notifications: a short message to every player or to chosen players. No gifts (those go
 * through Duyurular & Hediye); running campaigns appear under the bell on their own.
 */
@Component({
  selector: 'app-admin-notifications',
  standalone: true,
  imports: [FormsModule, LocalTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Bildirimler</h1>
    <p class="lead">
      Oyuncuların zil (🔔) listesine kısa bir bildirim gönder. Oyuncu zili açınca okunmuş sayılır ve kırmızı nokta kalkar.
      Aktif kampanyalar zile kendiliğinden düşer, ayrıca göndermen gerekmez. Hediye eklemek için "Duyurular & Hediye" sayfasını kullan.
    </p>

    <div class="card">
      <h2 style="margin-top: 0">Yeni bildirim</h2>
      <div class="form">
        <label class="f">Kime
          <select [(ngModel)]="d.audience">
            <option value="all">Tüm oyuncular</option>
            <option value="users">Belirli oyuncular</option>
          </select>
        </label>
        @if (d.audience === 'users') {
          <label class="f wide">Kullanıcı adları <small>Virgülle ya da alt alta yaz (en fazla 500).</small>
            <textarea [(ngModel)]="d.usernames" placeholder="ahmet, ayse_42"></textarea>
          </label>
        }
        <div class="f wide"><span class="note">Başlık (Türkçe zorunlu, diğer diller isteğe bağlı)</span><app-local-text [(value)]="d.title" /></div>
        <div class="f wide"><span class="note">Kısa metin (isteğe bağlı)</span><app-local-text [(value)]="d.body" [multiline]="true" /></div>
        <label class="f">Tıklayınca açılsın
          <select [(ngModel)]="d.route">
            @for (r of routes; track r.path) {
              <option [value]="r.path">{{ r.label }}</option>
            }
          </select>
          <small>Ya da aşağıya kendi yolunu yaz.</small>
        </label>
        <label class="f">Yol<input [(ngModel)]="d.route" placeholder="/market" /></label>
        <label class="f">Geçerlilik (gün)<input type="number" min="0" max="365" [(ngModel)]="d.expiresDays" /><small>0 = süresiz.</small></label>
      </div>
      <div class="row" style="margin-top: 14px">
        <button class="primary" [disabled]="busy() || !d.title['tr']" (click)="send()">{{ d.audience === 'all' ? 'Herkese gönder' : 'Gönder' }}</button>
        <span class="note">"Herkes" seçilirse şu an kayıtlı oyuncular görür; sonradan kayıt olanlar görmez.</span>
      </div>
    </div>

    <h2>Gönderilenler</h2>
    <div class="table-wrap">
      <table>
        <tr><th>Tarih</th><th>Kime</th><th>Başlık</th><th>Bağlantı</th><th class="num">Okuyan</th><th>Son gün</th><th></th></tr>
        @for (n of list()?.items ?? []; track n.id) {
          <tr>
            <td class="muted" style="white-space: nowrap">{{ dt(n.createdAt) }}</td>
            <td>{{ n.to ?? 'Herkes' }}</td>
            <td>{{ n.title['tr'] }}</td>
            <td class="muted">{{ n.route ?? '—' }}</td>
            <td class="num">{{ n.read }}</td>
            <td class="muted">{{ n.expiresAt ? dt(n.expiresAt) : 'süresiz' }}</td>
            <td><button class="small danger" (click)="remove(n)">Sil</button></td>
          </tr>
        } @empty {
          <tr><td colspan="7" class="muted">Henüz bildirim gönderilmedi.</td></tr>
        }
      </table>
    </div>
    @if ((list()?.pages ?? 1) > 1) {
      <div class="pager">
        <button [disabled]="page() <= 1" (click)="load(page() - 1)">‹ Önceki</button>
        <span>{{ page() }} / {{ list()?.pages }}</span>
        <button [disabled]="page() >= (list()?.pages ?? 1)" (click)="load(page() + 1)">Sonraki ›</button>
      </div>
    }
  `,
})
export class AdminNotificationsComponent implements OnInit {
  private api = inject(AdminApi);
  d = empty();
  readonly routes = ROUTES;
  readonly list = signal<NotifPage | null>(null);
  readonly page = signal(1);
  readonly busy = signal(false);
  readonly dt = dateTime;

  ngOnInit(): void {
    void this.load(1);
  }

  async load(page: number): Promise<void> {
    this.page.set(page);
    const r = await this.api.run(this.api.get<NotifPage>('notifications', { page }));
    if (r) this.list.set(r);
  }

  async send(): Promise<void> {
    if (this.d.audience === 'all' && !confirm('Bu bildirim şu an kayıtlı TÜM oyunculara gidecek. Gönderilsin mi?')) return;
    this.busy.set(true);
    const r = await this.api.run(this.api.post<{ sent: number }>('notifications', this.d));
    this.busy.set(false);
    if (r) {
      this.api.notify(`Gönderildi: ${r.sent} oyuncu.`);
      this.d = empty();
      void this.load(1);
    }
  }

  async remove(n: NotifRow): Promise<void> {
    if (!confirm(`"${n.title['tr']}" silinsin mi? Oyuncuların zil listesinden kalkar.`)) return;
    if (await this.api.run(this.api.delete(`notifications/${n.id}`), 'Bildirim silindi.')) void this.load(this.page());
  }
}

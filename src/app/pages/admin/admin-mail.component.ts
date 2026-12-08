import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi, AdminItem, LocalText, dateTime } from './admin-api.service';
import { AdminHelpComponent } from './admin-help.component';
import { LocalTextComponent } from './local-text.component';

interface MailRow {
  id: number;
  to: string | null;
  title: LocalText;
  coins: number;
  gems: number;
  energy: number;
  itemId: string | null;
  sentBy: string | null;
  createdAt: string;
  expiresAt: string | null;
  read: number;
  claimed: number;
}
interface MailPage {
  total: number;
  pages: number;
  mail: MailRow[];
}

const empty = () => ({
  audience: 'all' as 'all' | 'users',
  usernames: '',
  title: {} as LocalText,
  body: {} as LocalText,
  coins: 0,
  gems: 0,
  energy: 0,
  itemId: '',
  expiresDays: 14,
});

/** Mail & gifts: a message (with an optional gift) to every player or to chosen players. */
@Component({
  selector: 'app-admin-mail',
  standalone: true,
  imports: [FormsModule, LocalTextComponent, AdminHelpComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Duyurular & Hediye</h1>
    <p class="lead">Oyuncuların Duyurular kutusuna mesaj gönder; istersen altın, elmas, enerji ya da bir eşya ekle. "Tüm oyuncular" seçilirse şu an kayıtlı herkes alır (sonradan kayıt olanlar görmez).</p>
    <app-admin-help page="mail" />

    <div class="card">
      <h2 style="margin-top: 0">Yeni mesaj</h2>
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
        <div class="f wide"><span class="note">Mesaj</span><app-local-text [(value)]="d.body" [multiline]="true" /></div>
        <label class="f">Altın<input type="number" min="0" max="100000" [(ngModel)]="d.coins" /></label>
        <label class="f">Elmas<input type="number" min="0" max="10000" [(ngModel)]="d.gems" /></label>
        <label class="f">Enerji<input type="number" min="0" max="50" [(ngModel)]="d.energy" /><small>Enerji tavanını aşmaz.</small></label>
        <label class="f">Eşya (isteğe bağlı)
          <select [(ngModel)]="d.itemId">
            <option value="">— yok —</option>
            @for (i of items(); track i.id) {
              <option [value]="i.id">{{ i.name }} · {{ i.type }}</option>
            }
          </select>
        </label>
        <label class="f">Geçerlilik (gün)<input type="number" min="0" max="365" [(ngModel)]="d.expiresDays" /><small>0 = süresiz. Süre dolunca mesaj ve hediye kaybolur.</small></label>
      </div>
      <div class="row" style="margin-top: 14px">
        <button class="primary" [disabled]="busy() || !d.title['tr']" (click)="send()">{{ d.audience === 'all' ? 'Herkese gönder' : 'Gönder' }}</button>
        <span class="note">Gönderilen mesaj geri alınabilir (aşağıdan "Sil"), ama alınmış hediyeler oyuncuda kalır.</span>
      </div>
    </div>

    <h2>Gönderilenler</h2>
    <div class="table-wrap">
      <table>
        <tr><th>Tarih</th><th>Kime</th><th>Başlık</th><th>Hediye</th><th class="num">Okuyan</th><th class="num">Alan</th><th>Son gün</th><th></th></tr>
        @for (m of list()?.mail ?? []; track m.id) {
          <tr>
            <td class="muted" style="white-space: nowrap">{{ dt(m.createdAt) }}</td>
            <td>{{ m.to ?? 'Herkes' }}</td>
            <td>{{ m.title['tr'] }}</td>
            <td>{{ gift(m) }}</td>
            <td class="num">{{ m.read }}</td>
            <td class="num">{{ m.claimed }}</td>
            <td class="muted">{{ m.expiresAt ? dt(m.expiresAt) : 'süresiz' }}</td>
            <td><button class="small danger" (click)="remove(m)">Sil</button></td>
          </tr>
        } @empty {
          <tr><td colspan="8" class="muted">Henüz mesaj gönderilmedi.</td></tr>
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
export class AdminMailComponent implements OnInit {
  private api = inject(AdminApi);
  d = empty();
  readonly items = signal<AdminItem[]>([]);
  readonly list = signal<MailPage | null>(null);
  readonly page = signal(1);
  readonly busy = signal(false);
  readonly dt = dateTime;

  ngOnInit(): void {
    void this.load(1);
    void this.api.run(this.api.get<AdminItem[]>('items')).then((r) => r && this.items.set(r));
  }

  async load(page: number): Promise<void> {
    this.page.set(page);
    const r = await this.api.run(this.api.get<MailPage>('mail', { page }));
    if (r) this.list.set(r);
  }

  gift(m: MailRow): string {
    const parts = [m.coins && `${m.coins} altın`, m.gems && `${m.gems} elmas`, m.energy && `${m.energy} enerji`, m.itemId && `eşya: ${m.itemId}`].filter(Boolean);
    return parts.length ? parts.join(' · ') : '—';
  }

  async send(): Promise<void> {
    const d = this.d;
    if (d.audience === 'all' && !confirm(`Bu mesaj şu an kayıtlı TÜM oyunculara gidecek${d.coins || d.gems || d.energy || d.itemId ? ' (hediyeyle birlikte)' : ''}. Gönderilsin mi?`)) return;
    this.busy.set(true);
    const r = await this.api.run(
      this.api.post<{ sent: number }>('mail', { ...d, itemId: d.itemId || null }),
    );
    this.busy.set(false);
    if (r) {
      this.api.notify(`Gönderildi: ${r.sent} oyuncu.`);
      this.d = empty();
      void this.load(1);
    }
  }

  async remove(m: MailRow): Promise<void> {
    if (!confirm(`"${m.title['tr']}" silinsin mi? Oyuncuların posta kutusundan kalkar; alınmış hediyeler geri alınmaz.`)) return;
    if (await this.api.run(this.api.delete(`mail/${m.id}`), 'Mesaj silindi.')) void this.load(this.page());
  }
}

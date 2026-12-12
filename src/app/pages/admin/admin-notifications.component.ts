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
  dismissible: boolean;
}
interface NotifPage {
  total: number;
  pages: number;
  items: NotifRow[];
}

type Keep = 'days' | 'forever' | 'until' | 'off';
interface Rule {
  keep: Keep;
  days: number;
}

/** Kinds of bell notification, in the order the panel lists them, with the choices each allows. */
const KINDS: { id: string; label: string; hint: string; until: string; choices: Keep[]; del: string }[] = [
  { id: 'email', label: 'E-posta ekle / onayla hatırlatması', hint: 'Hesabında onaylı e-posta olmayan oyunculara listenin en üstünde gösterilir.', until: 'E-posta eklenip onaylanana kadar kalsın', choices: ['until', 'off'], del: '🔒 Hayır (zorunlu)' },
  { id: 'clan_unlock', label: 'Klanlar açıldı', hint: '5. seviyeye ulaşan, klanı olmayan oyuncuya bir kez gönderilir.', until: 'Oyuncu bir klana girene kadar kalsın', choices: ['until', 'days', 'forever', 'off'], del: '✓ Evet' },
  { id: 'gift', label: 'Arkadaştan hediye', hint: 'Bir arkadaş market ürünü hediye edince gelir.', until: '', choices: ['days', 'forever'], del: '✓ Evet' },
  { id: 'admin', label: 'Panelden gönderilen bildirim', hint: 'Bu sayfadan gönderdiklerin. Gönderirken seçtiğin "geçerlilik" ayrıca geçerlidir.', until: '', choices: ['days', 'forever'], del: 'Gönderirken seçilir' },
  { id: 'campaign', label: 'Kampanya', hint: 'Aktif kampanyalar zile kendiliğinden düşer.', until: 'Kampanya bitene kadar kalsın', choices: ['until', 'days'], del: '✓ Evet' },
];
const KEEP_LABEL: Record<Keep, string> = { days: 'Okunduktan … gün sonra silinsin', forever: 'Hiç silinmesin', until: '', off: 'Gösterilmesin' };

const empty = () => ({
  audience: 'all' as 'all' | 'users',
  usernames: '',
  title: {} as LocalText,
  body: {} as LocalText,
  route: '',
  expiresDays: 7,
  dismissible: true,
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
      <h2 style="margin-top: 0">Bildirimler ne zaman silinir?</h2>
      <p class="note" style="margin-top: 0">Oyuncular zildeki bildirimleri ✕ ile tek tek ya da "Tümünü sil" ile silebilir; yalnızca zorunlu olanlar (🔒) silinemez. Her bildirim türü için ayrı seç. Okunmamış bildirimler hiçbir zaman silinmez; "gün" sayısı oyuncunun zili açtığı andan itibaren sayılır.</p>
      @if (rules(); as r) {
        <table>
          @for (k of kinds; track k.id) {
            <tr>
              <td style="width: 40%"><b>{{ k.label }}</b><br /><small class="muted">{{ k.hint }}</small></td>
              <td>
                <select [ngModel]="r[k.id].keep" (ngModelChange)="setKeep(k.id, $event)">
                  @for (c of k.choices; track c) {
                    <option [value]="c">{{ c === 'until' ? k.until : keepLabel[c] }}</option>
                  }
                </select>
              </td>
              <td style="width: 150px">
                @if (r[k.id].keep === 'days') {
                  <input type="number" min="1" max="365" style="width: 80px" [ngModel]="r[k.id].days" (ngModelChange)="setDays(k.id, $event)" /> gün
                }
              </td>
              <td style="width: 150px"><small class="muted">Oyuncu silebilir:</small><br />{{ k.del }}</td>
            </tr>
          }
        </table>
        <div class="row" style="margin-top: 12px">
          <button class="primary" [disabled]="busy()" (click)="saveRules()">Kuralları kaydet</button>
          <span class="note">Değişiklik hemen geçerli olur; oyuncular zili bir sonraki açışında görür.</span>
        </div>
      }
    </div>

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
        <label class="f">Oyuncu silebilsin mi?
          <select [(ngModel)]="d.dismissible">
            <option [ngValue]="true">Evet, oyuncu silebilir</option>
            <option [ngValue]="false">Hayır, zorunlu (🔒)</option>
          </select>
          <small>Zorunlu bildirim, geçerlilik süresi dolana ya da sen buradan silene kadar oyuncunun zilinde kalır.</small>
        </label>
      </div>
      <div class="row" style="margin-top: 14px">
        <button class="primary" [disabled]="busy() || !d.title['tr']" (click)="send()">{{ d.audience === 'all' ? 'Herkese gönder' : 'Gönder' }}</button>
        <span class="note">"Herkes" seçilirse şu an kayıtlı oyuncular görür; sonradan kayıt olanlar görmez.</span>
      </div>
    </div>

    <h2>Gönderilenler</h2>
    <div class="table-wrap">
      <table>
        <tr><th>Tarih</th><th>Kime</th><th>Başlık</th><th>Bağlantı</th><th class="num">Okuyan</th><th>Son gün</th><th>Silinebilir</th><th></th></tr>
        @for (n of list()?.items ?? []; track n.id) {
          <tr>
            <td class="muted" style="white-space: nowrap">{{ dt(n.createdAt) }}</td>
            <td>{{ n.to ?? 'Herkes' }}</td>
            <td>{{ n.title['tr'] }}</td>
            <td class="muted">{{ n.route ?? '—' }}</td>
            <td class="num">{{ n.read }}</td>
            <td class="muted">{{ n.expiresAt ? dt(n.expiresAt) : 'süresiz' }}</td>
            <td>{{ n.dismissible ? '✓ Evet' : '🔒 Zorunlu' }}</td>
            <td><button class="small danger" (click)="remove(n)">Sil</button></td>
          </tr>
        } @empty {
          <tr><td colspan="8" class="muted">Henüz bildirim gönderilmedi.</td></tr>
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
  readonly kinds = KINDS;
  readonly keepLabel = KEEP_LABEL;
  readonly rules = signal<Record<string, Rule> | null>(null);

  ngOnInit(): void {
    void this.load(1);
    void this.loadRules();
  }

  async loadRules(): Promise<void> {
    const r = await this.api.run(this.api.get<{ values: { notifications: { rules: Record<string, Rule> } } }>('live'));
    if (r) this.rules.set({ ...r.values.notifications.rules });
  }

  setKeep(kind: string, keep: Keep): void {
    const r = this.rules();
    if (!r) return;
    this.rules.set({ ...r, [kind]: { ...r[kind], keep, days: keep === 'days' && !(r[kind].days >= 1) ? 7 : r[kind].days } });
  }

  setDays(kind: string, days: number): void {
    const r = this.rules();
    if (r) this.rules.set({ ...r, [kind]: { ...r[kind], days: Math.round(Number(days) || 0) } });
  }

  async saveRules(): Promise<void> {
    this.busy.set(true);
    const r = await this.api.run(this.api.put<{ rules: Record<string, Rule> }>('live/notifications', { value: { rules: this.rules() } }), 'Bildirim kuralları kaydedildi.');
    this.busy.set(false);
    if (r) this.rules.set({ ...r.rules });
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

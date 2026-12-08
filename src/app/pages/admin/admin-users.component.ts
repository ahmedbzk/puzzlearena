import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../../shared/avatar.component';
import { AdminApi, AdminItem, AdminUserRow, GAME_LABEL, KIND_LABEL, Paged, dateTime, money } from './admin-api.service';

const ONLINE_MS = 2 * 60_000;

interface UserExtras {
  email: string | null;
  emailVerified: boolean;
  google: boolean;
  facebook: boolean;
  inviteCode: string | null;
  invitedBy: string | null;
  invites: number;
  rewarded: number;
  reportsOpen: number;
  reportsTotal: number;
  blockedBy: number;
}

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule, AvatarComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Oyuncular</h1>
    <p class="lead">Oyuncu ara, bakiyesini düzelt, eşya ver, yasakla ya da yönetici yap. Her işlem İşlem Kaydı'na yazılır.</p>
    <app-admin-help page="users" />
    <div class="row" style="margin-bottom: 12px">
      <input [(ngModel)]="q" (keyup.enter)="search()" placeholder="Kullanıcı adı, e-posta veya #id" style="width: 280px" />
      <select [(ngModel)]="filter" (change)="search()">
        <option value="">Hepsi</option>
        <option value="online">Çevrimiçi</option>
        <option value="banned">Yasaklı</option>
        <option value="admin">Yönetici</option>
      </select>
      <button class="primary" (click)="search()">Ara</button>
      <span class="spacer"></span>
      <span class="muted">{{ data()?.total ?? 0 }} oyuncu</span>
    </div>
    <div class="table-wrap">
      <table>
        <tr><th></th><th>#</th><th>Kullanıcı</th><th>E-posta</th><th class="num">Seviye</th><th class="num">Altın</th><th class="num">Elmas</th><th>Durum</th><th>Kayıt</th><th>Son görülme</th></tr>
        @for (u of data()?.rows ?? []; track u.id) {
          <tr class="click" (click)="openUser(u.id)">
            <td><app-avatar [emoji]="u.avatar" [size]="30" /></td>
            <td class="muted">{{ u.id }}</td>
            <td><b>{{ u.username }}</b></td>
            <td class="muted">{{ u.email ?? '—' }}</td>
            <td class="num">{{ u.level }}</td>
            <td class="num">{{ u.coins }}</td>
            <td class="num">{{ u.gems }}</td>
            <td>
              @if (u.bannedAt) {<span class="pill bad">yasaklı</span>}
              @if (u.role === 'admin') {<span class="pill acc">yönetici</span>}
              @if (online(u)) {<span class="pill ok">çevrimiçi</span>}
            </td>
            <td class="muted">{{ dt(u.createdAt) }}</td>
            <td class="muted">{{ dt(u.lastSeenAt) }}</td>
          </tr>
        } @empty {
          <tr><td colspan="10" class="muted">Oyuncu bulunamadı.</td></tr>
        }
      </table>
    </div>
    @if ((data()?.pages ?? 1) > 1) {
      <div class="pager">
        <button class="small" [disabled]="page() <= 1" (click)="go(page() - 1)">‹ Önceki</button>
        <span>{{ page() }} / {{ data()?.pages }}</span>
        <button class="small" [disabled]="page() >= (data()?.pages ?? 1)" (click)="go(page() + 1)">Sonraki ›</button>
      </div>
    }

    @if (user(); as u) {
      <div class="drawer-bg" (click)="closeUser()">
        <div class="drawer" (click)="$event.stopPropagation()">
          <div class="row">
            <app-avatar [emoji]="u.avatar" [size]="54" />
            <div>
              <h1 style="margin: 0">{{ u.username }} <span class="muted" style="font-size: 14px">#{{ u.id }}</span></h1>
              <span class="muted">{{ u.email ?? 'e-posta yok' }} · Seviye {{ u.level }} · {{ u.xp }} XP · dil {{ u.settings?.language ?? 'tr' }}</span>
            </div>
            <span class="spacer"></span>
            <button (click)="closeUser()">Kapat</button>
          </div>
          <div class="row" style="margin-top: 10px">
            @if (u.bannedAt) {<span class="pill bad">Yasaklı: {{ u.banReason || 'sebep yok' }} ({{ dt(u.bannedAt) }})</span>}
            @if (u.owner) {<span class="pill acc">Ana yönetici</span>} @else if (u.role === 'admin') {<span class="pill acc">Yönetici</span>}
            @if (muted()) {<span class="pill warn">Sohbette susturuldu: {{ dt(u.chatMutedUntil) }}'e kadar</span>}
            @if (u.steamId) {<span class="pill">Steam bağlı</span>}
            <span class="pill">Kayıt {{ dt(u.createdAt) }}</span>
            <span class="pill">Son giriş {{ dt(u.lastLoginAt) }}</span>
          </div>
          @if (extras(); as x) {
            <div class="row" style="margin-top: 6px">
              <span class="pill" [class.warn]="!x.emailVerified">E-posta: {{ !x.email ? 'yok' : x.emailVerified ? 'onaylı' : 'onaysız' }}</span>
              @if (x.google) {<span class="pill">Google bağlı</span>}
              @if (x.facebook) {<span class="pill">Facebook bağlı</span>}
              @if (x.invitedBy) {<span class="pill">Davet eden: {{ x.invitedBy }}</span>}
              <span class="pill">Davet ettiği: {{ x.invites }} ({{ x.rewarded }} ödüllü)</span>
              @if (x.reportsOpen) {<a class="pill bad" routerLink="/admin/sikayetler">{{ x.reportsOpen }} açık şikâyet</a>}
              <span class="pill">Toplam şikâyet: {{ x.reportsTotal }}</span>
              @if (x.blockedBy) {<span class="pill">{{ x.blockedBy }} kişi engelledi</span>}
            </div>
          }

          <div class="kpis" style="margin-top: 14px">
            <div class="kpi"><small>Altın</small><b>{{ u.coins }}</b></div>
            <div class="kpi"><small>Elmas</small><b>{{ u.gems }}</b></div>
            <div class="kpi"><small>Enerji</small><b>{{ u.energyNow }}</b></div>
          </div>

          <h2>Bakiye düzelt</h2>
          <div class="row">
            <input class="num" type="number" [(ngModel)]="amount" placeholder="+100 / -50" />
            <input [(ngModel)]="note" placeholder="Açıklama (oyuncu destek talebi vb.)" style="flex: 1" />
          </div>
          <div class="row" style="margin-top: 8px">
            <button (click)="currency('coins')" [disabled]="!amount">Altın ekle/çıkar</button>
            <button (click)="currency('gems')" [disabled]="!amount">Elmas ekle/çıkar</button>
            <input class="num" type="number" [(ngModel)]="energy" min="0" />
            <button (click)="setEnergy()">Enerjiyi ayarla</button>
          </div>

          <h2>Hesap</h2>
          <div class="row">
            @if (u.bannedAt) {
              <button class="ok" (click)="unban()">Yasağı kaldır</button>
            } @else {
              <input [(ngModel)]="banReason" placeholder="Yasak sebebi" style="flex: 1" />
              <button class="danger" (click)="ban()">Yasakla</button>
            }
          </div>
          <div class="row" style="margin-top: 8px">
            <button (click)="resetPassword()" title="Şifresini unutan ve e-postası olmayan oyuncu için">Şifre sıfırla</button>
            @if (tempPassword(); as p) {
              <span class="pill acc" style="font-size: 14px">Geçici şifre: <b style="user-select: all">{{ p }}</b></span>
              <span class="muted">Sadece şimdi görünür; oyuncuya ilet.</span>
            }
          </div>
          <div class="row" style="margin-top: 8px">
            <span class="muted">Genel sohbet:</span>
            @if (muted()) {
              <button class="ok" (click)="mute(0)">Susturmayı kaldır</button>
            } @else {
              <button (click)="mute(60)">1 saat sustur</button>
              <button (click)="mute(1440)">1 gün sustur</button>
              <button (click)="mute(10080)">1 hafta sustur</button>
            }
          </div>
          @if (meOwner() && !u.owner) {
            <div class="row" style="margin-top: 8px">
              @if (u.role === 'admin') {
                <button class="danger" (click)="role('player')">Yöneticiliği kaldır</button>
              } @else {
                <button (click)="role('admin')">Yönetici yap</button>
              }
            </div>
          }

          <h2>Eşyalar ({{ u.items.length }})</h2>
          <div class="row">
            <select [(ngModel)]="grantId" style="flex: 1">
              <option value="">Eşya seç…</option>
              @for (i of items(); track i.id) {
                <option [value]="i.id">{{ i.name }} · {{ i.type }} · {{ i.id }}</option>
              }
            </select>
            <button (click)="grant()" [disabled]="!grantId">Hediye et</button>
          </div>
          <table style="margin-top: 8px">
            <tr><th>Eşya</th><th>Tür</th><th class="num">Ödenen</th><th>Tarih</th><th></th></tr>
            @for (it of u.items; track it.itemId) {
              <tr>
                <td>{{ it.item.name }} <span class="muted">· {{ it.itemId }}</span></td>
                <td>{{ it.item.type }}</td>
                <td class="num">{{ it.pricePaid }} {{ it.currency === 'gems' ? 'elmas' : 'altın' }}</td>
                <td class="muted">{{ dt(it.acquiredAt) }}</td>
                <td><button class="small danger" (click)="revoke(it.itemId)">Geri al</button></td>
              </tr>
            }
          </table>

          <div class="tabs" style="margin-top: 20px">
            @for (t of tabs; track t.id) {
              <button [class.on]="tab() === t.id" (click)="tab.set(t.id)">{{ t.label }}</button>
            }
          </div>
          @switch (tab()) {
            @case ('matches') {
              <table>
                <tr><th>Tarih</th><th>Oyun</th><th>Mod</th><th class="num">Sıra</th><th class="num">Altın</th><th class="num">XP</th><th class="num">Puan</th></tr>
                @for (m of u.matches; track m.match.id) {
                  <tr>
                    <td class="muted">{{ dt(m.match.createdAt) }}</td>
                    <td>{{ game[m.match.gameType] ?? m.match.gameType }}</td>
                    <td>{{ kind[m.match.kind] ?? m.match.kind }} · {{ m.match.pieceCount }}</td>
                    <td class="num">{{ m.placement }}/{{ m.match.playerCount }}</td>
                    <td class="num">{{ m.coinsGained }}</td>
                    <td class="num">{{ m.xpGained }}</td>
                    <td class="num">{{ m.ratingChange ?? '—' }}</td>
                  </tr>
                }
              </table>
            }
            @case ('purchases') {
              <table>
                <tr><th>Tarih</th><th>Paket</th><th class="num">Tutar</th><th>Sağlayıcı</th><th>Durum</th></tr>
                @for (p of u.purchases; track p.id) {
                  <tr><td class="muted">{{ dt(p.createdAt) }}</td><td>{{ p.packageId }}</td><td class="num">{{ money(p.priceCents) }}</td><td>{{ p.provider }}</td><td>{{ p.status }}</td></tr>
                } @empty {
                  <tr><td colspan="5" class="muted">Satın alma yok.</td></tr>
                }
              </table>
            }
            @case ('coins') {
              <table>
                <tr><th>Tarih</th><th>Sebep</th><th class="num">Miktar</th><th class="num">Bakiye</th><th>Not</th></tr>
                @for (t of u.coinTxns; track t.id) {
                  <tr><td class="muted">{{ dt(t.createdAt) }}</td><td>{{ t.reason }}</td><td class="num">{{ t.amount }}</td><td class="num">{{ t.balanceAfter }}</td><td class="muted">{{ t.note }}</td></tr>
                }
              </table>
            }
            @case ('gems') {
              <table>
                <tr><th>Tarih</th><th>Sebep</th><th class="num">Miktar</th><th class="num">Bakiye</th><th>Not</th></tr>
                @for (t of u.gemTxns; track t.id) {
                  <tr><td class="muted">{{ dt(t.createdAt) }}</td><td>{{ t.reason }}</td><td class="num">{{ t.amount }}</td><td class="num">{{ t.balanceAfter }}</td><td class="muted">{{ t.note }}</td></tr>
                } @empty {
                  <tr><td colspan="5" class="muted">Elmas hareketi yok.</td></tr>
                }
              </table>
            }
          }
        </div>
      </div>
    }
  `,
})
export class AdminUsersComponent implements OnInit {
  private api = inject(AdminApi);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  q = '';
  filter = '';
  readonly page = signal(1);
  readonly data = signal<Paged<AdminUserRow> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly user = signal<any | null>(null);
  readonly extras = signal<UserExtras | null>(null);
  readonly tempPassword = signal<string | null>(null);
  readonly items = signal<AdminItem[]>([]);
  readonly tab = signal<'matches' | 'purchases' | 'coins' | 'gems'>('matches');
  readonly tabs = [
    { id: 'matches' as const, label: 'Son maçlar' },
    { id: 'purchases' as const, label: 'Satın almalar' },
    { id: 'coins' as const, label: 'Altın hareketleri' },
    { id: 'gems' as const, label: 'Elmas hareketleri' },
  ];
  amount: number | null = null;
  note = '';
  energy = 5;
  banReason = '';
  grantId = '';
  readonly dt = dateTime;
  readonly money = money;
  readonly game: Record<string, string | undefined> = GAME_LABEL;
  readonly kind: Record<string, string | undefined> = KIND_LABEL;

  /** Only the main admin (ADMIN_USERNAMES) may hand out or take away admin rights. */
  readonly meOwner = signal(false);

  muted(): boolean {
    const until = this.user()?.chatMutedUntil;
    return !!until && new Date(until).getTime() > Date.now();
  }

  async mute(minutes: number): Promise<void> {
    const u = this.user();
    const r = await this.api.run(this.api.post<{ chatMutedUntil: string | null }>(`users/${u.id}/mute`, { minutes }), minutes ? 'Oyuncu genel sohbette susturuldu.' : 'Susturma kaldırıldı.');
    if (r) this.setUser({ ...u, chatMutedUntil: r.chatMutedUntil });
  }

  ngOnInit(): void {
    void this.api.run(this.api.get<{ owner: boolean }>('me')).then((m) => this.meOwner.set(!!m?.owner));
    void this.load();
    const id = Number(this.route.snapshot.queryParamMap.get('id'));
    if (id) void this.openUser(id);
  }

  online(u: AdminUserRow): boolean {
    return !!u.lastSeenAt && Date.now() - new Date(u.lastSeenAt).getTime() < ONLINE_MS;
  }

  search(): void {
    this.page.set(1);
    void this.load();
  }

  go(p: number): void {
    this.page.set(p);
    void this.load();
  }

  async load(): Promise<void> {
    const d = await this.api.run(this.api.get<Paged<AdminUserRow>>('users', { q: this.q, page: this.page(), filter: this.filter }));
    if (d) this.data.set(d);
  }

  async openUser(id: number): Promise<void> {
    const u = await this.api.run(this.api.get('users/' + id));
    if (!u) return;
    this.setUser(u);
    this.tempPassword.set(null);
    this.extras.set(null);
    void this.api.run(this.api.get<UserExtras>(`users/${id}/extras`)).then((x) => x && this.extras.set(x));
    void this.router.navigate([], { queryParams: { id }, replaceUrl: true });
    if (!this.items().length) {
      const items = await this.api.run(this.api.get<AdminItem[]>('items'));
      if (items) this.items.set(items.filter((i) => i.price > 0 || i.gemPrice !== null || i.id.includes('season')));
    }
  }

  async resetPassword(): Promise<void> {
    const u = this.user();
    if (!confirm(`${u.username} için yeni geçici şifre oluşturulsun mu? Eski şifresi çalışmaz olur. Hesabın gerçekten ona ait olduğundan emin ol.`)) return;
    const r = await this.api.run(this.api.post<{ password: string }>(`users/${u.id}/password`), 'Şifre sıfırlandı.');
    if (r) this.tempPassword.set(r.password);
  }

  closeUser(): void {
    this.tempPassword.set(null);
    this.user.set(null);
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    void this.load();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private setUser(u: any): void {
    this.user.set(u);
    this.energy = u.energyNow;
  }

  private async act(path: string, body: unknown, ok: string): Promise<void> {
    const u = await this.api.run(this.api.post(`users/${this.user().id}/${path}`, body), ok);
    if (u) this.setUser(u);
  }

  currency(kind: 'coins' | 'gems'): void {
    void this.act(kind, { amount: this.amount, note: this.note }, 'Bakiye güncellendi.').then(() => {
      this.amount = null;
      this.note = '';
    });
  }
  setEnergy(): void {
    void this.act('energy', { energy: this.energy }, 'Enerji ayarlandı.');
  }
  ban(): void {
    if (!confirm(`${this.user().username} yasaklansın mı? Oyuna giremez ve maç oynayamaz.`)) return;
    void this.act('ban', { reason: this.banReason }, 'Oyuncu yasaklandı.');
  }
  unban(): void {
    void this.act('unban', {}, 'Yasak kaldırıldı.');
  }
  role(role: string): void {
    if (role === 'admin' && !confirm(`${this.user().username} yönetici yapılsın mı? Bu paneldeki her şeyi değiştirebilir.`)) return;
    void this.act('role', { role }, 'Rol değişti.');
  }
  grant(): void {
    void this.act('items', { itemId: this.grantId }, 'Eşya hediye edildi.').then(() => (this.grantId = ''));
  }
  async revoke(itemId: string): Promise<void> {
    if (!confirm('Bu eşya oyuncudan geri alınsın mı?')) return;
    const u = await this.api.run(this.api.delete(`users/${this.user().id}/items/${itemId}`), 'Eşya geri alındı.');
    if (u) this.setUser(u);
  }
}

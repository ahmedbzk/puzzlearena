import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApi, AdminPurchase, Paged, dateTime, money } from './admin-api.service';

@Component({
  selector: 'app-admin-purchases',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Satın Almalar</h1>
    <p class="lead">Gerçek parayla yapılan bütün siparişler. İade, siparişi "refunded" yapar ve verilen altın/elmasın oyuncuda kalan kısmını geri alır. Mağaza (Google/Apple/Steam) iadeleri bağlanınca buraya kendiliğinden düşecek.</p>
    <app-admin-help page="purchases" />
    <div class="row" style="margin-bottom: 10px">
      <select [(ngModel)]="status" (change)="go(1)">
        <option value="">Hepsi</option>
        <option value="completed">Tamamlandı</option>
        <option value="pending">Bekliyor</option>
        <option value="failed">Başarısız</option>
        <option value="refunded">İade edildi</option>
      </select>
      <span class="muted">{{ data()?.total ?? 0 }} sipariş</span>
    </div>
    <div class="table-wrap">
      <table>
        <tr><th>Tarih</th><th>Oyuncu</th><th>Paket</th><th class="num">Altın</th><th class="num">Elmas</th><th class="num">Tutar</th><th>Sağlayıcı</th><th>Durum</th><th></th></tr>
        @for (p of data()?.rows ?? []; track p.id) {
          <tr>
            <td class="muted">{{ dt(p.createdAt) }}</td>
            <td><a [routerLink]="['/admin/oyuncular']" [queryParams]="{ id: p.userId }" style="color: #a5b4fc">{{ p.user.username }}</a></td>
            <td>{{ p.packageId }}</td>
            <td class="num">{{ p.coins }}</td>
            <td class="num">{{ p.gems }}</td>
            <td class="num">{{ money(p.priceCents) }}</td>
            <td>{{ p.provider }} @if (p.provider === 'dev') {<span class="pill warn">test</span>}</td>
            <td><span class="pill" [class.ok]="p.status === 'completed'" [class.bad]="p.status === 'refunded' || p.status === 'failed'">{{ p.status }}</span></td>
            <td>@if (p.status === 'completed') {<button class="small danger" (click)="refund(p)">İade</button>}</td>
          </tr>
        } @empty {
          <tr><td colspan="9" class="muted">Sipariş yok.</td></tr>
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
})
export class AdminPurchasesComponent implements OnInit {
  private api = inject(AdminApi);
  status = '';
  readonly page = signal(1);
  readonly data = signal<Paged<AdminPurchase> | null>(null);
  readonly dt = dateTime;
  readonly money = money;

  ngOnInit(): void {
    void this.go(1);
  }

  async go(p: number): Promise<void> {
    this.page.set(p);
    const d = await this.api.run(this.api.get<Paged<AdminPurchase>>('purchases', { status: this.status, page: p }));
    if (d) this.data.set(d);
  }

  async refund(p: AdminPurchase): Promise<void> {
    if (!confirm(`${p.user.username} · ${p.packageId} (${money(p.priceCents)}) iade edilsin mi?`)) return;
    if (await this.api.run(this.api.post(`purchases/${p.id}/refund`), 'İade edildi.')) void this.go(this.page());
  }
}

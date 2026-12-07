import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AdminHelpComponent } from './admin-help.component';
import { FormsModule } from '@angular/forms';
import { AdminApi } from './admin-api.service';

interface Quest {
  id: string;
  title: string;
  icon: string;
  metric: string;
  target: number;
  coins: number;
  xp: number;
  online?: boolean;
}
type Pools = Record<'daily' | 'weekly' | 'monthly', Quest[]>;

@Component({
  selector: 'app-admin-quests',
  standalone: true,
  imports: [AdminHelpComponent, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Görevler</h1>
    <p class="lead">
      Her oyuncuya her dönem bu havuzlardan 3 görev seçilir. Hedef ve ödülleri değiştirebilir, yeni görev ekleyebilirsin.
      Görev başlığı Türkçe; diğer diller için Diller & Metinler'de "quest.&lt;kod&gt;.title" metnini yaz ({{ '{n}' }} = hedef sayısı).
      Değişiklik yeni dönemde (ya da oyuncu görev panelini açtığında) görünür; dönem içinde kodu değişen görevin ilerlemesi sıfırlanmaz ama alınmış ödül tekrar alınamaz.
    </p>
    <app-admin-help page="quests" />
    @if (pools(); as P) {
      <div class="tabs">
        @for (p of periods; track p.id) {
          <button [class.on]="period() === p.id" (click)="period.set(p.id)">{{ p.label }} ({{ P[p.id].length }})</button>
        }
      </div>
      <div class="table-wrap">
        <table>
          <tr><th>Kod</th><th>Başlık (TR)</th><th>Neyi sayar</th><th class="num">Hedef</th><th class="num">Altın</th><th class="num">XP</th><th>Online</th><th>İkon</th><th></th></tr>
          @for (q of P[period()]; let i = $index; track i) {
            <tr>
              <td><input [(ngModel)]="q.id" style="width: 130px" /></td>
              <td><input [(ngModel)]="q.title" style="width: 240px" /></td>
              <td>
                <select [(ngModel)]="q.metric">
                  @for (m of metrics; track m.id) {<option [value]="m.id">{{ m.label }}</option>}
                </select>
              </td>
              <td class="num"><input class="num" type="number" min="1" [(ngModel)]="q.target" /></td>
              <td class="num"><input class="num" type="number" min="0" [(ngModel)]="q.coins" /></td>
              <td class="num"><input class="num" type="number" min="0" [(ngModel)]="q.xp" /></td>
              <td><input type="checkbox" [(ngModel)]="q.online" title="Sadece online (dereceli) maçlarla yapılabilir" /></td>
              <td>
                <select [(ngModel)]="q.icon">
                  @for (ic of icons; track ic.id) {<option [value]="ic.id">{{ ic.label }}</option>}
                </select>
              </td>
              <td><button class="small danger" (click)="remove(P, i)">Sil</button></td>
            </tr>
          }
        </table>
      </div>
      <button class="small" style="margin-top: 8px" (click)="add(P)">+ Görev ekle</button>
      @if (P[period()].length < 3) {
        <p class="note" style="color: var(--a-warn)">Havuzda en az 3 görev olmalı; yoksa oyunculara 3'ten az görev düşer.</p>
      }
      <div class="sticky-bar">
        <button class="primary" (click)="save(P)">Görevleri kaydet</button>
        <button (click)="load()">Vazgeç</button>
        <span class="spacer"></span>
        <button class="danger" (click)="reset()">Varsayılan görevlere dön</button>
      </div>
    }
  `,
})
export class AdminQuestsComponent implements OnInit {
  private api = inject(AdminApi);
  readonly pools = signal<Pools | null>(null);
  readonly period = signal<'daily' | 'weekly' | 'monthly'>('daily');
  readonly periods = [
    { id: 'daily' as const, label: 'Günlük' },
    { id: 'weekly' as const, label: 'Haftalık' },
    { id: 'monthly' as const, label: 'Aylık' },
  ];
  readonly metrics = [
    { id: 'finished', label: 'Bitirilen maç' },
    { id: 'wins', label: 'Birincilik' },
    { id: 'podiums', label: 'İlk 3' },
    { id: 'ranked', label: 'Dereceli maç' },
    { id: 'rankedWins', label: 'Dereceli galibiyet' },
    { id: 'pieces', label: 'Parça / kart' },
    { id: 'noHelp', label: 'Yardımsız maç' },
    { id: 'games', label: 'Farklı oyun' },
  ];
  /** Emoji the client maps to drawn icons (quests modal). */
  readonly icons = [
    { id: '🏁', label: 'Enerji' },
    { id: '🥇', label: 'Kupa' },
    { id: '🏅', label: 'Kutlama' },
    { id: '🏆', label: 'Lig kalkanı' },
    { id: '👑', label: 'Taç' },
    { id: '🧩', label: 'Puzzle' },
    { id: '🧠', label: 'Ampul' },
    { id: '🎮', label: 'Sudoku' },
  ];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const r = await this.api.run(this.api.get<{ values: { quests: Pools } }>('live'));
    if (r) this.pools.set(structuredClone(r.values.quests));
  }

  add(P: Pools): void {
    P[this.period()].push({ id: `${this.period()[0]}_new_${Date.now() % 10000}`, title: 'Yeni görev', icon: '🏁', metric: 'finished', target: 5, coins: 50, xp: 40 });
    this.pools.set({ ...P });
  }

  remove(P: Pools, i: number): void {
    P[this.period()].splice(i, 1);
    this.pools.set({ ...P });
  }

  async save(P: Pools): Promise<void> {
    for (const list of Object.values(P)) {
      const ids = list.map((q) => q.id);
      if (ids.some((id) => !/^[a-z0-9_]{2,32}$/.test(id))) return this.api.notify('Görev kodu küçük harf, rakam ve _ içerebilir.', true);
      if (new Set(ids).size !== ids.length) return this.api.notify('Aynı görev kodu iki kez var.', true);
    }
    const r = await this.api.run(this.api.put<Pools>('live/quests', { value: P }), 'Görevler kaydedildi.');
    if (r) this.pools.set(structuredClone(r));
  }

  async reset(): Promise<void> {
    if (!confirm('Görevler koddaki varsayılanlara dönsün mü?')) return;
    const r = await this.api.run(this.api.post<Pools>('live/quests/reset'), 'Varsayılan görevler geri geldi.');
    if (r) this.pools.set(structuredClone(r));
  }
}

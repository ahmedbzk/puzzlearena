import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApi, dateTime } from './admin-api.service';

interface ThreadMessage {
  id: number;
  sender: 'user' | 'team';
  author: string | null;
  text: string;
  createdAt: string;
}
interface TicketRow {
  id: number;
  category: string;
  message: string;
  device: string | null;
  status: 'open' | 'answered' | 'closed';
  handledBy: string | null;
  handledAt: string | null;
  createdAt: string;
  updatedAt: string;
  messages: ThreadMessage[];
  user: { id: number; username: string; avatar: string; bannedAt: string | null };
}
interface TicketPage {
  total: number;
  open: number;
  answered: number;
  pages: number;
  tickets: TicketRow[];
}
type Tab = 'open' | 'answered' | 'done' | 'all';

const CATEGORY: Record<string, string> = { bug: 'Hata', account: 'Hesap', payment: 'Ödeme', suggestion: 'Öneri', other: 'Diğer' };
const STATUS: Record<string, string> = { open: 'Yanıt bekliyor', answered: 'Oyuncu bekleniyor', closed: 'Çözüldü' };

/**
 * "Destek" conversations sent from the game. Answering keeps the conversation open (the player
 * can write back in the same thread) until it is marked solved, here or by the player.
 */
@Component({
  selector: 'app-admin-support',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .thread { display: grid; gap: 8px; margin: 10px 0; }
      .msg { max-width: 80%; padding: 8px 12px; border-radius: 12px; background: rgba(255, 255, 255, 0.06); }
      .msg.team { justify-self: end; background: rgba(34, 197, 94, 0.14); border: 1px solid rgba(34, 197, 94, 0.35); }
      .msg p { white-space: pre-wrap; word-break: break-word; margin: 4px 0 0; }
      .msg .who { font-size: 12px; }
    `,
  ],
  template: `
    <h1>Destek</h1>
    <p class="lead">
      Oyuncuların Ayarlar → Destek veya lobideki Destek düğmesinden açtığı konuşmalar. Yanıt yazınca oyuncuya bildirim gider;
      konuşma kapanmaz, oyuncu aynı konuşmadan yazmaya devam edebilir. Sorun çözülünce "Çözüldü olarak kapat".
    </p>

    <div class="row" style="margin-bottom: 12px">
      <div class="tabs" style="margin: 0">
        <button [class.on]="tab() === 'open'" (click)="go('open', 1)">Yanıt bekleyen ({{ data()?.open ?? 0 }})</button>
        <button [class.on]="tab() === 'answered'" (click)="go('answered', 1)">Oyuncu bekleniyor ({{ data()?.answered ?? 0 }})</button>
        <button [class.on]="tab() === 'done'" (click)="go('done', 1)">Çözülen</button>
        <button [class.on]="tab() === 'all'" (click)="go('all', 1)">Hepsi</button>
      </div>
      <span class="spacer"></span>
      <span class="muted">{{ data()?.total ?? 0 }} konuşma</span>
    </div>

    @for (t of data()?.tickets ?? []; track t.id) {
      <div class="card" style="margin-bottom: 12px">
        <div class="row">
          <b>#{{ t.id }}</b>
          <a [routerLink]="['/admin/oyuncular']" [queryParams]="{ id: t.user.id }"><b>{{ t.user.avatar }} {{ t.user.username }}</b></a>
          @if (t.user.bannedAt) {<span class="pill">yasaklı</span>}
          <span class="pill" [class.bad]="t.category === 'bug' || t.category === 'payment'">{{ cat(t.category) }}</span>
          <span class="muted">{{ dt(t.createdAt) }}</span>
          <span class="spacer"></span>
          <span class="pill" [class.warn]="t.status === 'open'">{{ status(t.status) }}</span>
        </div>
        @if (t.device) {<p class="muted" style="font-size: 11px; word-break: break-all; margin: 6px 0 0">📱 {{ t.device }}</p>}

        <div class="thread">
          <div class="msg">
            <span class="who"><b>{{ t.user.username }}</b> <span class="muted">· {{ dt(t.createdAt) }}</span></span>
            <p>{{ t.message }}</p>
          </div>
          @for (m of t.messages; track m.id) {
            <div class="msg" [class.team]="m.sender === 'team'">
              <span class="who">
                <b>{{ m.sender === 'team' ? 'Ekip' + (m.author ? ' · ' + m.author : '') : t.user.username }}</b>
                <span class="muted">· {{ dt(m.createdAt) }}</span>
              </span>
              <p>{{ m.text }}</p>
            </div>
          }
        </div>

        @if (t.status !== 'closed') {
          <textarea rows="3" maxlength="1000" placeholder="Oyuncuya yanıtın…" [value]="drafts()[t.id] ?? ''" (input)="draft(t.id, $any($event.target).value)" style="width: 100%"></textarea>
          <div class="row" style="margin-top: 6px">
            <button class="primary small" [disabled]="!(drafts()[t.id] ?? '').trim()" (click)="reply(t, false)">Yanıtla</button>
            <button class="small" [disabled]="!(drafts()[t.id] ?? '').trim()" (click)="reply(t, true)">Yanıtla ve çözüldü olarak kapat</button>
            <span class="spacer"></span>
            <button class="small" (click)="close(t)">Çözüldü olarak kapat</button>
          </div>
        } @else {
          <div class="row">
            <span class="muted">Çözüldü{{ t.handledBy ? ' · ' + t.handledBy : '' }}</span>
            <span class="spacer"></span>
            <button class="small" (click)="reopen(t)">Yeniden aç</button>
          </div>
        }
      </div>
    } @empty {
      <p class="muted">{{ tab() === 'open' ? 'Yanıt bekleyen konuşma yok. 🎉' : 'Kayıt yok.' }}</p>
    }

    @if ((data()?.pages ?? 1) > 1) {
      <div class="pager">
        <button [disabled]="page() <= 1" (click)="go(tab(), page() - 1)">‹ Önceki</button>
        <span>{{ page() }} / {{ data()?.pages }}</span>
        <button [disabled]="page() >= (data()?.pages ?? 1)" (click)="go(tab(), page() + 1)">Sonraki ›</button>
      </div>
    }
  `,
})
export class AdminSupportComponent implements OnInit {
  private api = inject(AdminApi);
  readonly tab = signal<Tab>('open');
  readonly page = signal(1);
  readonly data = signal<TicketPage | null>(null);
  readonly drafts = signal<Partial<Record<number, string>>>({});
  readonly dt = dateTime;

  ngOnInit(): void {
    void this.go('open', 1);
  }

  async go(tab: Tab, page: number): Promise<void> {
    this.tab.set(tab);
    this.page.set(page);
    const r = await this.api.run(this.api.get<TicketPage>('support', { status: tab, page }));
    if (r) this.data.set(r);
  }

  cat(c: string): string {
    return CATEGORY[c] ?? c;
  }

  status(s: string): string {
    return STATUS[s] ?? s;
  }

  draft(id: number, text: string): void {
    this.drafts.update((d) => ({ ...d, [id]: text }));
  }

  async reply(t: TicketRow, close: boolean): Promise<void> {
    const text = (this.drafts()[t.id] ?? '').trim();
    if (!text) return;
    const res = await this.api.run(this.api.post(`support/${t.id}/reply`, { text, close }), close ? 'Yanıt gönderildi, konuşma kapatıldı.' : 'Yanıt gönderildi.');
    if (res) {
      this.draft(t.id, '');
      this.refresh();
    }
  }

  async close(t: TicketRow): Promise<void> {
    const res = await this.api.run(this.api.post(`support/${t.id}/close`), 'Konuşma çözüldü olarak kapatıldı.');
    if (res) this.refresh();
  }

  async reopen(t: TicketRow): Promise<void> {
    const res = await this.api.run(this.api.post(`support/${t.id}/reopen`), 'Konuşma yeniden açıldı.');
    if (res) this.refresh();
  }

  private refresh(): void {
    void this.go(this.tab(), this.page());
    this.api.refreshSupportCount();
  }
}

import { Component, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { ApiService, SupportCategory, SupportTicket, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TranslatePipe, currentLocale, translate } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from './modal.styles';

const MIN = 10;
const MAX = 1000;

/** "Destek": the player tells the team about a problem and sees the team's answers. */
@Component({
  selector: 'app-support-modal',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 580px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h2 class="title"><app-icon name="support" /> {{ 'support.title' | t }}</h2>
        <p class="subtitle">{{ 'support.lead' | t }}</p>

        @if (!auth.loggedIn()) {
          <p class="error">{{ 'support.guest' | t }}</p>
        } @else {
          <div class="tabs">
            <button type="button" [class.on]="view() === 'new'" (click)="showNew()">✏️ {{ 'support.tabNew' | t }}</button>
            <button type="button" [class.on]="view() !== 'new'" (click)="showList()">🎫 {{ 'support.history' | t }} <small>{{ tickets().length }}</small></button>
          </div>

          @if (view() === 'new') {
            <h3>{{ 'support.category' | t }}</h3>
            <div class="cats">
              @for (c of categories; track c) {
                <button type="button" [class.on]="category() === c" (click)="category.set(c)">{{ 'support.cat.' + c | t }}</button>
              }
            </div>
            <h3>{{ 'support.message' | t }}</h3>
            <textarea rows="6" [maxLength]="max" [placeholder]="'support.placeholder' | t" [value]="message()" (input)="message.set($any($event.target).value)"></textarea>
            @if (error()) {
              <p class="error">{{ error() }}</p>
            }
            <div class="send-row">
              <span class="count" [class.low]="tooShort()">{{ length() }}/{{ max }}</span>
              <button class="candy green send" [disabled]="busy() || !category() || tooShort()" (click)="send()">{{ 'support.create' | t }}</button>
            </div>
            <p class="eta">⏱ {{ 'support.replyTime' | t }}</p>
          } @else if (view() === 'list') {
            @if (sent()) {
              <p class="ok">✓ {{ 'support.sent' | t }}</p>
            }
            <ul class="list">
              @for (t of tickets(); track t.id) {
                <li>
                  <button type="button" class="row" [class.closed]="t.status === 'closed'" (click)="open(t.id)">
                    <span class="no">#{{ t.id }}</span>
                    <span class="info">
                      <b>{{ 'support.cat.' + t.category | t }}</b>
                      <small>{{ t.message }}</small>
                    </span>
                    <span class="side">
                      <span class="status" [class]="t.status">{{ 'support.status.' + t.status | t }}</span>
                      <small>{{ when(t.updatedAt) }}</small>
                    </span>
                  </button>
                </li>
              } @empty {
                <li class="empty">{{ 'support.empty' | t }}</li>
              }
            </ul>
          } @else {
            @if (current(); as t) {
            <button type="button" class="back" (click)="showList()">‹ {{ 'support.back' | t }}</button>
            <div class="ticket-head">
              <div>
                <b>{{ 'support.ticketNo' | t: { n: t.id } }} · {{ 'support.cat.' + t.category | t }}</b>
                <small>{{ when(t.createdAt) }}</small>
              </div>
              <span class="status" [class]="t.status">{{ 'support.status.' + t.status | t }}</span>
            </div>
            <div class="letters">
              <article class="letter me">
                <header><b>{{ 'support.you' | t }}</b><small>{{ when(t.createdAt) }}</small></header>
                <p>{{ t.message }}</p>
              </article>
              @for (m of t.messages; track m.id) {
                <article class="letter" [class.team]="m.from === 'team'" [class.me]="m.from === 'user'">
                  <header><b>{{ (m.from === 'team' ? 'support.team' : 'support.you') | t }}</b><small>{{ when(m.createdAt) }}</small></header>
                  <p>{{ m.text }}</p>
                </article>
              }
            </div>
            @if (error()) {
              <p class="error">{{ error() }}</p>
            }
            @if (t.status === 'closed') {
              <p class="closed-note">{{ 'support.closedNote' | t }}</p>
            } @else {
              @if (t.status === 'open') {
                <p class="eta">⏱ {{ 'support.waiting' | t }}</p>
              }
              @if (adding()) {
                <textarea class="add-box" rows="3" [maxLength]="max" [placeholder]="'support.addInfoPh' | t" [value]="replyText()" (input)="replyText.set($any($event.target).value)"></textarea>
                <div class="send-row">
                  <button class="link muted" (click)="adding.set(false); replyText.set('')">{{ 'market.cancel' | t }}</button>
                  <button class="candy blue send" [disabled]="busy() || !replyText().trim()" (click)="reply(t)">{{ 'support.sendInfo' | t }}</button>
                </div>
              } @else {
                <div class="send-row">
                  <button class="candy ghost-btn" (click)="adding.set(true)">➕ {{ 'support.addInfo' | t }}</button>
                  <button class="candy green send" [disabled]="busy()" (click)="solve(t)">✓ {{ 'support.solved' | t }}</button>
                </div>
              }
            }
            }
          }
        }
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      h3 { margin: 16px 0 8px; font-size: 15px; letter-spacing: 0.5px; }
      .tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 5px; margin-top: 4px; border-radius: 16px; background: rgba(0, 0, 0, 0.25); }
      .tabs button { padding: 10px; border: none; border-radius: 12px; background: none; color: var(--text-dim); font-weight: 900; font-size: 14px; cursor: pointer;
        small { margin-left: 4px; padding: 1px 7px; border-radius: 99px; background: rgba(255, 255, 255, 0.12); font-size: 11px; }
        &.on { color: #fff; background: linear-gradient(180deg, #4f46e5, #3730a3); box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.25); } }
      .cats { display: flex; flex-wrap: wrap; gap: 8px; }
      .cats button { padding: 8px 14px; border-radius: 99px; border: 2px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.06); font-weight: 800; font-size: 13px;
        &.on { border-color: #fbbf24; background: rgba(251, 191, 36, 0.18); color: #fde68a; } }
      textarea { width: 100%; box-sizing: border-box; padding: 12px 14px; border-radius: 14px; border: 2px solid rgba(255, 255, 255, 0.12); background: rgba(0, 0, 0, 0.25);
        color: inherit; font: inherit; font-size: 14px; resize: vertical; min-height: 120px; &:focus { outline: none; border-color: #fbbf24; } }
      .add-box { margin-top: 12px; min-height: 80px; }
      .count { font-size: 12px; color: var(--text-dim); &.low { color: #fda4af; } }
      .send-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; }
      .send { min-width: 120px; padding: 9px 20px; font-size: 15px; text-shadow: 0 1px 0 rgba(0, 0, 0, 0.35); }
      .ghost-btn { padding: 9px 16px; font-size: 14px; background: rgba(255, 255, 255, 0.1); color: #fff; }
      .link { border: none; background: none; padding: 4px 0; font-size: 13px; font-weight: 800; cursor: pointer; color: var(--text-dim); &:hover { text-decoration: underline; } }
      .eta { margin: 12px 0 0; font-size: 12px; color: var(--text-dim); text-align: center; }
      .ok { margin: 12px 0 0; padding: 10px; border-radius: 12px; text-align: center; color: #86efac; font-size: 13px; font-weight: 700; background: rgba(34, 197, 94, 0.12); }
      .list { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 8px; }
      .row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border: none; border-radius: 14px; background: rgba(255, 255, 255, 0.06);
        color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background 0.15s;
        &:hover { background: rgba(255, 255, 255, 0.11); } &.closed { opacity: 0.65; } }
      .no { flex: none; font-weight: 900; font-size: 13px; color: #a5b4fc; }
      .info { flex: 1; min-width: 0; display: grid; gap: 2px;
        b { font-size: 13px; } small { font-size: 12px; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
      .side { flex: none; display: grid; justify-items: end; gap: 4px; small { font-size: 11px; color: var(--text-dim); } }
      .status { padding: 2px 9px; border-radius: 99px; font-size: 11px; font-weight: 800; background: rgba(255, 255, 255, 0.1);
        &.open { color: #fde68a; } &.answered { color: #86efac; background: rgba(34, 197, 94, 0.15); } &.closed { color: var(--text-dim); } }
      .back { margin-top: 12px; padding: 0; border: none; background: none; color: #a5b4fc; font-weight: 800; font-size: 13px; cursor: pointer; }
      .ticket-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; padding-bottom: 10px; border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        div { display: grid; gap: 2px; } b { font-size: 15px; } small { font-size: 11px; color: var(--text-dim); } }
      .letters { display: grid; gap: 10px; margin-top: 12px; max-height: 320px; overflow-y: auto; }
      .letter { padding: 10px 14px; border-radius: 12px; background: rgba(255, 255, 255, 0.05); border-left: 4px solid rgba(165, 180, 252, 0.6);
        header { display: flex; justify-content: space-between; gap: 8px; b { font-size: 12px; } small { font-size: 11px; color: var(--text-dim); } }
        p { margin: 6px 0 0; font-size: 13px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
        &.team { background: rgba(34, 197, 94, 0.08); border-left-color: #22c55e; header b { color: #86efac; } } }
      .closed-note { margin: 12px 0 0; font-size: 12px; color: var(--text-dim); text-align: center; }
      .empty { padding: 18px; color: var(--text-dim); font-size: 13px; text-align: center; }
    `,
  ],
})
export class SupportModalComponent implements OnInit {
  @Output() closed = new EventEmitter<void>();

  readonly auth = inject(AuthService);
  private api = inject(ApiService);
  readonly categories: SupportCategory[] = ['bug', 'account', 'payment', 'suggestion', 'other'];
  readonly max = MAX;
  readonly category = signal<SupportCategory | null>(null);
  readonly message = signal('');
  readonly length = computed(() => this.message().trim().length);
  readonly tooShort = computed(() => this.length() < MIN);
  readonly tickets = signal<SupportTicket[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly sent = signal(false);
  /** new = the form; list = my tickets; ticket = one ticket open. */
  readonly view = signal<'new' | 'list' | 'ticket'>('new');
  readonly openId = signal<number | null>(null);
  readonly current = computed(() => this.tickets().find((t) => t.id === this.openId()) ?? null);
  readonly replyText = signal('');
  /** The "add information" box is open. */
  readonly adding = signal(false);

  ngOnInit(): void {
    if (this.auth.loggedIn()) this.load();
  }

  private load(): void {
    this.api.supportTickets().subscribe({
      next: (r) => {
        this.tickets.set(r.tickets);
        // An answered ticket waiting for the player: open the list first.
        if (r.tickets.some((t) => t.status === 'answered')) this.view.set('list');
      },
      error: () => undefined,
    });
  }

  send(): void {
    const category = this.category();
    if (!category) return;
    if (this.tooShort()) {
      this.error.set(translate('support.tooShort', { n: MIN }));
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.sent.set(false);
    this.api.sendSupport({ category, message: this.message().trim(), device: deviceInfo() }).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.sent.set(true);
        this.message.set('');
        this.category.set(null);
        this.tickets.update((t) => [r.ticket, ...t]);
        this.view.set('list');
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  showNew(): void {
    this.view.set('new');
    this.error.set(null);
  }

  showList(): void {
    this.view.set('list');
    this.error.set(null);
    this.adding.set(false);
  }

  open(id: number): void {
    this.openId.set(id);
    this.view.set('ticket');
    this.sent.set(false);
    this.adding.set(false);
    this.replyText.set('');
  }

  reply(t: SupportTicket): void {
    const text = this.replyText().trim();
    if (!text) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.replySupport(t.id, text).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.replyText.set('');
        this.adding.set(false);
        this.replace(r.ticket);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  solve(t: SupportTicket): void {
    this.busy.set(true);
    this.api.closeSupport(t.id).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.replace(r.ticket);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  private replace(ticket: SupportTicket): void {
    this.tickets.update((list) => [ticket, ...list.filter((x) => x.id !== ticket.id)]);
  }

  when(iso: string): string {
    return new Date(iso).toLocaleString(currentLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
}

/** Browser, screen and page: helps the team reproduce the problem (no personal data). */
function deviceInfo(): string {
  const page = location.hash.replace(/^#/, '').split('?')[0] || '/';
  return `${navigator.userAgent} | ${screen.width}x${screen.height}@${devicePixelRatio} | ${innerWidth}x${innerHeight} | ${page}`.slice(0, 255);
}

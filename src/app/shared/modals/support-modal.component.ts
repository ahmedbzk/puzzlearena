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
      <div class="panel-box" style="--w: 560px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h2 class="title">💬 {{ 'support.title' | t }}</h2>
        <p class="subtitle">{{ 'support.lead' | t }}</p>

        @if (!auth.loggedIn()) {
          <p class="error">{{ 'support.guest' | t }}</p>
        } @else {
          <h3>{{ 'support.category' | t }}</h3>
          <div class="cats">
            @for (c of categories; track c) {
              <button type="button" [class.on]="category() === c" (click)="category.set(c)">{{ 'support.cat.' + c | t }}</button>
            }
          </div>

          <h3>{{ 'support.message' | t }}</h3>
          <textarea
            rows="5"
            [maxLength]="max"
            [placeholder]="'support.placeholder' | t"
            [value]="message()"
            (input)="message.set($any($event.target).value)"
          ></textarea>
          @if (error()) {
            <p class="error">{{ error() }}</p>
          }
          @if (sent()) {
            <p class="ok">✓ {{ 'support.sent' | t }}</p>
          }
          <div class="send-row">
            <span class="count" [class.low]="tooShort()">{{ length() }}/{{ max }}</span>
            <button class="candy green send" [disabled]="busy() || !category() || tooShort()" (click)="send()">{{ 'support.send' | t }}</button>
          </div>

          <h3>{{ 'support.history' | t }}</h3>
          @for (t of tickets(); track t.id) {
            <div class="ticket" [class.closed]="t.status === 'closed'">
              <button type="button" class="t-top" (click)="toggle(t.id)">
                <span class="cat">{{ 'support.cat.' + t.category | t }}</span>
                <span class="when">{{ when(t.updatedAt) }}</span>
                <span class="status" [class]="t.status">{{ 'support.status.' + t.status | t }}</span>
                <span class="chev">{{ openId() === t.id ? '▾' : '▸' }}</span>
              </button>
              @if (openId() === t.id) {
                <div class="thread">
                  <div class="bubble me">
                    <span class="who">{{ 'support.you' | t }} · {{ when(t.createdAt) }}</span>
                    <p>{{ t.message }}</p>
                  </div>
                  @for (m of t.messages; track m.id) {
                    <div class="bubble" [class.me]="m.from === 'user'" [class.team]="m.from === 'team'">
                      <span class="who">{{ (m.from === 'team' ? 'support.team' : 'support.you') | t }} · {{ when(m.createdAt) }}</span>
                      <p>{{ m.text }}</p>
                    </div>
                  }
                </div>
                @if (t.status !== 'closed') {
                  <textarea
                    class="reply-box"
                    rows="2"
                    [maxLength]="max"
                    [placeholder]="'support.replyPlaceholder' | t"
                    [value]="replyText()"
                    (input)="replyText.set($any($event.target).value)"
                  ></textarea>
                  <div class="send-row">
                    <button class="link" [disabled]="busy()" (click)="solve(t)">✓ {{ 'support.solved' | t }}</button>
                    <button class="candy blue send" [disabled]="busy() || !replyText().trim()" (click)="reply(t)">{{ 'support.send' | t }}</button>
                  </div>
                } @else {
                  <p class="closed-note">{{ 'support.closedNote' | t }}</p>
                }
              } @else {
                <p class="msg">{{ last(t) }}</p>
              }
            </div>
          } @empty {
            <p class="empty">{{ 'support.empty' | t }}</p>
          }
        }
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      h3 { margin: 16px 0 8px; font-size: 15px; letter-spacing: 0.5px; }
      .cats { display: flex; flex-wrap: wrap; gap: 8px; }
      .cats button {
        padding: 8px 14px;
        border-radius: 99px;
        border: 2px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.06);
        font-weight: 800;
        font-size: 13px;
        &.on { border-color: #fbbf24; background: rgba(251, 191, 36, 0.18); color: #fde68a; }
      }
      textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 12px 14px;
        border-radius: 14px;
        border: 2px solid rgba(255, 255, 255, 0.12);
        background: rgba(0, 0, 0, 0.25);
        color: inherit;
        font: inherit;
        font-size: 14px;
        resize: vertical;
        min-height: 110px;
        &:focus { outline: none; border-color: #fbbf24; }
      }
      .count { font-size: 12px; color: var(--text-dim); &.low { color: #fda4af; } }
      .send-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; }
      .send { min-width: 120px; padding: 9px 22px; font-size: 15px; letter-spacing: 0.3px; text-shadow: 0 1px 0 rgba(0, 0, 0, 0.35); }
      .link { border: none; background: none; padding: 4px 0; color: #86efac; font-size: 13px; font-weight: 800; cursor: pointer; &:hover { text-decoration: underline; } &:disabled { opacity: 0.5; } }
      .ok { margin: 10px 0 0; text-align: center; color: #86efac; font-size: 13px; font-weight: 700; }
      .ticket { padding: 10px 14px; margin-bottom: 8px; border-radius: 14px; background: rgba(255, 255, 255, 0.06); }
      .ticket.closed { opacity: 0.75; }
      .t-top { display: flex; align-items: center; gap: 8px; width: 100%; padding: 0; border: none; background: none; color: inherit; font: inherit; font-size: 12px; cursor: pointer; text-align: left; }
      .chev { color: var(--text-dim); }
      .thread { display: grid; gap: 8px; margin-top: 10px; max-height: 300px; overflow-y: auto; }
      .bubble { max-width: 85%; padding: 8px 12px; border-radius: 12px; font-size: 13px; background: rgba(255, 255, 255, 0.07);
        p { margin: 3px 0 0; white-space: pre-wrap; word-break: break-word; } }
      .bubble.me { justify-self: end; background: rgba(96, 165, 250, 0.16); border: 1px solid rgba(96, 165, 250, 0.3); }
      .bubble.team { justify-self: start; background: rgba(34, 197, 94, 0.14); border: 1px solid rgba(34, 197, 94, 0.35); }
      .who { font-size: 11px; font-weight: 800; color: var(--text-dim); }
      .reply-box { margin-top: 10px; min-height: 60px; }
      .closed-note { margin: 10px 0 0; font-size: 12px; color: var(--text-dim); text-align: center; }
      .cat { font-weight: 900; }
      .when { color: var(--text-dim); font-size: 11px; }
      .status { margin-left: auto; padding: 2px 8px; border-radius: 99px; font-weight: 800; background: rgba(255, 255, 255, 0.1);
        &.open { color: #fde68a; } &.answered { color: #86efac; background: rgba(34, 197, 94, 0.15); } &.closed { color: var(--text-dim); } }
      .msg { margin: 6px 0 0; font-size: 13px; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .empty { color: var(--text-dim); font-size: 13px; text-align: center; }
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
  /** The conversation shown open (the newest unsolved one by default). */
  readonly openId = signal<number | null>(null);
  readonly replyText = signal('');

  ngOnInit(): void {
    if (this.auth.loggedIn()) this.load();
  }

  private load(): void {
    this.api.supportTickets().subscribe({
      next: (r) => {
        this.tickets.set(r.tickets);
        this.openId.set(r.tickets.find((t) => t.status !== 'closed')?.id ?? null);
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
        this.openId.set(r.ticket.id);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  toggle(id: number): void {
    this.openId.set(this.openId() === id ? null : id);
    this.replyText.set('');
  }

  /** Last line of a closed-up conversation. */
  last(t: SupportTicket): string {
    return t.messages.length ? t.messages[t.messages.length - 1].text : t.message;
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

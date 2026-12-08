import { Component, effect, inject, signal, untracked } from '@angular/core';
import { CommunityService, LocalText, MailMessage } from '../../core/services/community.service';
import { AuthService } from '../../core/services/auth.service';
import { errorMessage } from '../../core/api/api.service';
import { I18nService, TranslateOrPipe, TranslatePipe, currentLocale } from '../../core/i18n/i18n.service';
import { pickText } from '../../core/live/live.service';
import { GameIconComponent } from '../game-icon.component';
import { FaceComponent } from '../faces/face.component';
import { MODAL_STYLES } from '../modals/modal.styles';

/** Posta kutusu: announcements and gifts from the team, invite rewards. */
@Component({
  selector: 'app-inbox-modal',
  standalone: true,
  imports: [TranslatePipe, TranslateOrPipe, GameIconComponent, FaceComponent],
  template: `
    @if (community.inboxOpen()) {
      <div class="backdrop" (click)="close()">
        <div class="panel-box" style="--w: 560px" (click)="$event.stopPropagation()">
          <button class="close" (click)="close()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
          <h2 class="title"><app-icon name="announce" /> {{ 'comm.mailTitle' | t }}</h2>
          <p class="subtitle">{{ 'comm.mailSubtitle' | t }}</p>

          @if (selected(); as m) {
            <button class="back" (click)="selected.set(null)">‹ {{ 'comm.mailBack' | t }}</button>
            <article class="letter">
              <h3>{{ text(m.title) }}</h3>
              <small>{{ when(m.createdAt) }}@if (m.expiresAt) { · {{ 'comm.mailExpires' | t: { date: when(m.expiresAt) } }} }</small>
              @if (text(m.body); as body) {
                <p>{{ body }}</p>
              }
              @if (m.hasGift) {
                <div class="gift" [class.taken]="m.claimed">
                  @if (m.coins) { <span><app-icon name="coin" /> {{ m.coins }}</span> }
                  @if (m.gems) { <span><app-icon name="gem" /> {{ m.gems }}</span> }
                  @if (m.energy) { <span><app-icon name="energy" /> {{ m.energy }}</span> }
                  @if (m.item; as it) { <span class="item"><app-face [value]="it.value" /> {{ ('item.' + it.id + '.name') | tOr: it.name }}</span> }
                </div>
                <button class="chunky gold take" [disabled]="m.claimed || busy()" (click)="claim(m)">
                  {{ (m.claimed ? 'comm.mailTaken' : 'comm.mailTake') | t }}
                </button>
              }
              @if (!m.hasGift || m.claimed) {
                <button class="del" (click)="remove(m)">{{ 'comm.mailDelete' | t }}</button>
              }
            </article>
          } @else {
            @if (messages().length) {
              <div class="bar">
                <span>{{ 'comm.mailCount' | t: { n: messages().length } }}</span>
                @if (community.mailUnread()) {
                  <button (click)="readAll()">{{ 'comm.mailReadAll' | t }}</button>
                }
              </div>
            }
            <ul class="list">
              @for (m of messages(); track m.id) {
                <li [class.unread]="!m.read" (click)="open(m)">
                  <span class="ico"><app-icon [name]="m.hasGift && !m.claimed ? 'gift' : 'announce'" /></span>
                  <span class="txt"><b>{{ text(m.title) }}</b><small>{{ when(m.createdAt) }}</small></span>
                  @if (m.hasGift && !m.claimed) {
                    <span class="pill">{{ 'comm.mailGift' | t }}</span>
                  } @else if (!m.read) {
                    <span class="new"></span>
                  }
                </li>
              } @empty {
                <li class="empty">{{ (loaded() ? 'comm.mailEmpty' : 'common.loading') | t }}</li>
              }
            </ul>
          }
          @if (error(); as e) {
            <p class="error">{{ e }}</p>
          }
        </div>
      </div>
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      .bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; color: var(--text-dim); font-size: 13px; }
      .bar button, .back, .del { border: none; background: none; color: #a5b4fc; font-weight: 800; cursor: pointer; font-size: 13px; padding: 4px 0; }
      .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; max-height: 420px; overflow-y: auto; }
      .list li { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: rgba(255, 255, 255, 0.05); cursor: pointer; transition: background 0.15s; }
      .list li:hover { background: rgba(255, 255, 255, 0.1); }
      .list li.unread { background: rgba(124, 92, 255, 0.18); }
      .list li.empty { justify-content: center; color: var(--text-dim); cursor: default; }
      .ico { font-size: 28px; line-height: 0; }
      .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; b { font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--text-dim); font-size: 12px; } }
      .pill { padding: 3px 9px; border-radius: 99px; font-size: 11px; font-weight: 900; color: #3b1d00; background: #fbbf24; }
      .new { width: 10px; height: 10px; border-radius: 50%; background: #a78bfa; box-shadow: 0 0 8px #a78bfa; }
      .letter { display: grid; gap: 8px; padding: 14px; border-radius: 16px; background: rgba(255, 255, 255, 0.05); }
      .letter h3 { margin: 0; font-size: 20px; }
      .letter small { color: var(--text-dim); font-size: 12px; }
      .letter p { margin: 4px 0; line-height: 1.55; white-space: pre-line; }
      .gift { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; padding: 12px; border-radius: 14px; background: rgba(251, 191, 36, 0.12); border: 2px dashed rgba(251, 191, 36, 0.5); }
      .gift.taken { opacity: 0.5; }
      .gift span { display: inline-flex; align-items: center; gap: 4px; font-size: 18px; font-weight: 900; app-icon { font-size: 24px; } }
      .gift .item app-face { width: 28px; height: 28px; }
      .take { height: 48px; font-size: 17px; cursor: pointer; }
      .del { justify-self: center; color: #fca5a5; }
    `,
  ],
})
export class InboxModalComponent {
  readonly community = inject(CommunityService);
  private auth = inject(AuthService);
  private i18n = inject(I18nService);

  readonly messages = signal<MailMessage[]>([]);
  readonly selected = signal<MailMessage | null>(null);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    effect(
      () => {
        const open = this.community.inboxOpen();
        untracked(() => {
          this.selected.set(null);
          this.error.set(null);
          if (open) this.load();
        });
      },
      { allowSignalWrites: true },
    );
  }

  private apply(r: { messages: MailMessage[]; unread: number }): void {
    this.messages.set(r.messages);
    this.community.mailUnread.set(r.unread);
    this.loaded.set(true);
    const sel = this.selected();
    if (sel) this.selected.set(r.messages.find((m) => m.id === sel.id) ?? null);
  }

  private load(): void {
    this.community.inbox().subscribe({ next: (r) => this.apply(r), error: (e) => this.error.set(errorMessage(e)) });
  }

  close(): void {
    this.community.inboxOpen.set(false);
  }

  text(t: LocalText): string {
    return pickText(t, this.i18n.lang()) ?? '';
  }

  when(ms: number): string {
    return new Date(ms).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  open(m: MailMessage): void {
    this.selected.set(m);
    if (!m.read) this.community.readMail(m.id).subscribe({ next: (r) => this.apply(r), error: () => undefined });
  }

  readAll(): void {
    this.community.readAllMail().subscribe({ next: (r) => this.apply(r), error: (e) => this.error.set(errorMessage(e)) });
  }

  claim(m: MailMessage): void {
    this.busy.set(true);
    this.error.set(null);
    this.community.claimMail(m.id).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.auth.setUser(r.user);
        this.apply(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  remove(m: MailMessage): void {
    this.community.deleteMail(m.id).subscribe({
      next: (r) => {
        this.selected.set(null);
        this.apply(r);
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }
}

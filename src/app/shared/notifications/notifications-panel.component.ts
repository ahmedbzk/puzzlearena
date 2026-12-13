import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AppNotification, NotificationsService } from '../../core/services/notifications.service';
import { AuthService } from '../../core/services/auth.service';
import { I18nService, TranslatePipe } from '../../core/i18n/i18n.service';
import { LocalText, pickText } from '../../core/live/live.service';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from '../modals/modal.styles';

/** Kind of notification → its picture. */
const KIND_ICON: Record<string, string> = { campaign: 'chest', admin: 'announce', system: 'bell', gift: 'gift', clan_unlock: 'clan', support: 'chat' };

/**
 * The bell's list: notifications from the team (to this player or everyone) and running
 * campaigns, newest first. An unconfirmed e-mail is reminded at the top.
 */
@Component({
  selector: 'app-notifications-panel',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  template: `
    @if (notif.open()) {
      <div class="backdrop" (click)="notif.close()">
        <div class="panel-box" style="--w: 520px" (click)="$event.stopPropagation()">
          <button class="close" (click)="notif.close()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
          <h2 class="title"><app-icon name="bell" /> {{ 'notif.title' | t }}</h2>
          @if (canClear()) {
            <div class="tools">
              <button class="clear" (click)="notif.dismissAll()">🗑 {{ 'notif.clearAll' | t }}</button>
            </div>
          }

          <ul class="list">
            @if (notif.emailReminder()) {
              <li class="item remind" [attr.title]="'notif.locked' | t" (click)="go('/profil', { sekme: 'hesap' })">
                <span class="ico"><app-icon name="account" /></span>
                <span class="txt">
                  <b>{{ (auth.user()?.email ? 'notif.emailTitle' : 'notif.addEmailTitle') | t }}</b>
                  <small>{{ 'notif.emailBody' | t }}</small>
                </span>
                <span class="go">{{ 'notif.toAccount' | t }} ›</span>
                <span class="lock">🔒</span>
              </li>
            }
            @for (n of notif.items(); track n.id) {
              <li class="item" [class.unread]="!n.read" [class.link]="!!n.route" (click)="openItem(n)">
                <span class="ico"><app-icon [name]="icon(n.kind)" /></span>
                <span class="txt">
                  <b>
                    @if (!n.read) {
                      <i class="new">{{ 'notif.new' | t }}</i>
                    }
                    @if (n.kind === 'campaign') {
                      <i class="tag">{{ 'notif.kind.campaign' | t }}</i>
                    }
                    {{ text(n.title) }}
                  </b>
                  @if (text(n.body); as body) {
                    <small class="body">{{ body }}</small>
                  }
                </span>
                @if (n.route) {
                  <span class="go">{{ 'notif.open' | t }} ›</span>
                }
                @if (n.dismissible) {
                  <button class="del" [attr.aria-label]="'notif.delete' | t" [attr.title]="'notif.delete' | t" (click)="$event.stopPropagation(); notif.dismiss(n.id)">✕</button>
                } @else {
                  <span class="lock" [attr.title]="'notif.locked' | t">🔒</span>
                }
              </li>
            } @empty {
              @if (!notif.emailReminder()) {
                <li class="empty">
                  <app-icon name="bell" [size]="64" />
                  <span>{{ 'notif.empty' | t }}</span>
                </li>
              }
            }
          </ul>
        </div>
      </div>
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      .list { list-style: none; margin: 10px 0 0; padding: 4px 2px 2px; display: grid; gap: 10px; max-height: min(calc(var(--vh) * 62), 560px); overflow-y: auto; }
      .item {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 16px;
        border: 2px solid rgba(255, 255, 255, 0.08);
        border-bottom-width: 4px;
        background: rgba(255, 255, 255, 0.05);
        animation: slide 0.35s cubic-bezier(0.2, 1.2, 0.4, 1) both;
      }
      .item.link, .item.remind { cursor: pointer; transition: transform 0.12s, background 0.15s; }
      .item.link:hover, .item.remind:hover { transform: translateY(-2px); background: rgba(255, 255, 255, 0.09); }
      .item.unread { border-color: rgba(251, 191, 36, 0.55); background: linear-gradient(90deg, rgba(251, 191, 36, 0.16), rgba(255, 255, 255, 0.05)); }
      .item.remind { border-color: rgba(96, 165, 250, 0.55); background: linear-gradient(90deg, rgba(96, 165, 250, 0.18), rgba(255, 255, 255, 0.05)); }
      .ico { flex-shrink: 0; font-size: 40px; line-height: 0; app-icon { vertical-align: 0; } }
      .txt { flex: 1; min-width: 0; display: grid; gap: 3px; }
      .txt b { font-size: 15px; font-weight: 900; color: #fff; line-height: 1.3; }
      .body { font-size: 13px; color: #cbd5e1; line-height: 1.45; white-space: pre-line; }
      .new, .tag {
        display: inline-block;
        margin-right: 6px;
        padding: 1px 8px;
        border-radius: 99px;
        font-style: normal;
        font-size: 10px;
        font-weight: 900;
        letter-spacing: 0.5px;
        text-transform: uppercase;
        vertical-align: 2px;
      }
      .new { color: #3b1d00; background: #fbbf24; }
      .tag { color: #fff; background: #db2777; }
      .go { flex-shrink: 0; font-size: 12px; font-weight: 900; color: #fde68a; white-space: nowrap; }
      .tools { display: flex; justify-content: flex-end; margin-top: 8px; }
      .clear {
        padding: 6px 12px;
        border-radius: 99px;
        border: 2px solid rgba(248, 113, 113, 0.45);
        background: rgba(248, 113, 113, 0.12);
        color: #fecaca;
        font-size: 12px;
        font-weight: 900;
        cursor: pointer;
        &:hover { background: rgba(248, 113, 113, 0.22); }
      }
      .del {
        flex-shrink: 0;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        border: 2px solid rgba(255, 255, 255, 0.14);
        background: rgba(0, 0, 0, 0.25);
        color: #cbd5e1;
        font-size: 13px;
        font-weight: 900;
        line-height: 1;
        cursor: pointer;
        transition: background 0.15s, color 0.15s;
        &:hover { background: rgba(248, 113, 113, 0.3); color: #fff; border-color: rgba(248, 113, 113, 0.6); }
      }
      .lock { flex-shrink: 0; font-size: 14px; opacity: 0.6; }
      .empty { display: grid; justify-items: center; gap: 10px; padding: 30px 0; color: var(--text-dim); font-weight: 700; app-icon { opacity: 0.6; } }
      @keyframes slide { from { opacity: 0; transform: translateY(10px); } }
    `,
  ],
})
export class NotificationsPanelComponent {
  readonly notif = inject(NotificationsService);
  readonly auth = inject(AuthService);
  private i18n = inject(I18nService);
  private router = inject(Router);

  canClear(): boolean {
    return this.notif.items().some((n) => n.dismissible);
  }

  icon(kind: string): string {
    return KIND_ICON[kind] ?? 'bell';
  }

  text(t: LocalText): string {
    return pickText(t, this.i18n.lang()) ?? '';
  }

  openItem(n: AppNotification): void {
    if (n.route) this.go(n.route);
  }

  go(path: string, query?: Record<string, string>): void {
    this.notif.close();
    if (query) void this.router.navigate([path], { queryParams: query });
    else void this.router.navigateByUrl(path);
  }
}

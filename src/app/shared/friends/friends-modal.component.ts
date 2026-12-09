import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ChatService } from '../../core/chat/chat.service';
import { CommunityService, Referral } from '../../core/services/community.service';
import { AuthService } from '../../core/services/auth.service';
import { errorMessage } from '../../core/api/api.service';
import { FriendsService } from '../../core/services/friends.service';
import { AvatarComponent } from '../avatar.component';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { MODAL_STYLES } from '../modals/modal.styles';
import { GameIconComponent } from '../game-icon.component';

/** Friends window: list (online first), requests, and adding by username. */
@Component({
  selector: 'app-friends-modal',
  standalone: true,
  imports: [GameIconComponent, AvatarComponent, TranslatePipe],
  template: `
    @if (fs.open()) {
      <div class="backdrop" (click)="fs.open.set(false)">
        <div class="panel-box" style="--w: 520px" (click)="$event.stopPropagation()">
          <button class="close" (click)="fs.open.set(false)" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
          <h2 class="title"><app-icon name="friends" /> {{ 'social.friends' | t }}</h2>
          <p class="subtitle">{{ 'social.subtitle' | t }}</p>

          <div class="tabs">
            <button [class.on]="tab() === 'list'" (click)="tab.set('list')">{{ 'social.friends' | t }} <small>{{ fs.list()?.friends?.length ?? 0 }}</small></button>
            <button [class.on]="tab() === 'requests'" (click)="tab.set('requests')">
              {{ 'social.tabRequests' | t }}
              @if (fs.incoming()) {
                <small class="hot">{{ fs.incoming() }}</small>
              }
            </button>
            <button [class.on]="tab() === 'add'" (click)="tab.set('add')">{{ 'social.tabAdd' | t }}</button>
            <button [class.on]="tab() === 'invite'" (click)="openInvite()"><app-icon name="invite" /> {{ 'comm.inviteTab' | t }}</button>
          </div>

          @switch (tab()) {
            @case ('list') {
              <ul class="people">
                @for (f of fs.list()?.friends ?? []; track f.id) {
                  <li>
                    <app-avatar class="tap" [emoji]="f.avatar" [frame]="f.frame" [size]="44" (click)="card(f.id)" />
                    <span class="who tap" (click)="card(f.id)">
                      <b>{{ f.username }}</b>
                      <small><i class="dot" [class.on]="f.online"></i>{{ f.online ? ('social.online' | t) : seen(f.lastSeenAt) }} · {{ 'nav.level' | t }} {{ f.level }}</small>
                    </span>
                    <button class="mini icon" (click)="message(f.id)" [title]="'chat.message' | t">💬</button>
                    <button class="mini icon" (click)="gift(f.id)" [title]="'gift.send' | t"><app-icon name="gift" /></button>
                    <button class="mini danger" (click)="fs.remove(f.requestId)" [title]="'social.removeFriend' | t">✕</button>
                  </li>
                } @empty {
                  <li class="empty">{{ 'social.noFriends' | t }} <a (click)="tab.set('add')">{{ 'social.addByName' | t }}</a></li>
                }
              </ul>
            }
            @case ('requests') {
              <h4>{{ 'social.incoming' | t }}</h4>
              <ul class="people">
                @for (f of fs.list()?.incoming ?? []; track f.requestId) {
                  <li>
                    <app-avatar class="tap" [emoji]="f.avatar" [frame]="f.frame" [size]="40" (click)="card(f.id)" />
                    <span class="who tap" (click)="card(f.id)"><b>{{ f.username }}</b><small>{{ 'nav.level' | t }} {{ f.level }}</small></span>
                    <button class="mini ok" (click)="fs.accept(f.requestId)">{{ 'social.accept' | t }}</button>
                    <button class="mini danger" (click)="fs.remove(f.requestId)">✕</button>
                  </li>
                } @empty {
                  <li class="empty">{{ 'social.noIncoming' | t }}</li>
                }
              </ul>
              <h4>{{ 'social.outgoing' | t }}</h4>
              <ul class="people">
                @for (f of fs.list()?.outgoing ?? []; track f.requestId) {
                  <li>
                    <app-avatar [emoji]="f.avatar" [frame]="f.frame" [size]="40" />
                    <span class="who"><b>{{ f.username }}</b><small>{{ 'social.awaiting' | t }}</small></span>
                    <button class="mini" (click)="fs.remove(f.requestId)">{{ 'social.cancelRequest' | t }}</button>
                  </li>
                } @empty {
                  <li class="empty">{{ 'social.noOutgoing' | t }}</li>
                }
              </ul>
            }
            @case ('add') {
              <form class="add" (submit)="$event.preventDefault(); add()">
                <input [value]="name()" (input)="name.set($any($event.target).value)" [placeholder]="'social.username' | t" maxlength="24" autocomplete="off" />
                <button class="chunky green" [disabled]="name().trim().length < 3 || fs.busy()">{{ 'social.sendRequest' | t }}</button>
              </form>
              <p class="hint">{{ 'social.addHint' | t }}</p>
            }
            @case ('invite') {
              @if (ref(); as r) {
                <div class="invite">
                  <p class="lead">{{ 'comm.inviteLead' | t: { level: r.level, coins: r.inviterCoins, gems: r.inviterGems, gift: r.inviteeCoins } }}</p>
                  <div class="link">
                    <input readonly [value]="link(r.code)" (focus)="$any($event.target).select()" />
                    <button class="chunky green" (click)="copy(r.code)"><app-icon name="copy" /> {{ (copied() ? 'comm.copied' : 'comm.copy') | t }}</button>
                  </div>
                  <small class="code">{{ 'comm.inviteCode' | t }} <b>{{ r.code }}</b> · {{ 'comm.inviteCount' | t: { n: r.rewarded, max: r.maxRewards } }}</small>
                </div>
                <ul class="people">
                  @for (i of r.invitees; track i.id) {
                    <li>
                      <app-avatar class="tap" [emoji]="i.avatar" [size]="40" (click)="card(i.id)" />
                      <span class="who tap" (click)="card(i.id)"><b>{{ i.username }}</b><small>{{ 'nav.level' | t }} {{ i.level }} / {{ r.level }}</small></span>
                      @if (i.rewarded) {
                        <span class="done">✓ {{ 'comm.inviteTaken' | t }}</span>
                      } @else if (i.ready) {
                        <button class="mini ok" [disabled]="fs.busy()" (click)="claimInvite(i.id)">{{ 'comm.inviteClaim' | t }}</button>
                      } @else if (i.blocked) {
                        <span class="wait">{{ (i.blocked === 'verify' ? 'comm.inviteNeedsVerify' : 'comm.inviteSameNetwork') | t }}</span>
                      } @else {
                        <span class="wait">{{ 'comm.inviteWait' | t: { level: r.level } }}</span>
                      }
                    </li>
                  } @empty {
                    <li class="empty">{{ 'comm.inviteNone' | t }}</li>
                  }
                </ul>
              } @else {
                <p class="hint">{{ 'common.loading' | t }}</p>
              }
            }
          }
          @if (fs.error(); as e) {
            <p class="error">{{ e }}</p>
          }
        </div>
      </div>
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      .tabs { display: flex; gap: 6px; margin-bottom: 14px; padding: 4px; border-radius: 14px; background: rgba(0, 0, 0, 0.25); }
      .tabs button {
        flex: 1; height: 38px; border: none; border-radius: 11px; font-weight: 900; font-size: 14px;
        color: rgba(255, 255, 255, 0.7); background: transparent; cursor: pointer;
        &.on { color: #fff; background: linear-gradient(135deg, #7c5cff, #2563eb); }
        small { margin-left: 4px; padding: 1px 7px; border-radius: 99px; font-size: 11px; background: rgba(255, 255, 255, 0.15); }
        small.hot { background: #ef4444; }
      }
      h4 { margin: 10px 0 6px; font-size: 13px; color: var(--text-dim); text-transform: uppercase; letter-spacing: 1px; }
      .people { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; max-height: 360px; overflow-y: auto; }
      .people li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; background: rgba(255, 255, 255, 0.05); }
      .people li.empty { justify-content: center; color: var(--text-dim); font-size: 14px; a { color: #a5b4fc; cursor: pointer; text-decoration: underline; margin-left: 4px; } }
      .who { flex: 1; display: flex; flex-direction: column; b { font-size: 15px; } small { font-size: 12px; color: var(--text-dim); } }
      .dot { display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 50%; background: #64748b; &.on { background: #4ade80; box-shadow: 0 0 8px #4ade80; } }
      .mini { height: 32px; padding: 0 12px; border: none; border-radius: 10px; font-weight: 900; font-size: 13px; color: #fff; background: rgba(255, 255, 255, 0.12); cursor: pointer; }
      .mini.ok { background: linear-gradient(180deg, #4ade80, #16a34a); }
      .mini.danger { background: rgba(239, 68, 68, 0.25); }
      .mini.icon { display: inline-grid; place-items: center; width: 36px; padding: 0; font-size: 17px; app-icon { font-size: 24px; } }
      .add { display: flex; gap: 8px; }
      .add input { flex: 1; height: 46px; padding: 0 14px; border: 2px solid rgba(255, 255, 255, 0.12); border-radius: 14px; font-size: 16px; color: #fff; background: rgba(0, 0, 0, 0.3); }
      .add button { padding: 0 16px; cursor: pointer; }
      .hint { margin: 10px 0 0; font-size: 13px; color: var(--text-dim); }
      .tap { cursor: pointer; }
      .invite { display: grid; gap: 8px; margin-bottom: 12px; }
      .invite .lead { margin: 0; font-size: 14px; line-height: 1.5; }
      .link { display: flex; gap: 8px; }
      .link input { flex: 1; min-width: 0; height: 42px; padding: 0 12px; border: 2px solid rgba(255, 255, 255, 0.12); border-radius: 12px; color: #fff; background: rgba(0, 0, 0, 0.3); font-size: 13px; }
      .link button { padding: 0 14px; color: #fff; cursor: pointer; }
      .code { color: var(--text-dim); b { color: #fde68a; letter-spacing: 1px; } }
      .done { font-size: 12px; font-weight: 900; color: #86efac; }
      .wait { font-size: 12px; color: var(--text-dim); }
    `,
  ],
})
export class FriendsModalComponent {
  readonly fs = inject(FriendsService);
  readonly tab = signal<'list' | 'requests' | 'add' | 'invite'>('list');
  readonly name = signal('');
  private community = inject(CommunityService);
  private auth = inject(AuthService);
  readonly ref = signal<Referral | null>(null);
  readonly copied = signal(false);

  card(id: number): void {
    this.community.openCard(id, 'friends');
  }

  private router = inject(Router);
  private chat = inject(ChatService);

  message(id: number): void {
    this.fs.open.set(false);
    this.chat.toggle(id);
  }

  /** Pick the present in the market, with this friend already chosen. */
  gift(id: number): void {
    this.fs.open.set(false);
    void this.router.navigate(['/market'], { queryParams: { hediye: id } });
  }

  openInvite(): void {
    this.tab.set('invite');
    this.copied.set(false);
    this.community.referral().subscribe({ next: (r) => this.ref.set(r), error: (e) => this.fs.error.set(errorMessage(e)) });
  }

  link(code: string): string {
    return this.community.inviteLink(code);
  }

  copy(code: string): void {
    const text = this.link(code);
    if (navigator.clipboard) void navigator.clipboard.writeText(text).then(() => this.copied.set(true));
    else {
      // Plain HTTP has no clipboard API: fall back to the old copy command.
      const input = document.querySelector<HTMLInputElement>('app-friends-modal .link input');
      input?.select();
      this.copied.set(document.execCommand('copy'));
    }
  }

  claimInvite(id: number): void {
    this.fs.busy.set(true);
    this.community.claimReferral(id).subscribe({
      next: (r) => {
        this.fs.busy.set(false);
        this.auth.setUser(r.user);
        this.ref.set(r);
      },
      error: (e) => {
        this.fs.busy.set(false);
        this.fs.error.set(errorMessage(e));
      },
    });
  }

  add(): void {
    const n = this.name().trim();
    if (n.length < 3) return;
    this.fs.request(n);
    this.name.set('');
    this.tab.set('requests');
  }

  seen(at: number | null): string {
    if (!at) return translate('social.offline');
    const min = Math.round((Date.now() - at) / 60000);
    if (min < 60) return translate('social.minAgo', { n: min });
    const h = Math.round(min / 60);
    return h < 24 ? translate('social.hoursAgo', { n: h }) : translate('social.daysAgo', { n: Math.round(h / 24) });
  }
}

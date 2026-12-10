import { Component, effect, inject, signal, untracked } from '@angular/core';
import { CommunityService, PlayerCard, ReportReason } from '../../core/services/community.service';
import { FriendsService } from '../../core/services/friends.service';
import { ApiService, errorMessage } from '../../core/api/api.service';
import { TranslatePipe, currentLocale } from '../../core/i18n/i18n.service';
import { tierStyle } from '../../core/tiers';
import { AvatarComponent } from '../avatar.component';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from '../modals/modal.styles';
import { ACH_ICONS } from './achievements-modal.component';
import { ClanCrestComponent } from '../clan/clan-crest.component';

/**
 * Tap a player anywhere (friends, ladders, match results, rooms) → this card:
 * level and leagues, add friend, block / unblock, report.
 */
@Component({
  selector: 'app-player-card',
  standalone: true,
  imports: [TranslatePipe, AvatarComponent, GameIconComponent, ClanCrestComponent],
  template: `
    @if (community.card(); as open) {
      <div class="backdrop" (click)="close()">
        <div class="panel-box" style="--w: 420px" (click)="$event.stopPropagation()">
          <button class="close" (click)="close()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
          @if (card(); as c) {
            <div class="head">
              <app-avatar [emoji]="c.avatar" [frame]="c.frame" [size]="84" />
              <div>
                <h2>{{ c.username }}</h2>
                <small><i class="dot" [class.on]="c.online"></i>{{ 'nav.level' | t }} {{ c.level }} · {{ 'comm.since' | t: { date: since(c.since) } }}</small>
                @if (c.clan; as k) {
                  <span class="clan-tag" [style.--c]="k.color"><app-clan-crest [badge]="k.badge" [color]="k.color" [size]="24" /> [{{ k.tag }}] {{ k.name }} · {{ 'clan.role.' + k.role | t }}</span>
                }
                @if (c.banned) {
                  <span class="banned">{{ 'comm.banned' | t }}</span>
                }
              </div>
            </div>
            @if (c.showcase?.length) {
              <div class="showcase">
                @for (s of c.showcase; track s.id) {
                  <div class="sc" [title]="'comm.ach.' + s.id | t">
                    <app-icon [name]="achIcon(s.id)" />
                    <small>{{ 'comm.ach.' + s.id | t }}</small>
                    <span class="st">@for (i of stars(s.tier); track $index) {★}</span>
                  </div>
                }
              </div>
            }
            <div class="stats">
              @for (r of c.ratings; track r.game) {
                <div [style.--c]="tier(r.tier).color"><b><app-icon [name]="r.game" /> {{ r.rating }}</b><small><app-icon [name]="tier(r.tier).art" /> {{ tier(r.tier).name }}</small></div>
              }
            </div>

            @if (mode() === 'report') {
              <h3>{{ 'comm.reportTitle' | t: { name: c.username } }}</h3>
              <div class="reasons">
                @for (r of reasons; track r) {
                  <button [class.on]="reason() === r" (click)="reason.set(r)">{{ 'comm.reason.' + r | t }}</button>
                }
              </div>
              <textarea [value]="note()" (input)="note.set($any($event.target).value)" maxlength="300" [placeholder]="'comm.reportNote' | t"></textarea>
              <div class="actions">
                <button class="chunky ghost" (click)="mode.set('view')">{{ 'comm.cancel' | t }}</button>
                <button class="chunky red" [disabled]="!reason() || busy()" (click)="sendReport(c)">{{ 'comm.reportSend' | t }}</button>
              </div>
            } @else if (mode() === 'block') {
              <h3>{{ 'comm.blockTitle' | t: { name: c.username } }}</h3>
              <p class="hint">{{ 'comm.blockText' | t }}</p>
              <div class="actions">
                <button class="chunky ghost" (click)="mode.set('view')">{{ 'comm.cancel' | t }}</button>
                <button class="chunky red" [disabled]="busy()" (click)="block(c)">{{ 'comm.block' | t }}</button>
              </div>
            } @else {
              @if (done(); as d) {
                <p class="ok">✓ {{ d | t }}</p>
              }
              <div class="actions col">
                @if (!c.blocked) {
                  @switch (c.friend) {
                    @case ('none') {
                      <button class="chunky green" [disabled]="busy()" (click)="addFriend(c)"><app-icon name="friends" /> {{ 'comm.addFriend' | t }}</button>
                    }
                    @case ('sent') {
                      <button class="chunky ghost" disabled>{{ 'social.awaiting' | t }}</button>
                    }
                    @case ('received') {
                      <button class="chunky green" [disabled]="busy()" (click)="accept(c)">{{ 'social.accept' | t }}</button>
                    }
                    @case ('friends') {
                      <button class="chunky ghost" disabled>✓ {{ 'comm.alreadyFriends' | t }}</button>
                    }
                  }
                }
                <div class="row2">
                  @if (c.blocked) {
                    <button class="chunky ghost" [disabled]="busy()" (click)="unblock(c)">{{ 'comm.unblock' | t }}</button>
                  } @else {
                    <button class="chunky ghost" (click)="mode.set('block')"><app-icon name="block" /> {{ 'comm.block' | t }}</button>
                  }
                  <button class="chunky ghost" (click)="mode.set('report')"><app-icon name="report" /> {{ 'comm.report' | t }}</button>
                </div>
              </div>
            }
          } @else if (!error()) {
            <p class="hint center">…</p>
          }
          @if (error(); as e) {
            <p class="error">{{ e }}</p>
          }
        </div>
      </div>
    }
  `,
  styles: [
    `.clan-tag { display: inline-flex; align-items: center; gap: 5px; margin-top: 5px; padding: 3px 10px; border-radius: 99px; font-size: 12px; font-weight: 800; background: color-mix(in srgb, var(--c) 25%, transparent); border: 1px solid color-mix(in srgb, var(--c) 60%, transparent); app-icon { font-size: 15px; } }`,
    MODAL_STYLES,
    `
      .head { display: flex; align-items: center; gap: 14px; margin: 4px 40px 14px 0; }
      .head h2 { margin: 0; font-size: 24px; font-weight: 900; word-break: break-all; }
      .head small { color: var(--text-dim); font-size: 13px; }
      .showcase { display: flex; gap: 8px; justify-content: center; margin: 10px 0 4px; }
      .sc { flex: 1; max-width: 120px; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-radius: 14px; background: linear-gradient(180deg, rgba(250, 204, 21, 0.2), rgba(250, 204, 21, 0.05)); box-shadow: inset 0 0 0 2px rgba(250, 204, 21, 0.35); font-size: 28px; }
      .sc small { font-size: 11px; font-weight: 800; text-align: center; line-height: 1.1; }
      .sc .st { font-size: 11px; color: #facc15; letter-spacing: 1px; }
      .banned { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 900; background: rgba(239, 68, 68, 0.3); color: #fecaca; }
      .dot { display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 50%; background: #64748b; &.on { background: #4ade80; box-shadow: 0 0 8px #4ade80; } }
      .stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 6px; margin-bottom: 14px; }
      .stats div { padding: 8px 10px; border-radius: 12px; background: rgba(255, 255, 255, 0.06); border-left: 3px solid var(--c, rgba(255, 255, 255, 0.15)); }
      .stats b { display: block; font-size: 17px; app-icon { font-size: 18px; vertical-align: -3px; } }
      .stats small { font-size: 11px; color: var(--text-dim); }
      h3 { margin: 6px 0 10px; font-size: 16px; }
      .reasons { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; }
      .reasons button { height: 40px; border: 2px solid rgba(255, 255, 255, 0.12); border-radius: 12px; font-weight: 800; color: #fff; background: rgba(0, 0, 0, 0.25); cursor: pointer; &.on { border-color: #f87171; background: rgba(239, 68, 68, 0.25); } }
      textarea { width: 100%; min-height: 70px; padding: 10px; border-radius: 12px; border: 2px solid rgba(255, 255, 255, 0.12); background: rgba(0, 0, 0, 0.3); color: #fff; font: inherit; resize: vertical; box-sizing: border-box; }
      .actions { display: flex; gap: 8px; margin-top: 10px; }
      .actions.col { flex-direction: column; }
      .actions button { flex: 1; height: 46px; font-size: 15px; color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; app-icon { font-size: 20px; vertical-align: 0; } }
      .row2 { display: flex; gap: 8px; button { flex: 1; } }
      .ghost { background: rgba(255, 255, 255, 0.1); }
      .red { background: linear-gradient(180deg, #f87171, #dc2626); }
      .hint { margin: 0; color: var(--text-dim); font-size: 14px; line-height: 1.5; }
      .center { text-align: center; }
      .ok { margin: 0 0 6px; text-align: center; color: #86efac; font-weight: 800; }
    `,
  ],
})
export class PlayerCardComponent {
  readonly community = inject(CommunityService);
  private friends = inject(FriendsService);
  private api = inject(ApiService);
  readonly tier = tierStyle;
  readonly reasons: ReportReason[] = ['cheat', 'abuse', 'name', 'other'];

  readonly card = signal<PlayerCard | null>(null);
  readonly mode = signal<'view' | 'report' | 'block'>('view');
  readonly reason = signal<ReportReason | null>(null);
  readonly note = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** Key of the last success message. */
  readonly done = signal<string | null>(null);

  constructor() {
    effect(
      () => {
        const open = this.community.card();
        untracked(() => {
          this.card.set(null);
          this.mode.set('view');
          this.reason.set(null);
          this.note.set('');
          this.error.set(null);
          this.done.set(null);
          if (open) this.load(open.id);
        });
      },
      { allowSignalWrites: true },
    );
  }

  private load(id: number): void {
    this.community.playerCard(id).subscribe({ next: (c) => this.card.set(c), error: (e) => this.error.set(errorMessage(e)) });
  }

  close(): void {
    this.community.card.set(null);
  }

  since(ms: number): string {
    return new Date(ms).toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' });
  }

  addFriend(c: PlayerCard): void {
    this.run(this.api.friendRequest(c.username), 'comm.requestSent', () => this.friends.load());
  }

  accept(c: PlayerCard): void {
    if (c.friendRequestId) this.run(this.api.friendAccept(c.friendRequestId), 'comm.nowFriends', () => this.friends.load());
  }

  block(c: PlayerCard): void {
    this.run(this.community.block(c.id), 'comm.blocked', () => this.friends.load());
  }

  unblock(c: PlayerCard): void {
    this.run(this.community.unblock(c.id), 'comm.unblocked');
  }

  sendReport(c: PlayerCard): void {
    const reason = this.reason();
    if (!reason) return;
    this.run(this.community.report(c.id, reason, this.note().trim(), this.community.card()?.context ?? ''), 'comm.reportThanks');
  }

  private run(req: { subscribe: (o: { next: () => void; error: (e: unknown) => void }) => unknown }, okKey: string, after?: () => void): void {
    this.busy.set(true);
    this.error.set(null);
    req.subscribe({
      next: () => {
        this.busy.set(false);
        this.mode.set('view');
        this.done.set(okKey);
        after?.();
        const id = this.card()?.id;
        if (id) this.load(id);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  achIcon(id: string): string {
    return ACH_ICONS[id] ?? 'trophy';
  }

  stars(tier: number): number[] {
    return Array.from({ length: tier });
  }
}

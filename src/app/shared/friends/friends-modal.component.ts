import { Component, inject, signal } from '@angular/core';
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
          </div>

          @switch (tab()) {
            @case ('list') {
              <ul class="people">
                @for (f of fs.list()?.friends ?? []; track f.id) {
                  <li>
                    <app-avatar [emoji]="f.avatar" [frame]="f.frame" [size]="44" />
                    <span class="who">
                      <b>{{ f.username }}</b>
                      <small><i class="dot" [class.on]="f.online"></i>{{ f.online ? ('social.online' | t) : seen(f.lastSeenAt) }} · {{ 'nav.level' | t }} {{ f.level }}</small>
                    </span>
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
                    <app-avatar [emoji]="f.avatar" [frame]="f.frame" [size]="40" />
                    <span class="who"><b>{{ f.username }}</b><small>{{ 'nav.level' | t }} {{ f.level }}</small></span>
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
      .add { display: flex; gap: 8px; }
      .add input { flex: 1; height: 46px; padding: 0 14px; border: 2px solid rgba(255, 255, 255, 0.12); border-radius: 14px; font-size: 16px; color: #fff; background: rgba(0, 0, 0, 0.3); }
      .add button { padding: 0 16px; cursor: pointer; }
      .hint { margin: 10px 0 0; font-size: 13px; color: var(--text-dim); }
    `,
  ],
})
export class FriendsModalComponent {
  readonly fs = inject(FriendsService);
  readonly tab = signal<'list' | 'requests' | 'add'>('list');
  readonly name = signal('');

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

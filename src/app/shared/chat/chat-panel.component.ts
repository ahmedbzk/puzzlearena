import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { ChatService } from '../../core/chat/chat.service';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { FriendsService } from '../../core/services/friends.service';
import { TranslatePipe, currentLocale } from '../../core/i18n/i18n.service';
import { AvatarComponent } from '../avatar.component';
import { GameIconComponent } from '../game-icon.component';

/** Slide-in chat: "Genel" (everyone) and private messages with friends. */
@Component({
  selector: 'app-chat-panel',
  standalone: true,
  imports: [TranslatePipe, AvatarComponent, GameIconComponent],
  template: `
    @if (chat.open()) {
      <div class="veil" (click)="chat.toggle()"></div>
      <aside class="panel">
        <header>
          <button class="tab" [class.on]="chat.channel() === 'global'" (click)="chat.select('global')"><app-icon name="chat" /> {{ 'chat.global' | t }}</button>
          <button class="tab" [class.on]="chat.channel() !== 'global'" (click)="showFriends()"><app-icon name="friends" />
            {{ 'chat.friends' | t }}
            @if (chat.unreadTotal()) {<span class="badge">{{ chat.unreadTotal() }}</span>}
          </button>
          <button class="x" (click)="chat.toggle()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        </header>

        @if (chat.channel() === 'global' || friendId() !== null) {
          @if (friend(); as f) {
            <div class="dm-head">
              <button class="back" (click)="showFriends()"><app-icon class="bk" name="arrow-left" /></button>
              <app-avatar [emoji]="f.avatar" [frame]="f.frame" [size]="30" />
              <b (click)="community.openCard(f.id, 'chat')">{{ f.username }}</b>
              <i class="dot" [class.on]="f.online"></i>
              @if (confirmClear()) {
                <span class="clear-ask">
                  <span class="ca-text">{{ 'chat.clearAsk' | t }}</span>
                  <span class="ca-btns">
                    <button class="yes" (click)="clearDm(f.id)">{{ 'chat.clearYes' | t }}</button>
                    <button (click)="confirmClear.set(false)">{{ 'chat.clearNo' | t }}</button>
                  </span>
                </span>
              } @else if (thread().length) {
                <button class="clear" (click)="confirmClear.set(true)" [title]="'chat.clearTitle' | t">{{ 'chat.clear' | t }}</button>
              }
            </div>
          }
          <div class="lines" #lines>
            @if (chat.channel() === 'global') {
              @for (m of chat.visibleGlobal(); track m.id) {
                <div class="line" [class.me]="m.userId === me()">
                  <button class="ava" (click)="community.openCard(m.userId, 'chat:' + m.text.slice(0, 50))"><app-avatar [emoji]="m.avatar" [size]="30" /></button>
                  <div class="bubble">
                    <span class="name" (click)="community.openCard(m.userId, 'chat:' + m.text.slice(0, 50))">{{ m.name }} <small>{{ time(m.at) }}</small></span>
                    @if (m.room; as rm) {
                      <span class="room-card">
                        <span class="rmc-ico"><app-icon [name]="rm.locked ? 'lock' : 'key'" /></span>
                        <span class="rmc-info">
                          <b>{{ 'chat.roomCard' | t }}</b>
                          <small><code>{{ rm.code }}</code> · {{ 'chat.roomPlayers' | t: { n: rm.players, max: rm.maxPlayers } }}@if (rm.locked) { · {{ 'chat.roomLocked' | t }}}</small>
                        </span>
                        @if (m.userId !== me()) {
                          <button class="rmc-join" (click)="joinRoom(rm.code, rm.game)">{{ 'chat.roomJoin' | t }}</button>
                        }
                      </span>
                    } @else {
                      <span class="text">{{ m.text }}</span>
                    }
                  </div>
                  @if (isAdmin()) {<button class="del" (click)="chat.remove(m.id)" title="Sil">×</button>}
                </div>
              } @empty {
                <p class="empty">{{ (chat.connected() ? 'chat.emptyGlobal' : 'chat.connecting') | t }}</p>
              }
            } @else {
              @for (m of thread(); track m.id) {
                <div class="line" [class.me]="m.fromId === me()">
                  <div class="bubble"><span class="text">{{ m.text }}</span><small>{{ time(m.at) }}</small></div>
                </div>
              } @empty {
                <p class="empty">{{ 'chat.emptyDm' | t }}</p>
              }
            }
          </div>
          @if (chat.error(); as e) {
            <p class="err">{{ e }}</p>
          }
          <form class="compose" (submit)="$event.preventDefault(); send()">
            <input #box [value]="draft()" (input)="draft.set($any($event.target).value)" maxlength="200" [placeholder]="'chat.placeholder' | t" autocomplete="off" />
            <button [disabled]="!draft().trim() || sending()"><span>➤</span></button>
          </form>
          @if (chat.channel() === 'global') {
            <p class="rules">{{ 'chat.rules' | t }}</p>
          }
        } @else {
          <ul class="friends">
            @for (f of friendList(); track f.id) {
              <li (click)="openDm(f.id)">
                <app-avatar [emoji]="f.avatar" [frame]="f.frame" [size]="38" />
                <span class="fname">{{ f.username }}<small>{{ (f.online ? 'social.online' : 'social.offline') | t }}</small></span>
                @if (chat.unread()[f.id]) {<span class="badge">{{ chat.unread()[f.id] }}</span>}
              </li>
            } @empty {
              <li class="empty">{{ 'chat.noFriends' | t }}</li>
            }
          </ul>
        }
      </aside>
    }
  `,
  styles: [
    `
      .veil { position: fixed; inset: 0; z-index: 60; background: rgba(3, 5, 15, 0.35); }
      .panel { position: fixed; top: 12px; bottom: 12px; left: 12px; z-index: 61; width: min(380px, calc(calc(var(--vw) * 100) - 24px)); display: flex; flex-direction: column; border-radius: 22px; background: linear-gradient(180deg, #1d2257, #121637); border: 2px solid rgba(255, 255, 255, 0.12); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55); animation: slide 0.22s ease-out; overflow: hidden; }
      header { display: flex; align-items: center; gap: 6px; padding: 10px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
      .tab { position: relative; flex: 1; height: 40px; border: none; border-radius: 12px; font: inherit; font-weight: 900; color: var(--text-dim); background: rgba(255, 255, 255, 0.05); cursor: pointer; &.on { color: #fff; background: linear-gradient(135deg, rgba(124, 92, 255, 0.55), rgba(34, 211, 238, 0.4)); } }
      .x { width: 40px; height: 40px; border: none; background: none; font-size: 28px; line-height: 0; cursor: pointer; }
      .badge { display: inline-grid; place-items: center; min-width: 20px; height: 20px; padding: 0 5px; margin-left: 4px; border-radius: 99px; font-size: 11px; font-weight: 900; color: #fff; background: #ef4444; }
      .dm-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); b { cursor: pointer; } }
      .dm-head .clear { margin-left: auto; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.2); background: none; color: var(--text-dim); font-size: 12px; font-weight: 800; cursor: pointer; &:hover { color: #fff; border-color: #f87171; } }
      /* the question gets its own row under the name, so text and buttons always fit */
      .clear-ask { flex-basis: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 12px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.35); font-size: 13px; font-weight: 800;
        .ca-text { min-width: 0; line-height: 1.25; }
        .ca-btns { flex: none; display: flex; gap: 6px; }
        button { white-space: nowrap; padding: 4px 12px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.25); background: none; color: #fff; font-size: 12px; font-weight: 800; cursor: pointer; }
        .yes { background: #ef4444; border-color: #ef4444; } }
      .line .del { visibility: hidden; }
      .line:hover .del { visibility: visible; }
      .back { width: 30px; height: 30px; border: none; border-radius: 10px; font-size: 20px; font-weight: 900; color: #fff; background: rgba(255, 255, 255, 0.08); cursor: pointer; }
      .dot { width: 8px; height: 8px; border-radius: 50%; background: #64748b; &.on { background: #4ade80; } }
      .room-card { display: flex; align-items: center; gap: 10px; margin-top: 4px; padding: 8px 10px; border-radius: 14px; border: 2px solid rgba(253, 224, 71, 0.35); border-bottom-width: 4px; background: linear-gradient(135deg, rgba(236, 72, 153, 0.3), rgba(124, 92, 255, 0.25)); }
      .rmc-ico { flex: none; font-size: 30px; line-height: 0; }
      .rmc-info { flex: 1; min-width: 0; display: flex; flex-direction: column; b { font-size: 13px; } small { font-size: 11.5px; font-weight: 700; color: rgba(255, 255, 255, 0.7); } code { font-weight: 900; letter-spacing: 2px; color: #fde047; } }
      .rmc-join { flex: none; height: 32px; padding: 0 14px; border: none; border-radius: 10px; font: inherit; font-size: 13px; font-weight: 900; color: #fff; background: linear-gradient(180deg, #4ade80, #16a34a); box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.2); cursor: pointer; }
      .lines { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
      .line { display: flex; align-items: flex-end; gap: 6px; }
      .line.me { flex-direction: row-reverse; }
      .ava { padding: 0; border: none; background: none; cursor: pointer; line-height: 0; }
      .bubble { max-width: 78%; display: grid; gap: 2px; padding: 7px 10px; border-radius: 14px; background: rgba(255, 255, 255, 0.08); }
      .me .bubble { background: rgba(124, 92, 255, 0.35); }
      .name { font-size: 12px; font-weight: 900; color: #a5b4fc; cursor: pointer; small { font-weight: 600; color: var(--text-dim); } }
      .text { font-size: 14px; line-height: 1.35; word-break: break-word; user-select: text; }
      .bubble > small { justify-self: end; font-size: 10px; color: var(--text-dim); }
      .del { align-self: center; border: none; background: none; color: #f87171; font-size: 18px; cursor: pointer; }
      .empty { margin: auto; color: var(--text-dim); font-size: 13px; text-align: center; }
      .err { margin: 0 12px 6px; font-size: 12px; color: #fda4af; }
      .compose { display: flex; gap: 6px; padding: 10px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
      .compose input { flex: 1; min-width: 0; height: 42px; padding: 0 12px; border-radius: 12px; border: 2px solid rgba(255, 255, 255, 0.12); background: rgba(0, 0, 0, 0.3); color: #fff; font: inherit; user-select: text; }
      .compose button { width: 46px; border: none; border-radius: 12px; font-size: 18px; color: #fff; background: linear-gradient(180deg, #4ade80, #16a34a); cursor: pointer; &:disabled { opacity: 0.45; } }
      .rules { margin: -4px 12px 8px; font-size: 10.5px; color: var(--text-dim); text-align: center; }
      .friends { list-style: none; margin: 0; padding: 8px; overflow-y: auto; display: grid; gap: 6px; align-content: start; }
      .friends li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; background: rgba(255, 255, 255, 0.05); cursor: pointer; &:hover { background: rgba(255, 255, 255, 0.1); } }
      .friends li.empty { justify-content: center; cursor: default; color: var(--text-dim); font-size: 13px; text-align: center; }
      .fname { flex: 1; display: grid; font-weight: 800; small { font-weight: 600; font-size: 11px; color: var(--text-dim); } }
      @keyframes slide { from { transform: translateX(-30px); opacity: 0; } }
    `,
  ],
})
export class ChatPanelComponent {
  readonly chat = inject(ChatService);
  readonly community = inject(CommunityService);
  private friends = inject(FriendsService);
  private auth = inject(AuthService);
  private lines = viewChild<ElementRef<HTMLElement>>('lines');
  private router = inject(Router);

  /** Join a room shared in the global chat (its own screen asks for a password if needed). */
  joinRoom(code: string, game: string): void {
    const go = () => this.router.navigate(['/arena'], { queryParams: { kind: 'private', game, code } });
    // Already on the arena screen: leave it first so the room screen starts fresh.
    if (this.router.url.startsWith('/arena')) void this.router.navigateByUrl('/', { skipLocationChange: true }).then(go);
    else void go();
  }

  readonly draft = signal('');
  readonly sending = signal(false);
  /** Friends tab: null = list, a number = that conversation. */
  readonly friendId = computed(() => {
    const ch = this.chat.channel();
    return typeof ch === 'number' ? ch : null;
  });
  readonly me = computed(() => this.auth.user()?.id ?? 0);
  readonly isAdmin = computed(() => this.auth.user()?.role === 'admin');
  readonly friendList = computed(() => [...(this.friends.list()?.friends ?? [])].sort((a, b) => Number(b.online) - Number(a.online)));
  readonly friend = computed(() => {
    const id = this.friendId();
    return id === null ? null : (this.friendList().find((f) => f.id === id) ?? null);
  });
  readonly thread = computed(() => {
    const id = this.friendId();
    return id === null ? [] : (this.chat.dms()[id] ?? []);
  });

  constructor() {
    // Keep the newest line in view.
    effect(() => {
      this.chat.visibleGlobal();
      this.thread();
      untracked(() => queueMicrotask(() => {
        const el = this.lines()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      }));
    });
    // Friends list is needed for the "Arkadaşlar" tab.
    effect(() => {
      if (this.chat.open()) untracked(() => this.friends.load());
    });
    inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart && this.chat.open()) this.chat.toggle();
    });
  }

  /** "Arkadaşlar" tab without a conversation open. */
  showFriends(): void {
    this.chat.select('friends');
  }

  readonly confirmClear = signal(false);
  clearDm(friendId: number): void {
    this.chat.clearDm(friendId);
    this.confirmClear.set(false);
  }

  openDm(id: number): void {
    this.confirmClear.set(false);
    this.chat.select(id);
  }

  time(at: number): string {
    return new Date(at).toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' });
  }

  async send(): Promise<void> {
    const text = this.draft().trim();
    if (!text) return;
    this.sending.set(true);
    if (await this.chat.send(text)) this.draft.set('');
    this.sending.set(false);
  }
}

import { Component, ElementRef, OnDestroy, ViewChild, computed, effect, inject, input, output, signal } from '@angular/core';
import { ChatService } from '../../core/chat/chat.service';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { FriendsService } from '../../core/services/friends.service';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { RoomChatLine } from '../../core/arena/arena-client.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { AvatarComponent } from '../../shared/avatar.component';
import { FaceComponent } from '../../shared/faces/face.component';

/**
 * Small lobby chat for an online room, with a second tab for the global chat (rooms are
 * shared there, so the lobby can see who answers). The parent sends room lines.
 */
@Component({
  selector: 'app-room-chat',
  standalone: true,
  imports: [FormsModule, TranslatePipe, GameIconComponent, AvatarComponent, FaceComponent],
  template: `
    <section class="rc">
      <header class="rc-head">
        <app-icon class="rc-ico" name="chat" />
        <h3>{{ (tab() === 'global' ? 'chat.globalTitle' : tab() === 'dm' ? 'chat.privateTitle' : 'room.chatTitle') | t }}</h3>
        <div class="rc-tabs">
          <button type="button" [class.on]="tab() === 'room'" (click)="show('room')">
            {{ 'arena.chatRoom' | t }}
            @if (roomNew()) {<i class="rc-dot">{{ roomNew() }}</i>}
          </button>
          <button type="button" [class.on]="tab() === 'global'" (click)="show('global')">
            {{ 'chat.global' | t }}
            @if (globalNew()) {<i class="rc-dot">{{ globalNew() > 9 ? '9+' : globalNew() }}</i>}
          </button>
          <button type="button" class="priv" [class.on]="tab() === 'dm'" (click)="show('dm')">
            <app-icon name="lock" /> {{ 'arena.chatPrivate' | t }}
            @if (dmNew()) {<i class="rc-dot">{{ dmNew() > 9 ? '9+' : dmNew() }}</i>}
          </button>
        </div>
      </header>
      <div class="rc-list" #list>
        @if (tab() === 'room') {
          @for (l of lines(); track l.id) {
            <div class="rc-msg" [class.mine]="l.pid === myPid()" [class.sticker]="!!l.emote" [style.--c]="colors()[l.pid] ?? '#a5b4fc'">
              <app-avatar class="rc-face" [emoji]="l.avatar" [size]="32" />
              <div class="rc-bubble">
                @if (l.pid !== myPid()) {<b>{{ l.name }}</b>}
                @if (l.emote; as em) {
                  <app-face class="rc-sticker" [value]="em" />
                } @else {
                  <span>{{ l.text }}</span>
                }
              </div>
            </div>
          } @empty {
            <p class="rc-empty">{{ (enabled() ? 'arena.chatEmpty' : 'arena.chatAlone') | t }}</p>
          }
        } @else if (tab() === 'dm') {
          @if (dmFriend(); as f) {
            <div class="rc-dmhead">
              <button type="button" class="rc-back" (click)="pickFriend(null)" [attr.aria-label]="'oyna.back' | t"><app-icon name="arrow-left" /></button>
              <app-avatar [emoji]="f.avatar" [frame]="f.frame" [size]="30" />
              <b>{{ f.username }}</b>
              <span class="rc-lock"><app-icon name="lock" /> {{ 'arena.chatOnlyYou' | t }}</span>
            </div>
            @for (m of dmLines(); track m.id) {
              <div class="rc-msg" [class.mine]="m.fromId === meId()" style="--c: #f0abfc">
                <div class="rc-bubble dm"><span>{{ m.text }}</span></div>
              </div>
            } @empty {
              <p class="rc-empty">{{ (chat.connected() ? 'chat.emptyDm' : 'chat.connecting') | t }}</p>
            }
          } @else {
            <p class="rc-hint"><app-icon name="lock" /> {{ 'arena.chatPickFriend' | t }}</p>
            @for (f of friendList(); track f.id) {
              <button type="button" class="rc-friend" (click)="pickFriend(f.id)">
                <app-avatar [emoji]="f.avatar" [frame]="f.frame" [size]="36" />
                <span class="nm">{{ f.username }}</span>
                <i class="on" [class.off]="!f.online"></i>
                @if (chat.unread()[f.id]; as n) {<i class="rc-dot">{{ n }}</i>}
              </button>
            } @empty {
              <p class="rc-empty">{{ 'chat.noFriends' | t }}</p>
            }
          }
        } @else {
          @if (shareable()) {
            <div class="rc-share" [class.done]="shared()">
              <span class="ic"><app-icon name="announce" /></span>
              <span class="tx">
                <b>{{ (shared() ? 'arena.sharedTitle' : 'arena.shareTitle') | t }}</b>
                <small>{{ (shared() ? 'arena.sharedHint' : 'arena.shareHint') | t }}</small>
              </span>
              <button type="button" (click)="share.emit()" [disabled]="sharing() || shared()">{{ (shared() ? 'arena.sharedBtn' : 'arena.shareBtn') | t }}</button>
            </div>
          }
          @for (m of chat.visibleGlobal(); track m.id) {
            <div class="rc-msg" [class.mine]="m.userId === meId()" style="--c: #7dd3fc">
              <div class="rc-bubble">
                @if (m.userId !== meId()) {<b class="tap" (click)="community.openCard(m.userId, 'chat:' + m.text.slice(0, 50))">{{ m.name }}</b>}
                @if (m.room; as rm) {
                  <span class="rc-room">
                    <span class="rr-ic"><app-icon [name]="rm.game" /></span>
                    <span class="rr-tx">
                      <b>{{ 'game.' + rm.game + '.name' | t }}</b>
                      <small>{{ 'arena.kind.' + rm.party | t }} · {{ 'chat.roomPlayers' | t: { n: rm.players, max: rm.maxPlayers } }}@if (rm.locked) { · <app-icon class="rr-lock" name="lock" />}</small>
                      <code>{{ rm.code }}</code>
                    </span>
                    @if (m.userId !== meId() && rm.code !== roomCode()) {
                      <button type="button" class="rr-join" (click)="joinRoom(rm.code, rm.game)">{{ 'chat.roomJoin' | t }}</button>
                    } @else if (rm.code === roomCode()) {
                      <span class="rr-you">{{ 'chat.yourRoom' | t }}</span>
                    }
                  </span>
                } @else {
                  <span>{{ m.text }}</span>
                }
              </div>
            </div>
          } @empty {
            <p class="rc-empty">{{ (chat.connected() ? 'chat.emptyGlobal' : 'chat.connecting') | t }}</p>
          }
        }
      </div>
      @if (tab() !== 'room' && chat.error(); as e) {<p class="rc-err">{{ e }}</p>}
      <!-- the room's emote row goes here -->
      <ng-content />
      <form class="rc-form" (submit)="submit($event)">
        <input
          [(ngModel)]="text"
          name="text"
          maxlength="200"
          autocomplete="off"
          [disabled]="!canWrite()"
          [placeholder]="tab() === 'dm' ? ('arena.chatDmPh' | t: { name: dmFriend()?.username ?? '' }) : ((tab() === 'global' ? 'arena.chatGlobalPh' : 'arena.chatPlaceholder') | t)"
        />
        <button type="submit" [disabled]="!canWrite() || !text.trim()" [title]="'arena.chatSend' | t" [attr.aria-label]="'arena.chatSend' | t">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 21 3l-6.5 18-3-7.5z" /></svg>
        </button>
      </form>
    </section>
  `,
  styles: [
    `
      :host { display: flex; min-height: 0; }
      .rc { flex: 1; min-height: 0; display: flex; flex-direction: column; background: #0f1433; }
      .rc-head {
        flex: none;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        background: #161c45;
        border-bottom: 2px solid rgba(255, 255, 255, 0.06);
        h3 { flex: 1; margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 20px; line-height: 1; }
      }
      .rc-ico { width: 32px; height: 32px; }
      app-icon ::ng-deep img { width: 100% !important; height: 100% !important; }
      .rc-tabs {
        display: flex;
        padding: 3px;
        border-radius: 12px;
        background: rgba(0, 0, 0, 0.35);
        button {
          display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border: none; border-radius: 9px; background: transparent;
          font: inherit; font-size: 12.5px; font-weight: 900; color: rgba(255, 255, 255, 0.6); cursor: pointer;
          &.on { color: #06263b; background: #4cc3ff; }
        }
        button.priv app-icon { width: 14px; height: 14px; }
        button.priv app-icon ::ng-deep img, .rc-dmhead app-icon ::ng-deep img, .rc-hint app-icon ::ng-deep img { width: 100% !important; height: 100% !important; }
        .rc-dot { font-style: normal; min-width: 16px; padding: 0 4px; border-radius: 99px; font-size: 10px; line-height: 16px; color: #fff; background: #ef4444; }
      }
      .rc-list { flex: 1; min-height: 40px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 12px 12px 8px; }
      .rc-msg {
        display: flex;
        align-items: flex-end;
        gap: 8px;
        max-width: 92%;
        animation: rc-pop 0.22s ease-out;
        &.mine { align-self: flex-end; flex-direction: row-reverse; }
      }
      .rc-face { flex: none; }
      .rc-bubble {
        min-width: 0;
        padding: 7px 12px;
        border-radius: 16px 16px 16px 4px;
        background: #1e2656;
        font-size: 14px;
        line-height: 1.35;
        overflow-wrap: anywhere;
        b { display: block; font-size: 12px; font-weight: 900; color: var(--c); }
        .mine & { border-radius: 16px 16px 4px 16px; background: #2f6fe0; }
        .sticker & { padding: 0 4px; background: transparent; }
        .tap { cursor: pointer; }
      }
      .rc-bubble.dm { background: #3b1f5c; }
      .mine .rc-bubble.dm { background: #9333ea; }
      .rc-dmhead {
        position: sticky; top: -12px; z-index: 1; display: flex; align-items: center; gap: 8px; margin: -12px -12px 4px; padding: 8px 12px;
        background: #1a1340; border-bottom: 2px solid rgba(240, 171, 252, 0.25);
        b { font-weight: 900; font-size: 14px; }
        .rc-lock { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 800; color: #f0abfc; app-icon { width: 14px; height: 14px; } }
      }
      .rc-back { width: 32px; height: 30px; display: grid; place-items: center; border: none; border-radius: 10px; background: #f2f4fb; box-shadow: 0 3px 0 #8d86a3; cursor: pointer; app-icon { width: 18px; height: 18px; } }
      .rc-back app-icon ::ng-deep img { width: 100% !important; height: 100% !important; }
      .rc-hint { margin: 0 0 4px; display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; color: #f0abfc; app-icon { flex: none; width: 18px; height: 18px; } }
      .rc-friend {
        display: flex; align-items: center; gap: 10px; padding: 6px 10px; border: none; border-radius: 14px; background: #1e2656; color: #fff; font: inherit; cursor: pointer; text-align: left;
        &:hover { background: #283270; }
        .nm { flex: 1; min-width: 0; font-weight: 900; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .on { width: 10px; height: 10px; border-radius: 50%; background: #4ade80; box-shadow: 0 0 6px #4ade80; }
        .on.off { background: #64748b; box-shadow: none; }
        .rc-dot { font-style: normal; min-width: 18px; padding: 0 5px; border-radius: 99px; font-size: 11px; line-height: 18px; color: #fff; background: #ef4444; }
      }
      .rc-sticker { display: block; font-size: 58px; line-height: 1.1; }
      .rc-msg:has(.rc-room) { max-width: 100%; }
      .rc-bubble:has(.rc-room) { padding: 6px 8px; }
      .rc-room {
        display: flex; align-items: center; gap: 10px; min-width: 230px; padding: 6px 6px 6px 4px; border-radius: 12px;
        background: rgba(0, 0, 0, 0.25);
        .rr-ic { flex: none; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 12px; background: rgba(255, 255, 255, 0.12); app-icon { width: 34px; height: 34px; } }
        .rr-tx { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
        .rr-tx b { display: block; color: #fff; font-size: 14px; }
        .rr-tx small { display: inline-flex; align-items: center; gap: 3px; font-size: 11.5px; font-weight: 800; color: rgba(255, 255, 255, 0.7); }
        .rr-lock { width: 13px; height: 13px; }
        code { margin-top: 2px; align-self: flex-start; padding: 0 6px; border-radius: 6px; background: rgba(0, 0, 0, 0.35); font-weight: 900; letter-spacing: 2px; color: #fde68a; font-size: 12px; }
        .rr-join { flex: none; height: 34px; padding: 0 14px; border: none; border-radius: 11px; background: linear-gradient(180deg, #4ade80, #16a34a); box-shadow: 0 3px 0 #15803d; color: #052e16; font: inherit; font-weight: 900; font-size: 13px; cursor: pointer; }
        .rr-join:active { transform: translateY(2px); box-shadow: none; }
        .rr-you { flex: none; padding: 3px 8px; border-radius: 9px; background: rgba(255, 255, 255, 0.18); font-size: 11px; font-weight: 900; }
      }
      .rc-share {
        position: sticky; top: -12px; z-index: 1; display: flex; align-items: center; gap: 10px; margin: -12px -12px 6px; padding: 10px 12px;
        background: linear-gradient(90deg, #7c2d92, #4c1d95); border-bottom: 2px solid rgba(255, 255, 255, 0.12);
        .ic { flex: none; width: 40px; height: 40px; app-icon { width: 100%; height: 100%; } }
        .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; b { font-family: var(--font-display); font-weight: 400; font-size: 15px; line-height: 1.1; } small { font-size: 11.5px; font-weight: 700; color: rgba(255, 255, 255, 0.75); } }
        button { flex: none; height: 38px; padding: 0 16px; border: none; border-radius: 12px; background: linear-gradient(180deg, #ffe15a, #ffb21f); box-shadow: 0 4px 0 #b86a00; color: #3b1d00; font-family: var(--font-display); font-size: 15px; cursor: pointer; }
        button:disabled { cursor: default; }
        button:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 1px 0 #b86a00; }
        &.done { background: linear-gradient(90deg, #166534, #14532d); button { background: rgba(255, 255, 255, 0.2); box-shadow: none; color: #fff; } }
      }
      .rc-empty { margin: auto; font-size: 13px; font-weight: 700; color: rgba(255, 255, 255, 0.5); text-align: center; }
      .rc-err { margin: 0 12px; font-size: 12px; font-weight: 700; color: #fca5a5; }
      .rc-form { flex: none; display: flex; gap: 8px; padding: 0 12px 12px; }
      input {
        flex: 1;
        min-width: 0;
        height: 44px;
        padding: 0 14px;
        border-radius: 14px;
        border: 2px solid #2d3670;
        outline: none;
        font: inherit;
        font-size: 14px;
        font-weight: 700;
        color: #fff;
        background: #1b2250;
        &:focus { border-color: #4cc3ff; }
        &:disabled { opacity: 0.5; }
      }
      button[type='submit'] {
        flex: none;
        width: 48px;
        height: 46px;
        display: grid;
        place-items: center;
        border: none;
        border-radius: 14px;
        background: #4ade80;
        box-shadow: 0 4px 0 #15803d;
        cursor: pointer;
        svg { width: 22px; height: 22px; fill: #052e16; }
        &:disabled { opacity: 0.4; cursor: default; }
        &:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 1px 0 #15803d; }
      }
      @keyframes rc-pop { from { transform: scale(0.9); opacity: 0; } }
    `,
  ],
})
export class RoomChatComponent implements OnDestroy {
  readonly chat = inject(ChatService);
  readonly community = inject(CommunityService);
  private auth = inject(AuthService);
  readonly meId = computed(() => this.auth.user()?.id ?? 0);
  /** Alone in the room: the global chat is the useful one. */
  readonly tab = signal<'room' | 'global' | 'dm'>('room');
  private friends = inject(FriendsService);
  /** Private chat: the friend it is with (null: the friend list). */
  readonly dmWith = signal<number | null>(null);
  readonly friendList = computed(() => [...(this.friends.list()?.friends ?? [])].sort((a, b) => Number(b.online) - Number(a.online) || (this.chat.unread()[b.id] ?? 0) - (this.chat.unread()[a.id] ?? 0)));
  readonly dmFriend = computed(() => this.friendList().find((f) => f.id === this.dmWith()) ?? null);
  readonly dmLines = computed(() => (this.dmWith() === null ? [] : (this.chat.dms()[this.dmWith()!] ?? [])));
  readonly dmNew = computed(() => (this.tab() === 'dm' && this.dmWith() !== null ? 0 : this.chat.unreadTotal()));
  private picked = false;
  private seenGlobal = signal(0);
  private seenRoomCount = signal(0);
  readonly roomNew = computed(() => (this.tab() === 'room' ? 0 : Math.max(0, this.lines().length - this.seenRoomCount())));
  readonly globalNew = computed(() => (this.tab() === 'global' ? 0 : this.chat.visibleGlobal().filter((m) => m.id > this.seenGlobal() && m.userId !== this.meId()).length));
  readonly canWrite = computed(() => (this.tab() === 'dm' ? this.chat.connected() && this.dmWith() !== null : this.tab() === 'global' ? this.chat.connected() : this.enabled()));
  readonly lines = input<RoomChatLine[]>([]);
  readonly myPid = input<string>('');
  readonly enabled = input(true);
  /** Participant id → seat colour. */
  readonly colors = input<Partial<Record<string, string>>>({});
  readonly send = output<string>();
  /** The room can be posted to the global chat (private rooms): a share bar on that tab. */
  readonly shareable = input(false);
  readonly sharing = input(false);
  /** This room's code: its own card in the global chat says "Senin odan" instead of "Katıl". */
  readonly roomCode = input<string | null>(null);
  readonly share = output<void>();
  /** Posted recently: the card is on the list, the bar says so. */
  readonly shared = computed(() => !!this.roomCode() && this.chat.visibleGlobal().some((m) => m.room?.code === this.roomCode() && m.userId === this.meId()));
  private router = inject(Router);

  joinRoom(code: string, game: string): void {
    const go = () => this.router.navigate(['/arena'], { queryParams: { kind: 'private', game, code } });
    // On the arena screen already: leave it first so the room screen starts fresh.
    void this.router.navigateByUrl('/', { skipLocationChange: true }).then(go);
  }
  @ViewChild('list') list?: ElementRef<HTMLElement>;
  text = '';

  constructor() {
    this.chat.hold();
    // Until the player picks a tab: the room tab once someone else is in, else the global one.
    effect(
      () => {
        const on = this.enabled();
        if (!this.picked) this.tab.set(on ? 'room' : 'global');
      },
      { allowSignalWrites: true },
    );
    // What is on screen counts as read.
    effect(
      () => {
        const t = this.tab();
        if (t === 'room') this.seenRoomCount.set(this.lines().length);
        else this.seenGlobal.set(this.chat.visibleGlobal().at(-1)?.id ?? 0);
      },
      { allowSignalWrites: true },
    );
    // Keep the newest line in view.
    effect(() => {
      this.tab();
      this.lines();
      this.chat.visibleGlobal();
      this.dmLines();
      queueMicrotask(() => {
        const el = this.list?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    });
  }

  show(t: 'room' | 'global' | 'dm'): void {
    this.picked = true;
    this.tab.set(t);
    if (t === 'dm' && !this.friends.list()) this.friends.load();
    // Leaving the private tab: its messages stop counting as read.
    this.chat.openDm(t === 'dm' ? this.dmWith() : null);
  }

  pickFriend(id: number | null): void {
    this.dmWith.set(id);
    this.chat.openDm(id);
  }

  ngOnDestroy(): void {
    this.chat.openDm(null);
    this.chat.release();
  }

  async submit(e: Event): Promise<void> {
    e.preventDefault();
    const t = this.text.trim();
    if (!t || !this.canWrite()) return;
    if (this.tab() === 'global') {
      if (await this.chat.sendGlobal(t.slice(0, 200))) this.text = '';
      return;
    }
    if (this.tab() === 'dm') {
      const to = this.dmWith();
      if (to !== null && (await this.chat.sendDm(to, t.slice(0, 200)))) this.text = '';
      return;
    }
    this.send.emit(t.slice(0, 200));
    this.text = '';
  }
}

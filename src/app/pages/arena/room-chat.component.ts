import { Component, ElementRef, OnDestroy, ViewChild, computed, effect, inject, input, output, signal } from '@angular/core';
import { ChatService } from '../../core/chat/chat.service';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { FormsModule } from '@angular/forms';
import type { RoomChatLine } from '../../core/arena/arena-client.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';

/**
 * Small lobby chat for an online room, with a second tab for the global chat (rooms are
 * shared there, so the lobby can see who answers). The parent sends room lines.
 */
@Component({
  selector: 'app-room-chat',
  standalone: true,
  imports: [FormsModule, TranslatePipe, GameIconComponent],
  template: `
    <section class="rc">
      <div class="rc-tabs">
        <button type="button" [class.on]="tab() === 'room'" (click)="show('room')">
          <app-icon name="chat" /> {{ 'arena.chatRoom' | t }}
          @if (roomNew()) {<i class="rc-dot">{{ roomNew() }}</i>}
        </button>
        <button type="button" [class.on]="tab() === 'global'" (click)="show('global')">
          <app-icon name="friends" /> {{ 'chat.global' | t }}
          @if (globalNew()) {<i class="rc-dot">{{ globalNew() > 9 ? '9+' : globalNew() }}</i>}
        </button>
      </div>
      <div class="rc-list" #list>
        @if (tab() === 'room') {
          @for (l of lines(); track l.id) {
            <p class="rc-line" [class.mine]="l.pid === myPid()" [style.--c]="colors()[l.pid] ?? '#a5b4fc'">
              <b>{{ l.name }}</b><span>{{ l.text }}</span>
            </p>
          } @empty {
            <p class="rc-empty">{{ (enabled() ? 'arena.chatEmpty' : 'arena.chatAlone') | t }}</p>
          }
        } @else {
          @for (m of chat.visibleGlobal(); track m.id) {
            <p class="rc-line" [class.mine]="m.userId === meId()" style="--c: #7dd3fc">
              <b class="tap" (click)="community.openCard(m.userId, 'chat:' + m.text.slice(0, 50))">{{ m.name }}</b>
              @if (m.room; as rm) {
                <span class="rc-room"><app-icon [name]="rm.locked ? 'lock' : 'key'" /> {{ 'chat.roomCard' | t }} · <code>{{ rm.code }}</code> · {{ rm.players }}/{{ rm.maxPlayers }}</span>
              } @else {
                <span>{{ m.text }}</span>
              }
            </p>
          } @empty {
            <p class="rc-empty">{{ (chat.connected() ? 'chat.emptyGlobal' : 'chat.connecting') | t }}</p>
          }
        }
      </div>
      @if (tab() === 'global' && chat.error(); as e) {<p class="rc-err">{{ e }}</p>}
      <form class="rc-form" (submit)="submit($event)">
        <input
          [(ngModel)]="text"
          name="text"
          maxlength="200"
          autocomplete="off"
          [disabled]="!canWrite()"
          [placeholder]="(tab() === 'global' ? 'arena.chatGlobalPh' : 'arena.chatPlaceholder') | t"
        />
        <button type="submit" [disabled]="!canWrite() || !text.trim()" [title]="'arena.chatSend' | t">➤</button>
      </form>
    </section>
  `,
  styles: [
    `
      :host { display: flex; min-height: 0; }
      .rc {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px 12px;
        border-radius: 20px;
        border: 2px solid rgba(255, 255, 255, 0.1);
        border-bottom-width: 5px;
        background: linear-gradient(180deg, rgba(20, 22, 60, 0.85), rgba(14, 16, 44, 0.9));
      }
      .rc-tabs {
        display: flex; gap: 6px;
        button {
          flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 6px 8px; border-radius: 12px;
          border: 2px solid rgba(255, 255, 255, 0.1); border-bottom-width: 3px; background: rgba(255, 255, 255, 0.05);
          font: inherit; font-size: 12.5px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase; color: rgba(255, 255, 255, 0.65); cursor: pointer;
          app-icon { font-size: 18px; }
          &.on { color: #fff; background: rgba(124, 92, 255, 0.35); border-color: #8b7bff; }
        }
        .rc-dot { font-style: normal; min-width: 18px; padding: 0 5px; border-radius: 99px; font-size: 11px; line-height: 18px; color: #fff; background: #ef4444; }
      }
      .rc-room { display: inline-flex; align-items: center; gap: 4px; font-weight: 800; color: #fde68a; app-icon { font-size: 16px; } code { font-weight: 900; } }
      .rc-line .tap { cursor: pointer; }
      .rc-err { margin: 0; font-size: 12px; font-weight: 700; color: #fca5a5; }
      .rc-title {
        margin: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        font-weight: 900;
        letter-spacing: 1px;
        text-transform: uppercase;
        color: rgba(255, 255, 255, 0.75);
        app-icon { font-size: 20px; }
      }
      .rc-list {
        flex: 1;
        min-height: 54px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 3px;
        padding-right: 4px;
      }
      .rc-line {
        margin: 0;
        align-self: flex-start;
        max-width: 92%;
        padding: 4px 10px;
        border-radius: 12px 12px 12px 4px;
        font-size: 13.5px;
        line-height: 1.3;
        background: rgba(255, 255, 255, 0.07);
        overflow-wrap: anywhere;
        animation: rc-pop 0.22s ease-out;
        b { color: var(--c); font-weight: 900; margin-right: 6px; }
        &.mine { align-self: flex-end; border-radius: 12px 12px 4px 12px; background: rgba(124, 92, 255, 0.35); }
      }
      .rc-empty { margin: auto; font-size: 13px; font-weight: 700; color: rgba(255, 255, 255, 0.5); text-align: center; }
      .rc-form { display: flex; gap: 6px; }
      input {
        flex: 1;
        min-width: 0;
        padding: 8px 12px;
        border-radius: 12px;
        border: 2px solid rgba(255, 255, 255, 0.12);
        outline: none;
        font: inherit;
        font-size: 14px;
        font-weight: 700;
        color: #fff;
        background: rgba(0, 0, 0, 0.3);
        &:focus { border-color: #8b7bff; }
        &:disabled { opacity: 0.5; }
      }
      button {
        flex: none;
        width: 40px;
        border: none;
        border-radius: 12px;
        border-bottom: 3px solid #3b2fa8;
        font-size: 16px;
        color: #fff;
        background: linear-gradient(180deg, #8b7bff, #6246ea);
        cursor: pointer;
        &:disabled { opacity: 0.4; cursor: default; }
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
  readonly tab = signal<'room' | 'global'>('room');
  private picked = false;
  private seenGlobal = signal(0);
  private seenRoomCount = signal(0);
  readonly roomNew = computed(() => (this.tab() === 'room' ? 0 : Math.max(0, this.lines().length - this.seenRoomCount())));
  readonly globalNew = computed(() => (this.tab() === 'global' ? 0 : this.chat.visibleGlobal().filter((m) => m.id > this.seenGlobal() && m.userId !== this.meId()).length));
  readonly canWrite = computed(() => (this.tab() === 'global' ? this.chat.connected() : this.enabled()));
  readonly lines = input<RoomChatLine[]>([]);
  readonly myPid = input<string>('');
  readonly enabled = input(true);
  /** Participant id → seat colour. */
  readonly colors = input<Partial<Record<string, string>>>({});
  readonly send = output<string>();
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
      queueMicrotask(() => {
        const el = this.list?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    });
  }

  show(t: 'room' | 'global'): void {
    this.picked = true;
    this.tab.set(t);
  }

  ngOnDestroy(): void {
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
    this.send.emit(t.slice(0, 200));
    this.text = '';
  }
}

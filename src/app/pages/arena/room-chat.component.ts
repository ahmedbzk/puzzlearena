import { Component, ElementRef, ViewChild, effect, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { RoomChatLine } from '../../core/arena/arena-client.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';

/** Small lobby chat for an online room. The parent sends lines and handles the socket. */
@Component({
  selector: 'app-room-chat',
  standalone: true,
  imports: [FormsModule, TranslatePipe, GameIconComponent],
  template: `
    <section class="rc">
      <h3 class="rc-title"><app-icon name="chat" /> {{ 'arena.chat' | t }}</h3>
      <div class="rc-list" #list>
        @for (l of lines(); track l.id) {
          <p class="rc-line" [class.mine]="l.pid === myPid()" [style.--c]="colors()[l.pid] ?? '#a5b4fc'">
            <b>{{ l.name }}</b><span>{{ l.text }}</span>
          </p>
        } @empty {
          <p class="rc-empty">{{ (enabled() ? 'arena.chatEmpty' : 'arena.chatAlone') | t }}</p>
        }
      </div>
      <form class="rc-form" (submit)="submit($event)">
        <input
          [(ngModel)]="text"
          name="text"
          maxlength="200"
          autocomplete="off"
          [disabled]="!enabled()"
          [placeholder]="'arena.chatPlaceholder' | t"
        />
        <button type="submit" [disabled]="!enabled() || !text.trim()" [title]="'arena.chatSend' | t">➤</button>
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
export class RoomChatComponent {
  readonly lines = input<RoomChatLine[]>([]);
  readonly myPid = input<string>('');
  readonly enabled = input(true);
  /** Participant id → seat colour. */
  readonly colors = input<Partial<Record<string, string>>>({});
  readonly send = output<string>();
  @ViewChild('list') list?: ElementRef<HTMLElement>;
  text = '';

  constructor() {
    // Keep the newest line in view.
    effect(() => {
      this.lines();
      queueMicrotask(() => {
        const el = this.list?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    });
  }

  submit(e: Event): void {
    e.preventDefault();
    const t = this.text.trim();
    if (!t || !this.enabled()) return;
    this.send.emit(t.slice(0, 200));
    this.text = '';
  }
}

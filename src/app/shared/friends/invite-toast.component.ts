import { Component, inject } from '@angular/core';
import { FriendsService } from '../../core/services/friends.service';
import { FaceComponent } from '../faces/face.component';
import { GameIconComponent } from '../game-icon.component';
import { TranslatePipe } from '../../core/i18n/i18n.service';

/** "X invites you to their lobby" cards: slide in from the right edge (below the top-right HUD), on every screen. */
@Component({
  selector: 'app-invite-toast',
  standalone: true,
  imports: [GameIconComponent, FaceComponent, TranslatePipe],
  template: `
    <div class="stack">
      @for (inv of fs.invites(); track inv.fromId) {
        <div class="toast">
          <span class="av"><app-face [value]="inv.fromAvatar" /></span>
          <div class="txt"><b>{{ inv.fromName }}</b> {{ 'social.inviteText' | t }}<small><app-icon name="key" /> {{ inv.code }}</small></div>
          <button class="join" (click)="fs.join(inv)">{{ 'social.join' | t }}</button>
          <button class="no" (click)="fs.dismiss(inv)" [title]="'social.dismiss' | t">✕</button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .stack { position: fixed; right: 0; top: calc(var(--vh, 1vh) * 14); padding-right: 14px; z-index: 120; display: flex; flex-direction: column; gap: 10px; }
      .toast {
        display: flex; align-items: center; gap: 10px; width: min(380px, calc(calc(var(--vw) * 100) - 36px)); padding: 10px 10px 10px 12px;
        border-radius: 18px; color: #fff; background: linear-gradient(135deg, #2563eb, #7c3aed);
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5); animation: slide 0.45s cubic-bezier(0.2, 1.2, 0.4, 1);
      }
      .av { font-size: 30px; }
      .txt { flex: 1; font-size: 14px; line-height: 1.3; small { display: block; font-size: 12px; opacity: 0.8; } }
      button { border: none; border-radius: 12px; font-weight: 900; cursor: pointer; color: #fff; }
      .join { height: 38px; padding: 0 14px; background: linear-gradient(180deg, #4ade80, #16a34a); box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.2); }
      .no { width: 32px; height: 32px; background: rgba(255, 255, 255, 0.15); }
      @keyframes slide { from { opacity: 0.6; transform: translateX(calc(100% + 30px)); } }
    `,
  ],
})
export class InviteToastComponent {
  readonly fs = inject(FriendsService);
}

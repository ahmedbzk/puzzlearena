import { Component, signal } from '@angular/core';
import { EnergyPillComponent } from './energy/energy-pill.component';
import { SettingsModalComponent } from './modals/settings-modal.component';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { GameIconComponent } from './game-icon.component';

/**
 * Top-right HUD for full-screen lobbies (arena room, matchmaking queue) that have no
 * top bar: the energy counter and a settings button (music, sounds, language).
 */
@Component({
  selector: 'app-hud-corner',
  standalone: true,
  imports: [GameIconComponent, EnergyPillComponent, SettingsModalComponent, TranslatePipe],
  template: `
    <div class="corner">
      <app-energy-pill [big]="true" />
      <button class="gear" (click)="settings.set(true)" [title]="'arena.settingsTitle' | t"><app-icon name="gear" /></button>
    </div>
    @if (settings()) {
      <app-settings-modal (closed)="settings.set(false)" />
    }
  `,
  styles: [
    `
      :host {
        position: fixed;
        top: clamp(10px, calc(var(--vh) * 1.6), 18px);
        right: clamp(10px, calc(var(--vw) * 1.4), 22px);
        z-index: 45;
      }
      .corner { display: flex; align-items: center; gap: 10px; }
      .gear {
        width: 50px;
        height: 46px;
        border: none;
        border-radius: 14px;
        border-bottom: 5px solid rgba(0, 0, 0, 0.35);
        font-size: 22px;
        color: #fff;
        background: linear-gradient(135deg, #334155, #1e293b);
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
        cursor: pointer;
        transition: transform 0.12s, filter 0.15s, border-bottom-width 0.12s;
        &:hover { filter: brightness(1.15); transform: translateY(-2px) rotate(20deg); }
        &:active { transform: translateY(3px); border-bottom-width: 2px; }
      }
    `,
  ],
})
export class HudCornerComponent {
  readonly settings = signal(false);
}

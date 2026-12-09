import { Component, EventEmitter, HostListener, Input, OnDestroy, Output, inject, signal } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { SoundService } from '../core/services/sound.service';
import { SettingsModalComponent } from './modals/settings-modal.component';
import { IconsPipe } from './icons.pipe';
import { GameIconComponent } from './game-icon.component';

/**
 * Pause for matches against bots: a button next to the exit button and a full-screen
 * "Duraklatıldı" panel. The board is hidden behind it, so pausing can't be used to
 * study the puzzle. The page stops its own clock and bots while `paused` is set;
 * the music and game sounds stop with it.
 * Also the in-match settings button (sound, music, language), shown in every match.
 */
@Component({
  selector: 'app-match-pause',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, SettingsModalComponent, IconsPipe],
  template: `
    @if (enabled) {
      <button class="pause-btn" (click)="toggle.emit()" [title]="(paused ? 'arena.resumeTitle' : 'arena.pauseTitle') | t">
        {{ paused ? '▶' : '⏸' }}
      </button>
    }
    <button class="pause-btn gear" [class.alone]="!enabled" (click)="settings.set(true)" [title]="'social.settingsHint' | t"><app-icon name="gear" /></button>
    @if (paused) {
      <div class="veil">
        <div class="card">
          <div class="icon">⏸</div>
          <h2>{{ 'arena.paused' | t }}</h2>
          <p>{{ 'arena.pausedText' | t }}</p>
          <button class="resume" (click)="toggle.emit()"><span class="itx" [innerHTML]="'arena.resumeCaps' | t  | icons"></span></button>
          <button class="leave" (click)="settings.set(true)"><app-icon name="gear" /> {{ 'settings.title' | t }}</button>
          <button class="leave" (click)="exit.emit()">{{ 'arena.leaveMatch' | t }}</button>
          <small>{{ 'arena.spaceResume' | t }}</small>
        </div>
      </div>
    }
    @if (settings()) {
      <div class="settings-layer"><app-settings-modal (closed)="settings.set(false)" /></div>
    }
  `,
  styles: [
    `
      .pause-btn {
        position: absolute;
        top: 16px;
        left: 72px;
        z-index: 20;
        width: 48px;
        height: 48px;
        border: none;
        border-radius: 50%;
        font-size: 18px;
        font-weight: 900;
        color: #3f4a6b;
        background: linear-gradient(180deg, #ffffff, #c9d2e6);
        border-bottom: 4px solid #8c97b4;
        box-shadow: 0 8px 18px rgba(0, 0, 0, 0.4);
        cursor: pointer;
        &:hover { filter: brightness(1.05); }
        &:active { transform: translateY(2px); border-bottom-width: 1px; }
      }
      .gear { left: 128px; font-size: 20px; }
      .gear.alone { left: 72px; }
      /* Above the pause veil, so settings also open from the paused panel. */
      .settings-layer { position: relative; z-index: 100; }
      .veil {
        position: fixed;
        inset: 0;
        z-index: 90;
        display: grid;
        place-items: center;
        background: rgba(5, 8, 22, 0.78);
        backdrop-filter: blur(18px);
        animation: fade 0.18s ease-out;
      }
      .card {
        width: min(380px, calc(calc(var(--vw) * 100) - 32px));
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 28px 24px 20px;
        border-radius: 26px;
        text-align: center;
        color: #fff;
        background: linear-gradient(180deg, #2a4a9e, #1a2f70);
        box-shadow: 0 0 0 4px #0f1d4a, 0 30px 70px rgba(0, 0, 0, 0.6);
        animation: pop 0.25s cubic-bezier(0.2, 1.4, 0.4, 1);
      }
      .icon { font-size: 46px; animation: breathe 1.6s ease-in-out infinite; }
      h2 { margin: 0; font-size: 28px; font-weight: 900; letter-spacing: 0.5px; }
      p { margin: 0 0 6px; font-size: 14px; color: #c7d3f5; }
      button { width: 100%; border: none; cursor: pointer; font-weight: 900; color: #fff; }
      .resume {
        height: 56px;
        border-radius: 18px;
        font-size: 20px;
        background: linear-gradient(180deg, #a3e635, #22c55e 55%, #15803d);
        box-shadow: inset 0 -5px 0 rgba(0, 0, 0, 0.22), 0 10px 24px rgba(34, 197, 94, 0.4);
        &:active { transform: translateY(2px); }
      }
      .leave { height: 40px; border-radius: 13px; font-size: 14px; background: rgba(255, 255, 255, 0.12); }
      small { font-size: 11.5px; color: rgba(255, 255, 255, 0.5); }
      @keyframes fade { from { opacity: 0; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.88); } }
      @keyframes breathe { 50% { transform: scale(1.12); } }
    `,
  ],
})
export class MatchPauseComponent implements OnDestroy {
  private sound = inject(SoundService);
  readonly settings = signal(false);

  /** Show the pause button (only while the race is running). */
  @Input() enabled = false;
  @Input() set paused(value: boolean) {
    this.isPaused = value;
    this.sound.setPaused(value);
  }
  get paused(): boolean {
    return this.isPaused;
  }
  private isPaused = false;
  @Output() toggle = new EventEmitter<void>();
  @Output() exit = new EventEmitter<void>();

  ngOnDestroy(): void {
    this.sound.setPaused(false);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.code !== 'Space' || e.repeat || this.settings() || !(this.enabled || this.paused)) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    e.preventDefault();
    this.toggle.emit();
  }
}

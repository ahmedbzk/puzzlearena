import { Component, EventEmitter, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { I18nService, LANGUAGES, Lang, TranslatePipe } from '../../core/i18n/i18n.service';
import { AudioPrefs, SoundService } from '../../core/services/sound.service';
import { LangFlagComponent } from '../lang-flag.component';
import { MODAL_STYLES } from './modal.styles';

type Slider = { key: 'masterVolume' | 'sfxVolume' | 'uiVolume' | 'musicVolume'; label: string; hint: string; icon: string; preview: 'sfx' | 'ui' | 'music' };

/** Audio (master / game / interface volume, mute), language and full screen. Saved to the account. */
@Component({
  selector: 'app-settings-modal',
  standalone: true,
  imports: [TranslatePipe, LangFlagComponent],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 520px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()">✕</button>
        <h2 class="title">⚙️ {{ 'settings.title' | t }}</h2>
        <p class="subtitle">{{ 'settings.subtitle' | t }}</p>

        <h3>🌐 {{ 'settings.language' | t }}</h3>
        <div class="langs">
          @for (l of languages; track l.id) {
            <button [class.active]="i18n.lang() === l.id" [attr.aria-pressed]="i18n.lang() === l.id" [attr.lang]="l.id" (click)="setLanguage(l.id)">
              <app-lang-flag [lang]="l.id" />
              <span class="l-text">
                <strong>{{ l.label }}</strong>
                @if (l.english !== l.label) {
                  <small>{{ l.english }}</small>
                }
              </span>
              @if (i18n.lang() === l.id) {
                <span class="check">✓</span>
              }
            </button>
          }
        </div>
        <small class="hint">{{ 'settings.languageHint' | t }}</small>

        <h3>🔊 {{ 'settings.sound' | t }}</h3>
        @for (s of sliders; track s.key) {
          <div class="slider" [class.off]="sound.muted()">
            <span class="s-icon">{{ s.icon }}</span>
            <div class="s-body">
              <div class="s-top"><strong>{{ s.label | t }}</strong><b>{{ 'social.percent' | t: { n: sound.prefs()[s.key] } }}</b></div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                [value]="sound.prefs()[s.key]"
                (input)="set(s.key, $any($event.target).valueAsNumber)"
                (change)="sound.preview(s.preview)"
              />
              <small>{{ s.hint | t }}</small>
            </div>
          </div>
        }
        <div class="row">
          <span>🔇 {{ 'settings.mute' | t }}</span>
          <button class="toggle" [class.on]="sound.muted()" (click)="toggleMute()"><span></span></button>
        </div>

        <h3>🖥️ {{ 'settings.display' | t }}</h3>
        <div class="row">
          <span>{{ 'settings.fullscreen' | t }}</span>
          <button class="toggle" [class.on]="fullscreen()" (click)="toggleFullscreen()"><span></span></button>
        </div>

        <p class="saved">{{ (saving() ? 'settings.saving' : 'settings.saved') | t }}</p>
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      h3 { margin: 16px 0 10px; font-size: 15px; letter-spacing: 0.5px; }
      .langs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      .langs button {
        position: relative;
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 58px;
        padding: 9px 10px;
        border-radius: 14px;
        border: 2px solid rgba(255, 255, 255, 0.1);
        border-bottom-width: 4px;
        background: rgba(255, 255, 255, 0.06);
        text-align: left;
        transition: transform 0.12s, background 0.15s, border-color 0.15s;
        &:hover { background: rgba(255, 255, 255, 0.1); transform: translateY(-1px); }
        &.active { border-color: #fbbf24; background: rgba(251, 191, 36, 0.16); }
        app-lang-flag { width: 34px; }
        .l-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.15; }
        strong { font-size: 14px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        small { font-size: 11px; color: var(--text-dim); }
        .check {
          position: absolute;
          top: -8px;
          right: -6px;
          width: 20px;
          height: 20px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #fbbf24;
          color: #3b1d00;
          font-size: 12px;
          font-weight: 900;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
        }
      }
      @media (max-width: 480px) { .langs { grid-template-columns: 1fr 1fr; } }
      .hint { display: block; margin-top: 6px; font-size: 12px; color: var(--text-dim); }
      .slider {
        display: flex;
        gap: 12px;
        align-items: center;
        padding: 10px 14px;
        margin-bottom: 8px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.06);
        &.off { opacity: 0.45; }
      }
      .s-icon { font-size: 24px; }
      .s-body { flex: 1; }
      .s-top { display: flex; justify-content: space-between; b { color: #fde68a; } }
      small { font-size: 12px; color: var(--text-dim); }
      input[type='range'] { width: 100%; margin: 6px 0 2px; accent-color: #fbbf24; cursor: pointer; }
      .row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 12px 14px;
        margin-bottom: 8px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.06);
        font-weight: 700;
      }
      .toggle {
        position: relative;
        width: 56px;
        height: 30px;
        border: none;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.15);
        transition: background 0.2s;
        span {
          position: absolute;
          top: 3px;
          left: 3px;
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: #fff;
          transition: transform 0.2s;
        }
        &.on { background: #22c55e; span { transform: translateX(26px); } }
      }
      .saved { margin: 12px 0 0; text-align: center; font-size: 12px; color: var(--text-dim); }
    `,
  ],
})
export class SettingsModalComponent implements OnInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();

  private api = inject(ApiService);
  readonly sound = inject(SoundService);
  readonly i18n = inject(I18nService);
  readonly languages = LANGUAGES;

  readonly sliders: Slider[] = [
    { key: 'masterVolume', label: 'settings.master', hint: 'settings.masterHint', icon: '🔊', preview: 'sfx' },
    { key: 'sfxVolume', label: 'settings.sfx', hint: 'settings.sfxHint', icon: '🧩', preview: 'sfx' },
    { key: 'uiVolume', label: 'settings.ui', hint: 'settings.uiHint', icon: '🖱️', preview: 'ui' },
    { key: 'musicVolume', label: 'settings.music', hint: 'settings.musicHint', icon: '🎵', preview: 'music' },
  ];
  readonly fullscreen = signal(!!document.fullscreenElement);
  readonly saving = signal(false);
  private saveTimer?: ReturnType<typeof setTimeout>;
  private onFs = () => this.fullscreen.set(!!document.fullscreenElement);

  ngOnInit(): void {
    document.addEventListener('fullscreenchange', this.onFs);
  }

  ngOnDestroy(): void {
    document.removeEventListener('fullscreenchange', this.onFs);
    // Flush a pending save when the window closes mid-drag.
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.persist();
    }
  }

  setLanguage(lang: Lang): void {
    this.i18n.set(lang);
    this.queueSave();
  }

  set(key: Slider['key'], value: number): void {
    this.sound.update({ [key]: value } as Partial<AudioPrefs>);
    this.queueSave();
  }

  toggleMute(): void {
    this.sound.toggleMute();
    this.queueSave();
  }

  toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }

  /** Sliders fire continuously; save once the player stops moving them. */
  private queueSave(): void {
    this.saving.set(true);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persist(), 500);
  }

  private persist(): void {
    this.saveTimer = undefined;
    this.api.saveSettings({ ...this.sound.prefs(), language: this.i18n.lang() }).subscribe({
      next: () => this.saving.set(false),
      error: () => this.saving.set(false),
    });
  }
}

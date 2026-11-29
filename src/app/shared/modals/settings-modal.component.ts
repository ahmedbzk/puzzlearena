import { Component, EventEmitter, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { AudioPrefs, SoundService } from '../../core/services/sound.service';
import { MODAL_STYLES } from './modal.styles';

type Slider = { key: 'masterVolume' | 'sfxVolume' | 'uiVolume'; label: string; icon: string; hint: string; preview: 'sfx' | 'ui' };

/** Audio (master / game / interface volume, mute) and full screen. Saved to the account. */
@Component({
  selector: 'app-settings-modal',
  standalone: true,
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 500px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()">✕</button>
        <h2 class="title">⚙️ Ayarlar</h2>
        <p class="subtitle">Ayarların hesabına kaydedilir; hangi bilgisayardan girersen gir seninle gelir.</p>

        <h3>🔊 Ses</h3>
        @for (s of sliders; track s.key) {
          <div class="slider" [class.off]="sound.muted()">
            <span class="s-icon">{{ s.icon }}</span>
            <div class="s-body">
              <div class="s-top"><strong>{{ s.label }}</strong><b>%{{ sound.prefs()[s.key] }}</b></div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                [value]="sound.prefs()[s.key]"
                (input)="set(s.key, $any($event.target).valueAsNumber)"
                (change)="sound.preview(s.preview)"
              />
              <small>{{ s.hint }}</small>
            </div>
          </div>
        }
        <div class="row">
          <span>🔇 Tüm sesleri kapat</span>
          <button class="toggle" [class.on]="sound.muted()" (click)="toggleMute()"><span></span></button>
        </div>

        <h3>🖥️ Görüntü</h3>
        <div class="row">
          <span>Tam ekran</span>
          <button class="toggle" [class.on]="fullscreen()" (click)="toggleFullscreen()"><span></span></button>
        </div>

        <p class="saved">{{ saving() ? 'Kaydediliyor…' : '✓ Kaydedildi' }}</p>
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      h3 { margin: 16px 0 10px; font-size: 15px; letter-spacing: 0.5px; }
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
      input[type='range'] {
        width: 100%;
        margin: 6px 0 2px;
        accent-color: #fbbf24;
        cursor: pointer;
      }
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

  readonly sliders: Slider[] = [
    { key: 'masterVolume', label: 'Ana ses', icon: '🔊', hint: 'Oyundaki tüm seslerin genel seviyesi.', preview: 'sfx' },
    { key: 'sfxVolume', label: 'Oyun içi sesler', icon: '🧩', hint: 'Parça oturma, kart çevirme, geri sayım, zafer.', preview: 'sfx' },
    { key: 'uiVolume', label: 'Arayüz sesleri', icon: '🖱️', hint: 'Buton tıklamaları ve ekran geçişleri.', preview: 'ui' },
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
    this.api.saveSettings(this.sound.prefs()).subscribe({
      next: () => this.saving.set(false),
      error: () => this.saving.set(false),
    });
  }
}

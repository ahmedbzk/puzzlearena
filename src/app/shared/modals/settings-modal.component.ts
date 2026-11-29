import { Component, EventEmitter, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, errorMessage } from '../../core/api/api.service';
import { SoundService } from '../../core/services/sound.service';
import { MODAL_STYLES } from './modal.styles';

/** Sound, full screen and password change. */
@Component({
  selector: 'app-settings-modal',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 480px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()">✕</button>
        <h2 class="title">⚙️ Ayarlar</h2>
        <p class="subtitle">Oyun tercihlerin bu bilgisayarda saklanır.</p>

        <div class="row">
          <span>🔊 Ses efektleri</span>
          <button class="toggle" [class.on]="!sound.muted()" (click)="sound.toggleMute()">
            <span></span>
          </button>
        </div>
        <div class="row">
          <span>🖥️ Tam ekran</span>
          <button class="toggle" [class.on]="fullscreen()" (click)="toggleFullscreen()">
            <span></span>
          </button>
        </div>

        <h3>🔑 Şifre değiştir</h3>
        <form (ngSubmit)="changePassword()" #f="ngForm">
          <input name="current" type="password" placeholder="Mevcut şifre" [(ngModel)]="current" required autocomplete="current-password" />
          <input name="next" type="password" placeholder="Yeni şifre (en az 6 karakter)" [(ngModel)]="next" required minlength="6" autocomplete="new-password" />
          <button class="chunky gold" type="submit" [disabled]="busy() || f.invalid">{{ busy() ? 'Kaydediliyor…' : 'Şifreyi Değiştir' }}</button>
        </form>
        @if (done()) {
          <p class="ok">✓ Şifren değiştirildi.</p>
        }
        @if (error(); as e) {
          <p class="error">{{ e }}</p>
        }
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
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
      h3 { margin: 18px 0 10px; font-size: 16px; }
      form { display: grid; gap: 10px; }
      input {
        font: inherit;
        color: var(--text);
        padding: 12px 14px;
        border-radius: 12px;
        border: 1px solid rgba(255, 255, 255, 0.15);
        background: rgba(0, 0, 0, 0.25);
        outline: none;
        user-select: text;
        &:focus { border-color: var(--accent-2); }
      }
      button.chunky { padding: 12px; font-size: 16px; }
      .ok { margin: 10px 0 0; text-align: center; color: #86efac; font-weight: 700; }
    `,
  ],
})
export class SettingsModalComponent implements OnInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();

  private api = inject(ApiService);
  readonly sound = inject(SoundService);

  readonly fullscreen = signal(!!document.fullscreenElement);
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  current = '';
  next = '';

  private onFs = () => this.fullscreen.set(!!document.fullscreenElement);

  ngOnInit(): void {
    document.addEventListener('fullscreenchange', this.onFs);
  }

  ngOnDestroy(): void {
    document.removeEventListener('fullscreenchange', this.onFs);
  }

  toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => this.error.set('Tam ekran bu tarayıcıda açılamadı.'));
  }

  changePassword(): void {
    this.busy.set(true);
    this.error.set(null);
    this.done.set(false);
    this.api.changePassword(this.current, this.next).subscribe({
      next: () => {
        this.done.set(true);
        this.current = '';
        this.next = '';
        this.busy.set(false);
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }
}

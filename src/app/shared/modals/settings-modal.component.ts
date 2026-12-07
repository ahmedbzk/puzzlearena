import { Component, EventEmitter, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { I18nService, Lang, TranslatePipe, availableLanguages } from '../../core/i18n/i18n.service';
import { AudioPrefs, SoundService } from '../../core/services/sound.service';
import { LangFlagComponent } from '../lang-flag.component';
import { MODAL_STYLES } from './modal.styles';
import { GameIconComponent } from '../game-icon.component';
import { errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { AvatarComponent } from '../avatar.component';

type Slider = { key: 'masterVolume' | 'sfxVolume' | 'uiVolume' | 'musicVolume'; label: string; hint: string; icon: string; preview: 'sfx' | 'ui' | 'music' };

/** Audio (master / game / interface volume, mute), language and full screen. Saved to the account. */
@Component({
  selector: 'app-settings-modal',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, LangFlagComponent, AvatarComponent],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 520px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h2 class="title"><app-icon name="gear" /> {{ 'settings.title' | t }}</h2>

        <h3><app-icon name="flag-world" /> {{ 'settings.language' | t }}</h3>
        <div class="langs">
          @for (l of languages(); track l.id) {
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

        <h3><app-icon name="snd-master" /> {{ 'settings.sound' | t }}</h3>
        @for (s of sliders; track s.key) {
          <div class="slider" [class.off]="sound.muted()">
            <span class="s-icon"><app-icon [name]="s.icon" /></span>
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
          <span class="r-label"><span class="r-icon"><app-icon name="snd-mute" /></span> {{ 'settings.mute' | t }}</span>
          <button class="toggle" [class.on]="sound.muted()" (click)="toggleMute()"><span></span></button>
        </div>

        <h3><app-icon name="disp-monitor" /> {{ 'settings.display' | t }}</h3>
        <div class="row">
          <span class="r-label"><span class="r-icon"><app-icon [name]="fullscreen() ? 'disp-window' : 'disp-full'" /></span> {{ 'settings.fullscreen' | t }}</span>
          <button class="toggle" [class.on]="fullscreen()" (click)="toggleFullscreen()"><span></span></button>
        </div>

        <h3><app-icon name="key" /> {{ 'comm.account' | t }}</h3>
        <div class="acc">
          <button class="row acc-head" (click)="toggle('password')">
            <span>{{ 'comm.changePassword' | t }}</span><span class="chev">{{ section() === 'password' ? '▾' : '▸' }}</span>
          </button>
          @if (section() === 'password') {
            <form class="acc-form" (submit)="$event.preventDefault(); savePassword()">
              <input type="password" [value]="current()" (input)="current.set($any($event.target).value)" [placeholder]="'comm.currentPassword' | t" autocomplete="current-password" />
              <input type="password" [value]="next()" (input)="next.set($any($event.target).value)" [placeholder]="'comm.newPassword' | t" autocomplete="new-password" minlength="6" />
              <button class="chunky green" [disabled]="busy() || !current() || next().length < 6">{{ 'comm.save' | t }}</button>
            </form>
          }

          <button class="row acc-head" (click)="toggle('code')">
            <span>{{ 'comm.recovery' | t }} <small class="state" [class.ok]="auth.user()?.hasRecovery">{{ (auth.user()?.hasRecovery ? 'comm.recoveryOn' : 'comm.recoveryOff') | t }}</small></span>
            <span class="chev">{{ section() === 'code' ? '▾' : '▸' }}</span>
          </button>
          @if (section() === 'code') {
            <p class="acc-hint">{{ 'comm.recoveryHint' | t }}</p>
            <form class="acc-form" (submit)="$event.preventDefault(); makeCode()">
              <input type="password" [value]="current()" (input)="current.set($any($event.target).value)" [placeholder]="'comm.currentPassword' | t" autocomplete="current-password" />
              <button class="chunky gold" [disabled]="busy() || !current()">{{ 'comm.recoveryNew' | t }}</button>
            </form>
          }

          <button class="row acc-head" (click)="toggle('blocked')">
            <span>{{ 'comm.blockedList' | t: { n: community.blocked().length } }}</span><span class="chev">{{ section() === 'blocked' ? '▾' : '▸' }}</span>
          </button>
          @if (section() === 'blocked') {
            <ul class="blocked">
              @for (b of community.blocked(); track b.id) {
                <li><app-avatar [emoji]="b.avatar" [size]="32" /><b>{{ b.username }}</b><button class="mini" (click)="unblock(b.id)">{{ 'comm.unblock' | t }}</button></li>
              } @empty {
                <li class="empty">{{ 'comm.blockedNone' | t }}</li>
              }
            </ul>
          }
          @if (accMsg(); as m) {
            <p class="acc-ok">✓ {{ m | t }}</p>
          }
          @if (accError(); as e) {
            <p class="error">{{ e }}</p>
          }
        </div>

      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      h3 { display: flex; align-items: center; gap: 8px; margin: 18px 0 10px; font-size: 15px; letter-spacing: 0.5px; app-icon { font-size: 22px; vertical-align: 0; } }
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
        app-lang-flag { width: 40px; }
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
      .s-icon, .r-icon { display: grid; place-items: center; flex-shrink: 0; font-size: 34px; line-height: 0; app-icon { vertical-align: 0; } }
      .r-icon { font-size: 26px; }
      .r-label { display: flex; align-items: center; gap: 12px; }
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
      .acc-head { width: 100%; border: none; color: #fff; font: inherit; font-weight: 800; cursor: pointer; text-align: left; }
      .acc-head:hover { background: rgba(255, 255, 255, 0.1); }
      .chev { color: var(--text-dim); }
      .state { margin-left: 6px; padding: 2px 8px; border-radius: 99px; font-size: 11px; color: #fecaca; background: rgba(239, 68, 68, 0.25); &.ok { color: #bbf7d0; background: rgba(34, 197, 94, 0.25); } }
      .acc-form { display: flex; flex-wrap: wrap; gap: 8px; margin: -2px 0 10px; }
      .acc-form input { flex: 1 1 160px; height: 42px; padding: 0 12px; border-radius: 12px; border: 2px solid rgba(255, 255, 255, 0.12); background: rgba(0, 0, 0, 0.3); color: #fff; font: inherit; }
      .acc-form button { padding: 0 16px; height: 42px; color: #fff; cursor: pointer; }
      .acc-form .gold { color: #3b1d00; }
      .acc-hint { margin: -2px 0 8px; font-size: 13px; line-height: 1.5; color: var(--text-dim); }
      .acc-ok { margin: 6px 0 0; text-align: center; color: #86efac; font-weight: 800; }
      .blocked { list-style: none; margin: -2px 0 10px; padding: 0; display: grid; gap: 6px; }
      .blocked li { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 12px; background: rgba(255, 255, 255, 0.05); b { flex: 1; } }
      .blocked li.empty { justify-content: center; color: var(--text-dim); font-size: 13px; }
      .mini { height: 30px; padding: 0 12px; border: none; border-radius: 10px; font-weight: 900; font-size: 12px; color: #fff; background: rgba(255, 255, 255, 0.14); cursor: pointer; }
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
    `,
  ],
})
export class SettingsModalComponent implements OnInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();

  private api = inject(ApiService);
  readonly sound = inject(SoundService);
  readonly i18n = inject(I18nService);
  /** Built-in languages plus those added in the admin panel. */
  readonly languages = availableLanguages;

  readonly sliders: Slider[] = [
    { key: 'masterVolume', label: 'settings.master', hint: 'settings.masterHint', icon: 'snd-master', preview: 'sfx' },
    { key: 'sfxVolume', label: 'settings.sfx', hint: 'settings.sfxHint', icon: 'snd-game', preview: 'sfx' },
    { key: 'uiVolume', label: 'settings.ui', hint: 'settings.uiHint', icon: 'snd-ui', preview: 'ui' },
    { key: 'musicVolume', label: 'settings.music', hint: 'settings.musicHint', icon: 'snd-music', preview: 'music' },
  ];
  readonly fullscreen = signal(!!document.fullscreenElement);
  private saveTimer?: ReturnType<typeof setTimeout>;
  readonly auth = inject(AuthService);
  readonly community = inject(CommunityService);
  readonly section = signal<'password' | 'code' | 'blocked' | null>(null);
  readonly current = signal('');
  readonly next = signal('');
  readonly busy = signal(false);
  readonly accMsg = signal<string | null>(null);
  readonly accError = signal<string | null>(null);

  toggle(s: 'password' | 'code' | 'blocked'): void {
    this.section.set(this.section() === s ? null : s);
    this.current.set('');
    this.next.set('');
    this.accMsg.set(null);
    this.accError.set(null);
  }

  savePassword(): void {
    this.runAcc(this.community.changePassword(this.current(), this.next()), () => this.accMsg.set('comm.passwordChanged'));
  }

  makeCode(): void {
    this.runAcc(this.community.newRecoveryCode(this.current()), (r) => {
      this.auth.recoveryCode.set((r as { recoveryCode: string }).recoveryCode);
      const u = this.auth.user();
      if (u) this.auth.setUser({ ...u, hasRecovery: true });
    });
  }

  unblock(id: number): void {
    this.community.unblock(id).subscribe({ error: (e) => this.accError.set(errorMessage(e)) });
  }

  private runAcc(req: { subscribe: (o: { next: (r: unknown) => void; error: (e: unknown) => void }) => unknown }, done: (r: unknown) => void): void {
    this.busy.set(true);
    this.accMsg.set(null);
    this.accError.set(null);
    req.subscribe({
      next: (r) => {
        this.busy.set(false);
        this.section.set(null);
        this.current.set('');
        this.next.set('');
        done(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.accError.set(errorMessage(e));
      },
    });
  }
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
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persist(), 500);
  }

  private persist(): void {
    this.saveTimer = undefined;
    this.api.saveSettings({ ...this.sound.prefs(), language: this.i18n.lang() }).subscribe({ error: () => undefined });
  }
}

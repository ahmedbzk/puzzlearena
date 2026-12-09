import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService, ShopItem, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { AvatarComponent } from '../avatar.component';
import { GameIconComponent } from '../game-icon.component';

/**
 * After signing in a returning player is greeted by the loading screen. A brand-new player gets the
 * welcome screen and must pick an avatar (and frame) before playing.
 */
@Component({
  selector: 'app-welcome',
  standalone: true,
  imports: [TranslatePipe, AvatarComponent, GameIconComponent],
  template: `
    @if (auth.user(); as u) {
      @if (needsPick()) {
        <div class="screen pick">
          <div class="box">
            <h1>{{ 'welcome.newTitle' | t: { name: u.username } }}</h1>
            <p class="sub">{{ 'welcome.newSub' | t }}</p>
            <div class="preview">
              <app-avatar [emoji]="avatar()?.value ?? u.avatar" [frame]="frame()?.value ?? null" [size]="150" />
            </div>
            <h3><app-icon name="crown" /> {{ 'welcome.avatar' | t }}</h3>
            <div class="grid avatars">
              @for (a of avatars(); track a.id) {
                <button [class.on]="avatar()?.id === a.id" (click)="avatar.set(a)" [title]="a.name"><app-avatar [emoji]="a.value" [size]="74" /></button>
              }
            </div>
            @if (frames().length > 1) {
              <h3><app-icon name="shieldlevel" /> {{ 'welcome.frame' | t }}</h3>
              <div class="grid frames">
                @for (f of frames(); track f.id) {
                  <button [class.on]="frame()?.id === f.id" (click)="frame.set(f)" [title]="f.name"><app-avatar [emoji]="avatar()?.value ?? u.avatar" [frame]="f.value" [size]="74" /></button>
                }
              </div>
            }
            @if (error(); as e) {
              <p class="error">{{ e }}</p>
            }
            <button class="go" [disabled]="!avatar() || busy()" (click)="finish()">{{ 'welcome.start' | t }}</button>
            <p class="later">{{ 'welcome.later' | t }}</p>
          </div>
        </div>
      }
    }
  `,
  styles: [
    `
      .screen { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 16px; }
      .pick { background: rgba(4, 6, 18, 0.94); overflow-y: auto; }
      .box { width: min(760px, 100%); max-height: calc(calc(var(--vh) * 100) - 32px); overflow-y: auto; padding: 26px; border-radius: 28px; background: linear-gradient(180deg, #1f2560, #11143a); border: 2px solid rgba(255, 255, 255, 0.12); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6); text-align: center; animation: pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1); }
      .box h1 { margin: 0; font-size: clamp(24px, calc(var(--vw) * 4), 36px); font-weight: 900; color: #fff7d1; -webkit-text-stroke: 5px #3b1d6e; paint-order: stroke fill; }
      .sub { margin: 6px 0 12px; color: var(--text-dim); }
      .preview { display: grid; place-items: center; margin: 4px 0 8px; }
      h3 { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 14px 0 8px; font-size: 16px; app-icon { font-size: 22px; } }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 10px; }
      .grid button { display: grid; place-items: center; padding: 8px 0; border-radius: 18px; border: 3px solid transparent; background: rgba(255, 255, 255, 0.06); cursor: pointer; transition: transform 0.12s, background 0.15s; }
      .grid button:hover { transform: translateY(-2px); background: rgba(255, 255, 255, 0.1); }
      .grid button.on { border-color: #fbbf24; background: rgba(251, 191, 36, 0.16); box-shadow: 0 0 18px rgba(251, 191, 36, 0.35); }
      .go { position: sticky; bottom: 0; z-index: 1; box-shadow: 0 -10px 24px rgba(17, 20, 58, 0.9); margin-top: 18px; min-width: 260px; height: 58px; border: none; border-radius: 18px; border-bottom: 6px solid #8a4300; font-size: 22px; font-weight: 900; color: #fff7d1; -webkit-text-stroke: 4px #8a4300; paint-order: stroke fill; background: linear-gradient(180deg, #ffe066, #fbbf24 55%, #f59e0b); cursor: pointer; }
      .go:disabled { opacity: 0.5; cursor: not-allowed; }
      .later { margin: 10px 0 0; font-size: 12px; color: var(--text-dim); }
      .error { color: #fda4af; }
      @keyframes pop { from { opacity: 0; transform: scale(0.8); } }
    `,
  ],
})
export class WelcomeComponent {
  readonly auth = inject(AuthService);
  private api = inject(ApiService);

  private items = signal<ShopItem[]>([]);
  readonly avatar = signal<ShopItem | null>(null);
  readonly frame = signal<ShopItem | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly needsPick = computed(() => this.auth.user()?.onboarded === false);
  /** Free avatars plus anything the player already owns. */
  readonly avatars = computed(() => this.items().filter((i) => i.type === 'avatar' && (i.owned || (i.price === 0 && i.gemPrice === null))));
  readonly frames = computed(() => this.items().filter((i) => i.type === 'frame' && (i.owned || (i.price === 0 && i.gemPrice === null))));
  constructor() {
    // A returning player is greeted by the loading screen (SplashComponent); a brand-new one picks a look here.
    effect(
      () => {
        const show = this.auth.welcome();
        const u = this.auth.user();
        untracked(() => {
          if (!show || !u || u.onboarded !== false) return;
          this.auth.welcome.set(false);
          sessionStorage.setItem('pa.welcomed', '1');
          this.loadItems();
        });
      },
      { allowSignalWrites: true },
    );
    // A player who signed up earlier but closed the tab before picking: still asked.
    effect(
      () => {
        if (this.needsPick() && !this.items().length) untracked(() => this.loadItems());
      },
      { allowSignalWrites: true },
    );
  }

  private loading = false;
  private loadItems(): void {
    if (this.loading) return;
    this.loading = true;
    this.api.shop().subscribe({
      next: (items) => {
        this.items.set(items);
        const u = this.auth.user();
        this.avatar.set(this.avatars().find((a) => a.value === u?.avatar) ?? this.avatars()[0] ?? null);
        this.frame.set(this.frames().find((f) => f.equipped) ?? this.frames()[0] ?? null);
        this.loading = false;
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.loading = false;
      },
    });
  }

  async finish(): Promise<void> {
    const a = this.avatar();
    if (!a) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const u = this.auth.user();
      if (u?.avatar !== a.value) await firstValueFrom(this.api.equip(a.id));
      const f = this.frame();
      if (f && !f.equipped) await firstValueFrom(this.api.equip(f.id));
      this.auth.setUser(await firstValueFrom(this.api.onboarded()));
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}

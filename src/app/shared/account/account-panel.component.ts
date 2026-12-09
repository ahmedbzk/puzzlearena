import { Component, computed, inject, signal } from '@angular/core';
import { ApiService, UserProfile, errorMessage } from '../../core/api/api.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { GameIconComponent } from '../game-icon.component';

type Section = 'email' | 'password' | null;
type Req = { subscribe: (o: { next: (r: unknown) => void; error: (e: unknown) => void }) => unknown };

/**
 * Account settings on the profile page: add / change / confirm the e-mail (never required,
 * only reminded) and change the password.
 */
@Component({
  selector: 'app-account-panel',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe],
  template: `
    @if (auth.user(); as u) {
      <!-- E-mail -->
      <div class="card" [class.open]="section() === 'email'">
        <button class="head" (click)="toggle('email')">
          <span class="h-ico"><app-icon name="announce" /></span>
          <span class="h-txt">
            <b>{{ 'acc.email' | t }}</b>
            <small>{{ u.email || ('acc.emailNone' | t) }}</small>
          </span>
          @if (!u.email) {
            <span class="state">{{ 'acc.emailNone' | t }}</span>
          } @else if (u.emailVerified) {
            <span class="state ok">✓ {{ 'acc.emailOk' | t }}</span>
          } @else {
            <span class="state">{{ 'acc.emailUnverified' | t }}</span>
          }
          <span class="chev">{{ section() === 'email' ? '▾' : '▸' }}</span>
        </button>
        @if (section() === 'email') {
          <div class="body">
            @if (u.email && !u.emailVerified) {
              <p class="hint warn"><app-icon name="bell" /> {{ 'acc.verifyHint' | t }}</p>
              <form class="form" (submit)="$event.preventDefault(); verifyEmail()">
                <input class="code" inputmode="numeric" maxlength="6" placeholder="••••••" [value]="code()" pattern="[0-9]*" (input)="onCode($any($event.target))" autocomplete="one-time-code" />
                <button class="btn green" [disabled]="busy() || !validCode()">{{ 'acc.verify' | t }}</button>
                <button type="button" class="btn ghost" [disabled]="busy()" (click)="resendCode()">{{ 'auth.resend' | t }}</button>
              </form>
            }
            <form class="form" (submit)="$event.preventDefault(); saveEmail()">
              <input type="email" [value]="newEmail()" (input)="newEmail.set($any($event.target).value)" [placeholder]="(u.email ? 'acc.newEmail' : 'auth.email') | t" autocomplete="email" />
              @if (u.hasPassword !== false) {
                <input type="password" [value]="current()" (input)="current.set($any($event.target).value)" [placeholder]="'comm.currentPassword' | t" autocomplete="current-password" />
              }
              <button class="btn gold" [disabled]="busy() || !validEmail() || (u.hasPassword !== false && !current())">{{ (u.email ? 'acc.changeEmail' : 'acc.addEmail') | t }}</button>
            </form>
            @if (msg(); as m) {
              <p class="ok">✓ {{ m | t }}</p>
            }
            @if (error(); as e) {
              <p class="err">{{ e }}</p>
            }
          </div>
        }
      </div>

      <!-- Password -->
      @if (u.hasPassword !== false) {
        <div class="card" [class.open]="section() === 'password'">
          <button class="head" (click)="toggle('password')">
            <span class="h-ico"><app-icon name="forgot" /></span>
            <span class="h-txt"><b>{{ 'comm.changePassword' | t }}</b><small>••••••••</small></span>
            <span class="chev">{{ section() === 'password' ? '▾' : '▸' }}</span>
          </button>
          @if (section() === 'password') {
            <div class="body">
              <form class="form col" (submit)="$event.preventDefault(); savePassword()">
                <input type="password" [value]="current()" (input)="current.set($any($event.target).value)" [placeholder]="'comm.currentPassword' | t" autocomplete="current-password" />
                <input type="password" [value]="next()" (input)="next.set($any($event.target).value)" [placeholder]="'comm.newPassword' | t" autocomplete="new-password" />
                <input type="password" [value]="next2()" (input)="next2.set($any($event.target).value)" [placeholder]="'auth.password2' | t" autocomplete="new-password" />
                @if (passwordError(); as pe) {
                  @if (next() || next2()) {
                    <small class="bad">{{ pe | t }}</small>
                  }
                }
                <button class="btn green" [disabled]="busy() || !!passwordError()">{{ 'comm.save' | t }}</button>
              </form>
              @if (msg(); as m) {
                <p class="ok">✓ {{ m | t }}</p>
              }
              @if (error(); as e) {
                <p class="err">{{ e }}</p>
              }
            </div>
          }
        </div>
      }

      <!-- Feedback sits in the open section; this is for anything else. -->
      @if (section() !== 'email' && section() !== 'password') {
        @if (msg(); as m) {
          <p class="ok">✓ {{ m | t }}</p>
        }
        @if (error(); as e) {
          <p class="err">{{ e }}</p>
        }
      }
    }
  `,
  styles: [
    `
      :host { display: grid; gap: 12px; }
      .card {
        border-radius: 18px;
        border: 2px solid rgba(255, 255, 255, 0.1);
        border-bottom-width: 5px;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.08), rgba(255, 255, 255, 0.03));
        overflow: hidden;
        transition: border-color 0.15s;
      }
      .card.open { border-color: rgba(251, 191, 36, 0.5); }
      .head {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px 16px;
        border: none;
        background: none;
        color: #fff;
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .head:hover { background: rgba(255, 255, 255, 0.05); }
      .h-ico { font-size: 40px; line-height: 0; flex-shrink: 0; app-icon { vertical-align: 0; } }
      .h-txt { flex: 1; min-width: 0; display: grid; gap: 2px; }
      .h-txt b { font-size: 17px; font-weight: 900; }
      .h-txt small { color: var(--text-dim); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .state { flex-shrink: 0; padding: 3px 10px; border-radius: 99px; font-size: 12px; font-weight: 800; color: #fecaca; background: rgba(239, 68, 68, 0.25); }
      .state.ok { color: #bbf7d0; background: rgba(34, 197, 94, 0.25); }
      .chev { color: var(--text-dim); flex-shrink: 0; }
      .body { padding: 0 16px 16px; display: grid; gap: 10px; }
      .hint { margin: 0; font-size: 13px; line-height: 1.5; }
      .hint.warn { display: flex; align-items: center; gap: 8px; color: #fde68a; app-icon { font-size: 22px; } }
      .form { display: flex; flex-wrap: wrap; gap: 8px; }
      .form.col { flex-direction: column; }
      input {
        flex: 1 1 180px;
        height: 46px;
        padding: 0 14px;
        border-radius: 14px;
        border: 2px solid rgba(255, 255, 255, 0.12);
        background: rgba(0, 0, 0, 0.3);
        color: #fff;
        font: inherit;
      }
      input:focus { outline: none; border-color: #fbbf24; }
      input.code { flex: 0 1 170px; text-align: center; font-size: 20px; font-weight: 900; letter-spacing: 6px; }
      .form.col input, .form.col .btn { flex: none; width: 100%; }
      .btn {
        height: 46px;
        padding: 0 20px;
        border: none;
        border-radius: 14px;
        font: inherit;
        font-weight: 900;
        cursor: pointer;
        transition: transform 0.1s, filter 0.15s;
      }
      .btn:hover:not(:disabled) { filter: brightness(1.08); transform: translateY(-1px); }
      .btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .btn.green { color: #fff; background: linear-gradient(180deg, #4ade80, #16a34a); border-bottom: 4px solid #166534; }
      .btn.gold { color: #3b1d00; background: linear-gradient(180deg, #ffe066, #f59e0b); border-bottom: 4px solid #8a4300; }
      .btn.ghost { color: #fff; background: rgba(255, 255, 255, 0.12); }
      .bad { color: #fda4af; font-weight: 700; font-size: 12px; }
      .ok { margin: 0; text-align: center; color: #86efac; font-weight: 800; }
      .err { margin: 0; text-align: center; color: #fda4af; font-weight: 700; }
    `,
  ],
})
export class AccountPanelComponent {
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  private community = inject(CommunityService);

  readonly section = signal<Section>(null);
  readonly current = signal('');
  readonly next = signal('');
  readonly next2 = signal('');
  readonly newEmail = signal('');
  readonly code = signal('');
  readonly busy = signal(false);
  /** The code is digits only: anything else is dropped as it is typed or pasted. */
  onCode(input: HTMLInputElement): void {
    const digits = input.value.replace(/D/g, '').slice(0, 6);
    if (input.value !== digits) input.value = digits;
    this.code.set(digits);
  }

  readonly msg = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly validCode = computed(() => /^\d{6}$/.test(this.code().trim()));
  readonly validEmail = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(this.newEmail().trim()));
  /** Same rules as sign-up: 6-72 characters, typed twice, not the old one. */
  readonly passwordError = computed(() => {
    if (!this.current()) return 'auth.v.currentRequired';
    if (this.next().length < 6) return 'auth.v.passLength';
    if (this.next().length > 72) return 'auth.v.passLong';
    if (this.next() !== this.next2()) return 'auth.v.passMatch';
    if (this.next() === this.current()) return 'auth.v.passSame';
    return null;
  });

  constructor() {
    // An unconfirmed e-mail opens straight to the code box.
    const u = this.auth.user();
    if (u && !u.emailVerified) this.section.set('email');
  }

  toggle(s: Section): void {
    this.section.set(this.section() === s ? null : s);
    this.reset();
    this.msg.set(null);
    this.error.set(null);
  }

  savePassword(): void {
    this.run(this.community.changePassword(this.current(), this.next()), () => this.msg.set('comm.passwordChanged'));
  }

  saveEmail(): void {
    this.run(this.api.setEmail(this.newEmail().trim(), this.current() || undefined), (u) => {
      this.auth.setUser(u as UserProfile);
      this.msg.set('acc.emailSent');
      this.section.set('email');
    });
  }

  verifyEmail(): void {
    this.run(this.api.verifyEmail(this.code().trim()), (u) => {
      this.auth.setUser(u as UserProfile);
      this.msg.set('acc.emailVerified');
    });
  }

  resendCode(): void {
    this.run(this.api.emailCode(), () => {
      this.msg.set('acc.emailSent');
      this.section.set('email');
    });
  }

  private reset(): void {
    this.current.set('');
    this.next.set('');
    this.next2.set('');
    this.newEmail.set('');
    this.code.set('');
  }

  private run(req: Req, done: (r: unknown) => void): void {
    this.busy.set(true);
    this.msg.set(null);
    this.error.set(null);
    req.subscribe({
      next: (r) => {
        this.busy.set(false);
        this.section.set(null);
        this.reset();
        done(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

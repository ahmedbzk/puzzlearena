import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, AuthProviders, errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { SplashService } from '../../shared/splash/splash.service';
import { keyboardOpen } from '../../core/viewport';
import { GAMES } from '../../core/games';

/** Same rules as the server (RegisterDto): checked while typing, so mistakes show at once. */
const USERNAME_RE = /^[a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]{3,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

declare global {
  interface Window {
    google?: { accounts: { id: { initialize(o: object): void; renderButton(el: HTMLElement, o: object): void } } };
    FB?: { init(o: object): void; login(cb: (r: { authResponse?: { accessToken: string } }) => void, o: object): void };
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('script'));
    document.head.appendChild(s);
  });
}

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [GameIconComponent, FormsModule, TranslatePipe],
  templateUrl: './auth.component.html',
  styleUrl: './auth.component.scss',
})
export class AuthComponent implements OnInit {
  readonly auth = inject(AuthService);
  private api = inject(ApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private splash = inject(SplashService);
  /** Friend's code from an invite link (#/giris?davet=CODE): opens sign-up with it filled in. */
  readonly invite = (this.route.snapshot.queryParamMap.get('davet') ?? '').trim().toUpperCase().slice(0, 16);

  readonly tab = signal<'login' | 'register' | 'forgot'>('login');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** Social sign-in buttons (only when the server has the keys). */
  readonly providers = signal<AuthProviders>({ google: null, facebook: null });
  private googleBox = viewChild<ElementRef<HTMLElement>>('googleBox');

  login = { login: '', password: '' };
  /** Typing on a phone: only the box in use is shown, at the top, above the keyboard. */
  readonly typing = keyboardOpen;
  /** The three games, shown under the logo. */
  readonly games = GAMES.filter((g) => ['jigsaw', 'sudoku', 'memory'].includes(g.id));

  /** Enter on the keyboard: on to the next box instead of sending a half-filled form. */
  next(e: Event, el: HTMLInputElement): void {
    e.preventDefault();
    el.focus();
  }

  /** A provider whose keys are not set on the server yet. */
  socialOff(name: string): void {
    this.error.set(translate('auth.socialOff', { name }));
  }

  // Sign-up form as signals so the checks under each box update while typing.
  readonly rUser = signal('');
  readonly rEmail = signal('');
  readonly rPass = signal('');
  readonly rPass2 = signal('');
  /** Boxes the player already left (errors show after that, not on the first key press). */
  readonly touched = signal<Record<string, boolean>>({});
  readonly userError = computed(() => {
    const v = this.rUser().trim();
    if (!v) return 'auth.v.required';
    if (v.length < 3 || v.length > 20) return 'auth.v.userLength';
    return USERNAME_RE.test(v) ? null : 'auth.v.userChars';
  });
  readonly emailError = computed(() => {
    const v = this.rEmail().trim();
    if (!v) return 'auth.v.required';
    return EMAIL_RE.test(v) ? null : 'auth.v.email';
  });
  readonly passError = computed(() => (this.rPass().length < 6 ? 'auth.v.passLength' : this.rPass().length > 72 ? 'auth.v.passLong' : null));
  readonly pass2Error = computed(() => (!this.rPass2() ? 'auth.v.required' : this.rPass2() !== this.rPass() ? 'auth.v.passMatch' : null));
  readonly registerValid = computed(() => !this.userError() && !this.emailError() && !this.passError() && !this.pass2Error());

  // "Şifremi unuttum": 1 = name/e-mail, 2 = code + new password (twice).
  readonly fStep = signal<1 | 2>(1);
  readonly fLogin = signal('');
  readonly fCode = signal('');
  readonly fPass = signal('');
  readonly fPass2 = signal('');
  readonly fError = computed(() => {
    if (!/^\d{6}$/.test(this.fCode().trim())) return 'auth.v.code';
    if (this.fPass().length < 6) return 'auth.v.passLength';
    if (this.fPass() !== this.fPass2()) return 'auth.v.passMatch';
    return null;
  });
  readonly info = signal<string | null>(null);

  constructor() {
    if (this.invite) this.tab.set('register');
    // "Şifreni değiştir" from the another-device warning: open the reset form, account name filled in.
    const reset = this.route.snapshot.queryParamMap.get('sifre');
    if (reset !== null) {
      if (reset !== '1') this.login.login = reset.slice(0, 191);
      this.switchTab('forgot');
    }
    // Already signed in (e.g. opened /giris by hand): go straight to the lobby.
    void this.auth.ensureSession().then((ok) => ok && this.router.navigateByUrl('/'));
  }

  ngOnInit(): void {
    this.api.providers().subscribe({ next: (p) => this.setupSocial(p), error: () => undefined });
  }

  touch(field: string): void {
    this.touched.update((t) => ({ ...t, [field]: true }));
  }

  show(field: string, err: string | null): string | null {
    return this.touched()[field] ? err : null;
  }

  switchTab(tab: 'login' | 'register' | 'forgot'): void {
    this.tab.set(tab);
    this.error.set(null);
    this.info.set(null);
    this.touched.set({});
    if (tab === 'forgot') {
      this.fStep.set(1);
      this.fLogin.set(this.login.login);
    }
    // the Google button lives inside the form that was just swapped in
    if (tab !== 'forgot') queueMicrotask(() => this.renderGoogle());
  }

  /**
   * Reads the boxes directly too: a browser-autofilled username/password is in the input
   * but not yet in the form model until the user interacts with the page.
   */
  submitLogin(loginValue = '', passwordValue = ''): void {
    const login = (this.login.login || loginValue).trim();
    const password = this.login.password || passwordValue;
    if (!login || !password) {
      this.error.set(translate('auth.fillBoth'));
      return;
    }
    this.login = { login, password };
    this.run(this.auth.login(login, password));
  }

  submitRegister(): void {
    this.touched.set({ user: true, email: true, pass: true, pass2: true });
    if (!this.registerValid()) return;
    this.run(
      this.auth.register({
        username: this.rUser().trim(),
        email: this.rEmail().trim(),
        password: this.rPass(),
        ...(this.invite ? { invite: this.invite } : {}),
      }),
    );
  }

  sendResetCode(): void {
    const login = this.fLogin().trim();
    if (!login) {
      this.error.set(translate('auth.v.loginRequired'));
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api.forgot(login).subscribe({
      next: () => {
        this.busy.set(false);
        this.fStep.set(2);
        this.info.set('auth.forgotSent');
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  submitReset(): void {
    this.touch('fcode');
    const err = this.fError();
    if (err) {
      this.error.set(translate(err));
      return;
    }
    this.run(this.auth.reset({ login: this.fLogin().trim(), code: this.fCode().trim(), password: this.fPass() }));
  }

  // ------------------------------------------------------------ Google / Facebook

  private setupSocial(p: AuthProviders): void {
    this.providers.set(p);
    if (p.google) {
      void loadScript('https://accounts.google.com/gsi/client').then(() => {
        window.google?.accounts.id.initialize({
          client_id: p.google,
          callback: (r: { credential?: string }) => r.credential && this.run(this.auth.socialLogin('google', r.credential, this.invite || undefined)),
        });
        this.renderGoogle();
      });
    }
    if (p.facebook) {
      void loadScript('https://connect.facebook.net/en_US/sdk.js').then(() => window.FB?.init({ appId: p.facebook, version: 'v19.0', cookie: false, xfbml: false }));
    }
  }

  private renderGoogle(): void {
    const box = this.googleBox()?.nativeElement;
    if (!box || !window.google || !this.providers().google) return;
    box.innerHTML = '';
    window.google.accounts.id.renderButton(box, { theme: 'outline', size: 'large', shape: 'pill', width: Math.max(120, Math.min(400, box.clientWidth || 200)), text: 'signin_with' });
  }

  facebookLogin(): void {
    if (!window.FB) return;
    window.FB.login(
      (r) => {
        const token = r.authResponse?.accessToken;
        if (token) this.run(this.auth.socialLogin('facebook', token, this.invite || undefined));
      },
      { scope: 'public_profile,email' },
    );
  }

  private run(request: ReturnType<AuthService['login']>): void {
    this.busy.set(true);
    this.error.set(null);
    // The loading screen covers the form at once; it greets the player once the lobby is ready.
    this.splash.start();
    request.subscribe({
      next: () => this.router.navigateByUrl('/'),
      error: (err) => {
        this.splash.cancel();
        this.error.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }
}

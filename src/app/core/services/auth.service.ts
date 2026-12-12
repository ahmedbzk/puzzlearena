import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { ApiService, AuthResponse, GameId, UserProfile, readToken, writeToken } from '../api/api.service';
import { ArenaClient } from '../arena/arena-client.service';
import { I18nService } from '../i18n/i18n.service';
import { SoundService } from './sound.service';

/** The server's answer for a suspended account (it always speaks Turkish). */
export const BANNED_MESSAGE = 'Hesabın askıya alındı.';
/** The server's answer when the account was signed in on another device (server: SESSION_REPLACED). */
export const SESSION_REPLACED = 'Hesabına başka bir cihazdan giriş yapıldı.';

/**
 * Current player session. There is no guest mode: every page needs an account.
 * In the Steam build the account is created/signed in from the Steam ticket.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private api = inject(ApiService);
  private sound = inject(SoundService);
  private i18n = inject(I18nService);
  private arena = inject(ArenaClient);

  readonly user = signal<UserProfile | null>(null);
  readonly loggedIn = computed(() => this.user() !== null);
  /** True while the stored token is being checked on startup. */
  readonly restoring = signal(!!readToken());
  private restore?: Promise<boolean>;

  /** 0 … 1 progress inside the current level. */
  readonly levelProgress = computed(() => {
    const u = this.user();
    if (!u) return 0;
    return (u.xp - u.levelStartXp) / Math.max(1, u.nextLevelXp - u.levelStartXp);
  });

  /** Set when the session ended because the account was suspended: the login page says so. */
  readonly bannedNotice = signal(false);
  /** Set when the session ended because the account was signed in on another device. */
  readonly replacedNotice = signal(false);
  /**
   * Signed in on another device while this one was open: a warning card over the current screen
   * (lobby or match) suggests changing the password. Holds the account name for the reset form
   * ('' when unknown); null = no card.
   */
  readonly replacedPrompt = signal<string | null>(null);

  constructor() {
    if (readToken()) this.restore = this.loadProfile();
    this.arena.banned.subscribe(() => this.kickBanned());
    this.arena.replaced.subscribe(() => this.kickReplaced());
  }

  /**
   * Signed in on another device: only one device may be signed in, so this session ends.
   * The screen stays where it is under a warning card (ReplacedNoticeComponent); its buttons
   * lead to the login page or straight to the password reset.
   */
  kickReplaced(): void {
    if (!this.loggedIn() && !readToken()) return;
    this.replacedNotice.set(true);
    this.replacedPrompt.set(this.user()?.username ?? '');
    this.logout();
  }

  /** Suspended while playing: end the session everywhere and show the login page with a notice. */
  kickBanned(): void {
    this.bannedNotice.set(true);
    if (this.loggedIn() || readToken()) this.logout();
    if (!location.hash.startsWith('#/giris')) location.hash = '#/giris';
  }

  /** 0 … 1 progress towards the next league tier in one game (1 at the top tier). */
  tierProgress(game: GameId): number {
    const g = this.user()?.games[game];
    if (!g || g.nextTierMin === null) return 1;
    return Math.min(1, Math.max(0, (g.rating - g.tierMin) / (g.nextTierMin - g.tierMin)));
  }

  /** Resolves true when a valid session exists (waits for the startup check). */
  ensureSession(): Promise<boolean> {
    if (this.user()) return Promise.resolve(true);
    if (!readToken()) return Promise.resolve(false);
    this.restore ??= this.loadProfile();
    return this.restore;
  }

  login(login: string, password: string): Observable<AuthResponse> {
    return this.api.login({ login, password }).pipe(tap((res) => this.setSession(res)));
  }

  register(data: { username: string; password: string; email: string; invite?: string }): Observable<AuthResponse> {
    return this.api.register(data).pipe(tap((res) => this.setSession(res)));
  }

  socialLogin(provider: 'google' | 'facebook', token: string, invite?: string): Observable<AuthResponse> {
    return this.api.socialLogin(provider, token, invite).pipe(tap((res) => this.setSession(res)));
  }

  /** "Şifremi unuttum", step 2: the e-mailed code + a new password signs the player in. */
  reset(data: { login: string; code: string; password: string }): Observable<AuthResponse> {
    return this.api.reset(data).pipe(tap((res) => this.setSession(res)));
  }

  /** Welcome splash ("Hoş geldin, …"): once per app start after signing in. */
  readonly welcome = signal(false);

  logout(): void {
    writeToken(null);
    this.arena.disconnect();
    this.restore = undefined;
    this.user.set(null);
  }

  refresh(): void {
    void this.loadProfile();
  }

  /** Replace the cached profile with a fresh copy from the server. */
  setUser(user: UserProfile): void {
    this.user.set(user);
  }

  private loadProfile(): Promise<boolean> {
    return new Promise((resolve) => {
      this.api.me().subscribe({
        next: (u) => {
          this.user.set(u);
          if (!sessionStorage.getItem('pa.welcomed')) this.welcome.set(true);
          this.restoring.set(false);
          this.loadAudioSettings();
          resolve(true);
        },
        error: (err: HttpErrorResponse) => {
          // Only drop the session when the token is really invalid, not when the server is down.
          if (err.status === 401 && err.error?.message === SESSION_REPLACED) this.kickReplaced();
          else if (err.status === 401 || err.status === 404) this.logout();
          else if (err.status === 403 && err.error?.message === BANNED_MESSAGE) {
            this.bannedNotice.set(true);
            this.logout();
          }
          // Server unreachable: forget this failed attempt so the next navigation tries again.
          // (deferred: the error can arrive synchronously, before `restore` is even assigned)
          else queueMicrotask(() => (this.restore = undefined));
          this.restoring.set(false);
          resolve(false);
        },
      });
    });
  }

  private setSession(res: AuthResponse): void {
    writeToken(res.token);
    this.user.set(res.user);
    this.restoring.set(false);
    this.bannedNotice.set(false);
    this.replacedNotice.set(false);
    this.replacedPrompt.set(null);
    this.welcome.set(true);
    this.loadAudioSettings();
  }

  /** Volume settings live on the account; the local copy is only a cache. */
  private loadAudioSettings(): void {
    this.api.settings().subscribe({
      next: ({ language, ...audio }) => {
        this.sound.update(audio);
        this.i18n.set(language);
      },
    });
  }
}

/**
 * The token expired (or the server's secret changed) while the app was open:
 * end the session and send the player to the login page instead of failing every request.
 */
export const sessionExpiredInterceptor: HttpInterceptorFn = (req, next) => {
  // AuthService is looked up only when a request fails: its own startup request (/auth/me)
  // runs while it is still being created, and injecting it here eagerly is a circular
  // dependency that failed that request, so a page reload always landed on the login page.
  const injector = inject(Injector);
  return next(req).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 403 && err.error?.message === BANNED_MESSAGE && req.headers.has('Authorization')) {
        injector.get(AuthService).kickBanned();
        return throwError(() => err);
      }
      if (err instanceof HttpErrorResponse && err.status === 401 && err.error?.message === SESSION_REPLACED && req.headers.has('Authorization')) {
        injector.get(AuthService).kickReplaced();
        return throwError(() => err);
      }
      if (err instanceof HttpErrorResponse && err.status === 401 && req.headers.has('Authorization')) {
        const auth = injector.get(AuthService);
        const router = injector.get(Router);
        if (!auth.loggedIn()) return throwError(() => err);
        const returnTo = router.url;
        auth.logout();
        void router.navigate(['/giris'], { queryParams: { r: returnTo } });
      }
      return throwError(() => err);
    }),
  );
};

/** Route guard: no account, no entry. Remembers where the player wanted to go. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (await auth.ensureSession()) return true;
  return router.createUrlTree(['/giris'], { queryParams: { r: state.url } });
};

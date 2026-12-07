import { Component, inject, signal } from '@angular/core';
import { FaceComponent } from '../../shared/faces/face.component';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [GameIconComponent, FormsModule, TranslatePipe, FaceComponent],
  templateUrl: './auth.component.html',
  styleUrl: './auth.component.scss',
})
export class AuthComponent {
  readonly auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  /** Friend's code from an invite link (#/giris?davet=CODE): opens sign-up with it filled in. */
  readonly invite = (this.route.snapshot.queryParamMap.get('davet') ?? '').trim().toUpperCase().slice(0, 16);

  constructor() {
    if (this.invite) this.tab.set('register');
    // Already signed in (e.g. opened /giris by hand): go straight to the lobby.
    void this.auth.ensureSession().then((ok) => ok && this.router.navigateByUrl(this.returnUrl()));
  }

  /** Signing in always lands on the main lobby (never deep inside a game screen). */
  private returnUrl(): string {
    return '/';
  }

  readonly tab = signal<'login' | 'register' | 'forgot'>('login');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly avatars = ['svg:cat', 'svg:fox', 'svg:panda', 'svg:frog', '😎', '🦊', '🐱', '🐼', '🦉', '🐯', '🐺', '🐸', '🦄', '🐙', '🤖', '👾'];

  login = { login: '', password: '' };
  register = { username: '', email: '', password: '', avatar: 'svg:cat' };

  recover = { login: '', code: '', password: '' };

  submitRecover(): void {
    const { login, code, password } = this.recover;
    if (!login.trim() || !code.trim() || password.length < 6) {
      this.error.set(translate('comm.forgotFill'));
      return;
    }
    this.run(this.auth.recover({ login: login.trim(), code: code.trim(), password }));
  }

  switchTab(tab: 'login' | 'register' | 'forgot'): void {
    this.tab.set(tab);
    this.error.set(null);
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
    const { username, email, password, avatar } = this.register;
    this.run(this.auth.register({ username, password, avatar, ...(email.trim() ? { email: email.trim() } : {}), ...(this.invite ? { invite: this.invite } : {}) }));
  }

  private run(request: ReturnType<AuthService['login']>): void {
    this.busy.set(true);
    this.error.set(null);
    request.subscribe({
      next: () => this.router.navigateByUrl(this.returnUrl()),
      error: (err) => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }
}

import { Component, inject, signal } from '@angular/core';
import { FaceComponent } from '../../shared/faces/face.component';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [FormsModule, TranslatePipe, FaceComponent],
  templateUrl: './auth.component.html',
  styleUrl: './auth.component.scss',
})
export class AuthComponent {
  private auth = inject(AuthService);
  private router = inject(Router);

  constructor() {
    // Already signed in (e.g. opened /giris by hand): go straight to the lobby.
    void this.auth.ensureSession().then((ok) => ok && this.router.navigateByUrl(this.returnUrl()));
  }

  /** Signing in always lands on the main lobby (never deep inside a game screen). */
  private returnUrl(): string {
    return '/';
  }

  readonly tab = signal<'login' | 'register'>('login');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly avatars = ['svg:cat', 'svg:fox', 'svg:panda', 'svg:frog', '😎', '🦊', '🐱', '🐼', '🦉', '🐯', '🐺', '🐸', '🦄', '🐙', '🤖', '👾'];

  login = { login: '', password: '' };
  register = { username: '', email: '', password: '', avatar: 'svg:cat' };

  switchTab(tab: 'login' | 'register'): void {
    this.tab.set(tab);
    this.error.set(null);
  }

  submitLogin(): void {
    this.run(this.auth.login(this.login.login, this.login.password));
  }

  submitRegister(): void {
    const { username, email, password, avatar } = this.register;
    this.run(this.auth.register({ username, password, avatar, ...(email.trim() ? { email: email.trim() } : {}) }));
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

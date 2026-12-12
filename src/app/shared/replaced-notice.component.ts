import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { TranslatePipe } from '../core/i18n/i18n.service';

/**
 * "Your account was signed in on another device": shown over whatever screen was open
 * (lobby or a match) when the newer sign-in ended this session. Suggests changing the
 * password and leads to the reset form (code by email), or simply to the login page.
 */
@Component({
  selector: 'app-replaced-notice',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.replacedPrompt() !== null) {
      <div class="gate" role="alertdialog" aria-modal="true" aria-labelledby="replaced-title">
        <div class="card">
          <div class="icon">🔐</div>
          <h2 id="replaced-title">{{ 'replaced.title' | t }}</h2>
          <p>{{ 'replaced.text' | t }}</p>
          <button class="candy gold" (click)="changePassword()">{{ 'replaced.change' | t }}</button>
          <button class="plain" (click)="ok()">{{ 'replaced.ok' | t }}</button>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .gate {
        position: fixed;
        inset: 0;
        z-index: 4900;
        display: grid;
        place-items: center;
        padding: 20px;
        background: rgba(3, 5, 15, 0.85);
        animation: fade 0.2s ease-out;
      }
      .card {
        width: min(440px, 100%);
        padding: 26px 24px 20px;
        border-radius: 22px;
        text-align: center;
        background: linear-gradient(180deg, #2a1f5c, #17123a);
        border: 2px solid rgba(251, 191, 36, 0.45);
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
      }
      .icon { font-size: 44px; line-height: 1; }
      h2 { margin: 10px 0 8px; font-size: 20px; font-weight: 900; }
      p { margin: 0 0 18px; color: var(--text-dim, #c7c9e0); font-size: 14px; line-height: 1.45; }
      .candy {
        display: block;
        width: 100%;
        padding: 13px 16px;
        border: none;
        border-bottom: 4px solid #b45309;
        border-radius: 14px;
        font-size: 16px;
        font-weight: 900;
        cursor: pointer;
      }
      .gold { color: #3b1d00; background: linear-gradient(180deg, #ffe066, #fbbf24 55%, #f59e0b); }
      .plain { margin-top: 10px; padding: 8px 16px; border: none; background: none; color: inherit; opacity: 0.75; font-weight: 700; cursor: pointer; }
      .plain:hover { opacity: 1; }
      @keyframes fade { from { opacity: 0; } }
    `,
  ],
})
export class ReplacedNoticeComponent {
  readonly auth = inject(AuthService);
  private router = inject(Router);

  /** To the reset form ("Şifremi unuttum"), the account name filled in: a code goes to the email. */
  changePassword(): void {
    const login = this.auth.replacedPrompt() ?? '';
    this.auth.replacedPrompt.set(null);
    void this.router.navigate(['/giris'], { queryParams: { sifre: login || 1 }, replaceUrl: true });
  }

  ok(): void {
    this.auth.replacedPrompt.set(null);
    void this.router.navigate(['/giris'], { replaceUrl: true });
  }
}

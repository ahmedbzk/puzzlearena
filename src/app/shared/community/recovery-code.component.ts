import { Component, inject, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from '../modals/modal.styles';

/**
 * Shown once after sign-up, a recovery or "new code" in settings. There is no e-mail
 * reset, so the player has to keep this code: they confirm before the window closes.
 */
@Component({
  selector: 'app-recovery-code',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  template: `
    @if (auth.recoveryCode(); as code) {
      <div class="backdrop">
        <div class="panel-box" style="--w: 460px">
          <h2 class="title"><app-icon name="key" /> {{ 'comm.codeTitle' | t }}</h2>
          <p class="subtitle">{{ 'comm.codeText' | t }}</p>
          <div class="code">{{ code }}</div>
          <div class="btns">
            <button class="chunky ghost" (click)="copy(code)">{{ (copied() ? 'comm.copied' : 'comm.copy') | t }}</button>
            <button class="chunky ghost" (click)="download(code)">{{ 'comm.codeSave' | t }}</button>
          </div>
          <p class="where">{{ 'comm.codeWhere' | t }}</p>
          <label class="ack"><input type="checkbox" [checked]="ack()" (change)="ack.set($any($event.target).checked)" /> {{ 'comm.codeAck' | t }}</label>
          <button class="chunky green done" [disabled]="!ack()" (click)="close()">{{ 'comm.codeDone' | t }}</button>
        </div>
      </div>
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      .backdrop { z-index: 60; }
      .code { margin: 6px 0 12px; padding: 16px; border-radius: 16px; text-align: center; font-family: ui-monospace, Consolas, monospace; font-size: 30px; font-weight: 900; letter-spacing: 3px; color: #fde68a; background: rgba(0, 0, 0, 0.35); border: 2px dashed rgba(253, 230, 138, 0.5); user-select: all; }
      .btns { display: flex; gap: 8px; button { flex: 1; height: 42px; color: #fff; cursor: pointer; } }
      .ghost { background: rgba(255, 255, 255, 0.12); }
      .where { margin: 12px 0; font-size: 13px; color: var(--text-dim); line-height: 1.5; text-align: center; }
      .ack { display: flex; align-items: center; gap: 8px; justify-content: center; font-weight: 800; cursor: pointer; input { width: 20px; height: 20px; accent-color: #22c55e; } }
      .done { width: 100%; height: 50px; margin-top: 12px; font-size: 18px; color: #fff; cursor: pointer; }
    `,
  ],
})
export class RecoveryCodeComponent {
  readonly auth = inject(AuthService);
  readonly ack = signal(false);
  readonly copied = signal(false);

  copy(code: string): void {
    void navigator.clipboard?.writeText(code).then(() => this.copied.set(true));
    // Plain HTTP pages have no clipboard API: select the text so Ctrl+C works.
    if (!navigator.clipboard) {
      const el = document.querySelector('app-recovery-code .code');
      if (el) getSelection()?.selectAllChildren(el);
    }
  }

  download(code: string): void {
    const name = this.auth.user()?.username ?? 'puzzlearena';
    const blob = new Blob([`PuzzleArena\n${name}\n${code}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `puzzlearena-${name}-kurtarma-kodu.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  close(): void {
    this.auth.recoveryCode.set(null);
    this.ack.set(false);
    this.copied.set(false);
  }
}

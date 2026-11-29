import { Component, HostListener, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SoundService } from './core/services/sound.service';
import { CurtainComponent } from './shared/curtain/curtain.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, CurtainComponent],
  template: `
    <router-outlet />
    <app-curtain />
  `,
})
export class AppComponent {
  private sound = inject(SoundService);

  /** Interface click sound for buttons and links (game pieces/cards have their own sounds). */
  @HostListener('document:pointerdown', ['$event'])
  onPointerDown(e: PointerEvent): void {
    const target = (e.target as HTMLElement | null)?.closest('button, a');
    if (!target || target.closest('.card, .no-ui-sound') || (target as HTMLButtonElement).disabled) return;
    this.sound.ui();
  }
}

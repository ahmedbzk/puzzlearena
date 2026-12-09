import { AfterViewInit, Component, ElementRef, OnDestroy, inject } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { goLandscape, portraitPhone } from '../core/viewport';
import { GameIconComponent } from './game-icon.component';

/**
 * A phone held upright: the game is laid out sideways, so ask to turn it (with a button
 * that goes full screen and locks landscape where the browser allows it).
 * Lives on <body>, outside the scaled app, so it is drawn at the real screen size.
 */
@Component({
  selector: 'app-rotate-hint',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  template: `
    @if (show()) {
      <div class="rot">
        <div class="phone"><span class="screen"><app-icon name="jigsaw" /></span></div>
        <h2>{{ 'rotate.title' | t }}</h2>
        <p>{{ 'rotate.text' | t }}</p>
        <button (click)="turn()">{{ 'rotate.button' | t }}</button>
      </div>
    }
  `,
  styles: [
    `
      .rot {
        position: fixed;
        inset: 0;
        z-index: 100000;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 14px;
        padding: 32px;
        text-align: center;
        color: #fff;
        background:
          radial-gradient(600px 400px at 50% 30%, rgba(124, 92, 255, 0.35), transparent 70%),
          linear-gradient(180deg, #141a43, #070a17);
        font-family: var(--font);
      }
      .phone {
        width: 74px;
        height: 124px;
        border-radius: 16px;
        border: 5px solid #fff;
        display: grid;
        place-items: center;
        animation: turn 2.2s ease-in-out infinite;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
      }
      .screen { font-size: 34px; line-height: 0; }
      @keyframes turn {
        0%, 20% { transform: rotate(0deg); }
        55%, 100% { transform: rotate(-90deg); }
      }
      h2 { margin: 18px 0 0; font-size: 24px; font-weight: 900; }
      p { margin: 0; max-width: 300px; font-size: 15px; line-height: 1.45; color: rgba(255, 255, 255, 0.8); }
      button {
        margin-top: 8px;
        padding: 14px 26px;
        border: none;
        border-radius: 16px;
        font-size: 17px;
        font-weight: 900;
        color: #3b1d00;
        background: linear-gradient(180deg, #fff27a, #ffb300);
        box-shadow: 0 5px 0 #7a3800;
      }
      @media (prefers-reduced-motion: reduce) { .phone { animation: none; transform: rotate(-90deg); } }
    `,
  ],
})
export class RotateHintComponent implements AfterViewInit, OnDestroy {
  private el = inject(ElementRef<HTMLElement>);
  readonly show = portraitPhone;

  ngAfterViewInit(): void {
    // Out of app-root, so the scale-down doesn't shrink it.
    document.body.appendChild(this.el.nativeElement);
  }

  ngOnDestroy(): void {
    this.el.nativeElement.remove();
  }

  turn(): void {
    void goLandscape();
  }
}

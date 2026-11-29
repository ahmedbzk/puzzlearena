import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The PuzzleArena wordmark: bold, glowing, used in the lobby HUD and the top bar. */
@Component({
  selector: 'app-logo',
  standalone: true,
  imports: [RouterLink],
  template: `
    <a class="logo" routerLink="/" [style.--s.px]="size" title="PuzzleArena">
      <span class="mark">🧩</span>
      <span class="word"><span class="p">PUZZLE</span><span class="a">ARENA</span></span>
    </a>
  `,
  styles: [
    `
      .logo {
        --s: 28px;
        display: inline-flex;
        align-items: center;
        gap: calc(var(--s) * 0.35);
        text-decoration: none;
        white-space: nowrap;
        user-select: none;
      }
      .mark {
        font-size: calc(var(--s) * 1.25);
        filter: drop-shadow(0 4px 10px rgba(124, 92, 255, 0.7));
        animation: wiggle 4s ease-in-out infinite;
      }
      .word {
        font-size: var(--s);
        font-weight: 900;
        letter-spacing: calc(var(--s) * 0.06);
        line-height: 1;
        -webkit-text-stroke: calc(var(--s) * 0.04) rgba(8, 11, 28, 0.6);
        filter: drop-shadow(0 3px 0 rgba(0, 0, 0, 0.45)) drop-shadow(0 0 18px rgba(124, 92, 255, 0.45));
      }
      .p { color: #fff; }
      .a {
        margin-left: calc(var(--s) * 0.15);
        background: linear-gradient(180deg, #ffe066, #f59e0b);
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
      }
      @keyframes wiggle {
        0%, 100% { transform: rotate(0deg); }
        50% { transform: rotate(-10deg) scale(1.06); }
      }
    `,
  ],
})
export class LogoComponent {
  @Input() size = 28;
}

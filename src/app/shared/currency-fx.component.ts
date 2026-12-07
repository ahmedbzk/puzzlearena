import { Directive, ElementRef, Input, OnDestroy, OnInit, inject, Component, ChangeDetectionStrategy } from '@angular/core';
import { CurrencyFxService, FxKind } from '../core/services/currency-fx.service';
import { GameIconComponent } from './game-icon.component';

/**
 * Marks a HUD counter (gold, gems, energy): icons fly into it and it pops while its
 * number counts. Show the number with `fx.value(kind)` inside it.
 */
@Directive({
  selector: '[fxTarget]',
  standalone: true,
  host: {
    '[class.fx-up]': "fx.active()[fxTarget] === 'up'",
    '[class.fx-down]': "fx.active()[fxTarget] === 'down'",
  },
})
export class FxTargetDirective implements OnInit, OnDestroy {
  readonly fx = inject(CurrencyFxService);
  private el = inject(ElementRef<HTMLElement>);
  @Input({ required: true }) fxTarget!: FxKind;
  private unregister?: () => void;

  ngOnInit(): void {
    this.unregister = this.fx.register(this.fxTarget, this.el.nativeElement);
  }

  ngOnDestroy(): void {
    this.unregister?.();
  }
}

/** Screen-wide layer for the flying icons and "-1" labels (once, in the app root). */
@Component({
  selector: 'app-currency-fx',
  standalone: true,
  imports: [GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (f of fx.flyers(); track f.id) {
      <span
        class="flyer"
        [style.left.px]="f.x"
        [style.top.px]="f.y"
        [style.--dx.px]="f.dx"
        [style.--dy.px]="f.dy"
        [style.animation-delay.ms]="f.delay"
        ><app-icon [name]="f.icon" /></span
      >
    }
    @for (l of fx.losses(); track l.id) {
      <span class="loss" [style.left.px]="l.x" [style.top.px]="l.y">{{ l.text }}</span>
    }
  `,
  styles: [
    `
      :host { position: fixed; inset: 0; z-index: 200; pointer-events: none; }
      .flyer {
        position: absolute;
        font-size: 30px;
        line-height: 1;
        translate: -50% -50%;
        opacity: 0;
        filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.45));
        animation: fly 0.65s cubic-bezier(0.5, 0, 0.75, 0.6) both;
      }
      .loss {
        position: absolute;
        translate: -50% 0;
        font-size: 18px;
        font-weight: 900;
        color: #fca5a5;
        text-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
        animation: lose 1.1s ease-out both;
      }
      @keyframes fly {
        0% { opacity: 0; transform: scale(0.4); }
        15% { opacity: 1; transform: scale(1.25); }
        100% { opacity: 0.9; transform: translate(var(--dx), var(--dy)) scale(0.55); }
      }
      @keyframes lose {
        0% { opacity: 0; transform: translateY(0); }
        20% { opacity: 1; }
        100% { opacity: 0; transform: translateY(26px); }
      }
      @media (prefers-reduced-motion: reduce) {
        .flyer { display: none; }
      }
    `,
  ],
})
export class CurrencyFxComponent {
  readonly fx = inject(CurrencyFxService);
}

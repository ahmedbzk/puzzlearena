import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, ViewChild, computed, input, output, signal } from '@angular/core';
import { BOT_LEVELS, BotLevel, botLevel } from '../core/play-modes';
import { viewScale } from '../core/viewport';

/**
 * Bot difficulty picker: a chunky pill in the level's colour that opens a small game-styled
 * menu (instead of the browser's plain <select> list).
 *
 * The menu is moved to <body>: the player lists scroll (overflow) and the app is scaled with
 * a transform on small screens, so a menu inside them would be cut off or placed wrong.
 */
@Component({
  selector: 'app-bot-level-select',
  standalone: true,
  template: `
    <button
      #trigger
      type="button"
      class="trigger"
      [class.open]="open()"
      [class.compact]="compact()"
      [style.--lc]="current().color"
      [disabled]="disabled()"
      [title]="title()"
      (click)="toggle()"
    >
      <span class="ic">{{ current().icon }}</span>
      <span class="nm">{{ current().name }}</span>
      @if (!disabled()) {
        <span class="chev" aria-hidden="true"></span>
      }
    </button>
    <div #menu class="menu" [class.show]="open()" [class.up]="up()" role="listbox">
      @for (l of levels; track l.id) {
        <button type="button" class="opt" role="option" [class.sel]="l.id === current().id" [attr.aria-selected]="l.id === current().id" [style.--lc]="l.color" (click)="pick(l.id)">
          <span class="ic">{{ l.icon }}</span>
          <span class="nm">{{ l.name }}</span>
          <span class="pips" aria-hidden="true">
            @for (p of pips; track p) {
              <i [class.on]="p <= rank(l.id)"></i>
            }
          </span>
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host { display: inline-flex; flex: none; max-width: 100%; }
      .trigger {
        --lc: #38bdf8;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        height: 34px;
        max-width: 100%;
        padding: 0 12px 0 4px;
        border: none;
        border-radius: 99px;
        font: inherit;
        font-size: 13.5px;
        font-weight: 900;
        color: #fff;
        background: linear-gradient(180deg, color-mix(in srgb, var(--lc) 70%, #fff 10%), color-mix(in srgb, var(--lc) 55%, #000 35%));
        box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--lc) 80%, #fff 20%), inset 0 -3px 0 rgba(0, 0, 0, 0.22), 0 3px 8px rgba(0, 0, 0, 0.3);
        text-shadow: 0 1px 1px rgba(0, 0, 0, 0.35);
        cursor: pointer;
        transition: transform 0.12s, filter 0.12s;
        &:not(:disabled):hover { filter: brightness(1.08); transform: translateY(-1px); }
        &:not(:disabled):active { transform: translateY(1px); }
        &:disabled { cursor: default; padding-right: 14px; }
        &.compact { height: 28px; font-size: 12px; gap: 5px; .ic { width: 22px; height: 22px; font-size: 13px; } }
      }
      .ic {
        flex: none;
        display: grid;
        place-items: center;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        font-size: 15px;
        background: rgba(0, 0, 0, 0.25);
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25);
      }
      .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .chev {
        flex: none;
        width: 7px;
        height: 7px;
        margin: -3px 0 0 1px;
        border-right: 2.5px solid currentColor;
        border-bottom: 2.5px solid currentColor;
        transform: rotate(45deg);
        transition: transform 0.18s, margin 0.18s;
      }
      .open .chev { transform: rotate(225deg); margin-top: 3px; }

      /* Lives in <body>: placed by script (left/top in screen px) and scaled like the app. */
      .menu {
        position: fixed;
        z-index: 10000;
        display: none;
        flex-direction: column;
        gap: 3px;
        min-width: 172px;
        padding: 6px;
        border-radius: 16px;
        background: linear-gradient(180deg, #262b55, #171a38);
        box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.12), 0 14px 32px rgba(0, 0, 0, 0.55);
        font-family: inherit;
        transform-origin: top left;
        &.show { display: flex; animation: lvlMenuIn 0.16s cubic-bezier(0.2, 1.3, 0.4, 1) both; }
        &.up { transform-origin: bottom left; }
      }
      @keyframes lvlMenuIn { from { opacity: 0; translate: 0 -6px; } to { opacity: 1; translate: 0 0; } }
      .opt {
        --lc: #38bdf8;
        display: flex;
        align-items: center;
        gap: 9px;
        height: 40px;
        padding: 0 10px 0 6px;
        border: none;
        border-radius: 11px;
        font: inherit;
        font-size: 14px;
        font-weight: 900;
        text-align: left;
        color: #fff;
        background: transparent;
        cursor: pointer;
        transition: background 0.12s;
        .ic { width: 28px; height: 28px; background: color-mix(in srgb, var(--lc) 45%, transparent); box-shadow: inset 0 0 0 1.5px var(--lc); }
        .nm { flex: 1; }
        &:hover, &:focus-visible { outline: none; background: color-mix(in srgb, var(--lc) 22%, transparent); }
        &.sel { background: color-mix(in srgb, var(--lc) 32%, transparent); box-shadow: inset 0 0 0 1.5px var(--lc); }
      }
      .pips { display: flex; gap: 3px; i { width: 6px; height: 12px; border-radius: 3px; background: rgba(255, 255, 255, 0.16); &.on { background: var(--lc); } } }
    `,
  ],
})
export class BotLevelSelectComponent implements AfterViewInit, OnDestroy {
  readonly value = input<BotLevel | string | null | undefined>('normal');
  readonly disabled = input(false);
  readonly compact = input(false);
  readonly title = input('');
  readonly changed = output<BotLevel>();

  readonly levels = BOT_LEVELS;
  readonly pips = [1, 2, 3, 4];
  readonly current = computed(() => botLevel(this.value() ?? 'normal'));
  readonly open = signal(false);
  readonly up = signal(false);

  @ViewChild('trigger', { static: true }) private trigger!: ElementRef<HTMLButtonElement>;
  @ViewChild('menu', { static: true }) private menu!: ElementRef<HTMLDivElement>;

  constructor(private host: ElementRef<HTMLElement>) {}

  rank(id: BotLevel): number {
    return BOT_LEVELS.findIndex((l) => l.id === id) + 1;
  }

  ngAfterViewInit(): void {
    document.body.appendChild(this.menu.nativeElement);
  }

  ngOnDestroy(): void {
    this.close();
    this.menu.nativeElement.remove();
  }

  toggle(): void {
    if (this.disabled()) return;
    if (this.open()) return this.close();
    this.open.set(true);
    this.place();
    // Scrolling any panel (scroll doesn't bubble, so capture) or resizing closes the menu.
    window.addEventListener('scroll', this.onMove, true);
    window.addEventListener('resize', this.onMove);
  }

  pick(id: BotLevel): void {
    this.close();
    if (id !== this.current().id) this.changed.emit(id);
  }

  close(): void {
    this.open.set(false);
    window.removeEventListener('scroll', this.onMove, true);
    window.removeEventListener('resize', this.onMove);
  }

  /** Under the pill (above it when there is no room below), at the app's scale. */
  private place(): void {
    const s = viewScale();
    const r = this.trigger.nativeElement.getBoundingClientRect();
    const el = this.menu.nativeElement;
    const h = (BOT_LEVELS.length * 43 + 12) * s;
    const up = r.bottom + 6 + h > window.innerHeight && r.top - 6 - h > 0;
    this.up.set(up);
    const w = 172 * s;
    const left = Math.max(6, Math.min(r.left, window.innerWidth - w - 6));
    el.style.left = left + 'px';
    el.style.top = (up ? r.top - 6 - h : r.bottom + 6) + 'px';
    el.style.transform = s < 0.999 ? `scale(${s})` : '';
  }

  @HostListener('document:pointerdown', ['$event'])
  onOutside(e: PointerEvent): void {
    if (!this.open()) return;
    const t = e.target as Node;
    if (this.host.nativeElement.contains(t) || this.menu.nativeElement.contains(t)) return;
    this.close();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  /** The list scrolled or the window changed: the menu would float in the wrong place. */
  private onMove = (e: Event): void => {
    if (e.type === 'scroll' && this.menu.nativeElement.contains(e.target as Node)) return;
    this.close();
  };
}

import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';

/**
 * For <img srcset="… 64w, … 128w, … 256w">: tells the browser how wide the picture is really
 * drawn, so it downloads the smallest file that is still sharp. Small slots (market cards,
 * chips, emote buttons) then get a pre-shrunk copy instead of a big picture squeezed down,
 * which looks jagged while it animates.
 *
 * (sizes="auto" would do this natively, but it gives the picture a 300x150 default box until
 * it loads, which pushed the drawn avatars out of their frames.)
 */
@Directive({ selector: 'img[autoSizes]', standalone: true })
export class AutoSizesDirective implements AfterViewInit, OnDestroy {
  private el = inject<ElementRef<HTMLImageElement>>(ElementRef);
  private ro?: ResizeObserver;

  ngAfterViewInit(): void {
    const img = this.el.nativeElement;
    const update = () => {
      const w = img.offsetWidth; // layout width, not the scaled-by-animation one
      if (w > 0) img.sizes = `${w}px`;
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(update);
      this.ro.observe(img);
    }
  }

  ngOnDestroy(): void {
    this.ro?.disconnect();
  }
}

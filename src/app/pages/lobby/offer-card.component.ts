import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, ShopBundle } from '../../core/api/api.service';
import { I18nService, TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { pickText } from '../../core/live/live.service';
import { AuthService } from '../../core/services/auth.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { GameIconComponent } from '../../shared/game-icon.component';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';

/**
 * Lobby: the market's bundle deals (Hoş Geldin Paketi …) as a card that turns every few
 * seconds. Bundles the player owns completely are skipped. A tap opens that bundle in the market.
 */
@Component({
  selector: 'app-offer-card',
  standalone: true,
  imports: [AvatarComponent, FaceComponent, TableBgComponent, GameIconComponent, TranslatePipe],
  template: `
    @for (b of shown(); track b.id) {
      <button class="offer" (click)="open(b)" [attr.aria-label]="text(b.name)">
        <span class="o-shine"></span>
        <span class="o-top">
          <span class="o-tag"><app-icon name="campaign" /> {{ 'lobby.offer' | t }}</span>
          @if (b.savePct) {
            <span class="o-save">%{{ b.savePct }}</span>
          }
        </span>
        <strong class="o-name">{{ text(b.name) }}</strong>
        <span class="o-items">
          @for (e of b.items.slice(0, 4); track e.id) {
            <span class="o-pic" [class.table]="e.type === 'table'" [style.background]="e.type === 'table' ? tableCss(e.value) : null">
              @switch (e.type) {
                @case ('avatar') {
                  <app-avatar [emoji]="e.value" [size]="38" />
                }
                @case ('frame') {
                  <app-avatar [emoji]="auth.user()?.avatar ?? '😎'" [frame]="e.value" [size]="38" />
                }
                @case ('table') {
                  <app-table-bg [value]="e.value" />
                }
                @case ('emote') {
                  <span class="o-emote"><app-face [value]="e.value" /></span>
                }
              }
            </span>
          }
          @if (b.items.length > 4) {
            <span class="o-more">+{{ b.items.length - 4 }}</span>
          }
        </span>
        <span class="o-foot">
          <span class="o-price"><s>{{ b.worth }}</s> <app-icon name="gem" /> {{ b.price }}</span>
          @if (b.endsAt) {
            <small class="o-ends">⏳ {{ endsIn(b.endsAt) }}</small>
          }
        </span>
        @if (list().length > 1) {
          <span class="o-dots">
            @for (x of list(); track x.id; let i = $index) {
              <i [class.on]="i === idx()"></i>
            }
          </span>
        }
      </button>
    }
  `,
  styleUrl: './offer-card.component.scss',
})
export class OfferCardComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private i18n = inject(I18nService);
  readonly auth = inject(AuthService);
  readonly tableCss = tableCss;
  private destroyRef = inject(DestroyRef);

  /** Bundles the player can still buy. */
  readonly list = signal<ShopBundle[]>([]);
  readonly idx = signal(0);
  readonly now = signal(Date.now());
  readonly current = computed(() => this.list()[this.idx() % Math.max(1, this.list().length)] ?? null);
  /** The card is drawn anew (with its entry animation) when the bundle changes. */
  readonly shown = computed(() => (this.current() ? [this.current()!] : []));

  ngOnInit(): void {
    this.load();
    let seconds = 0;
    const tick = setInterval(() => {
      this.now.set(Date.now());
      // Fresh list every minute (or sooner after a failed load): a bundle bought elsewhere drops out.
      if (seconds % (this.failed ? 5 : 60) === 0 && seconds > 0) this.load();
      // A new bundle every 6 seconds.
      if (++seconds % 6 === 0 && this.list().length > 1) this.idx.update((i) => (i + 1) % this.list().length);
    }, 1000);
    this.destroyRef.onDestroy(() => clearInterval(tick));
  }

  private failed = false;

  /** Bundles still for sale with something missing; a bought (fully owned) one costs 0 and is left out. */
  private load(): void {
    this.api.bundles().subscribe({
      next: (l) => {
        this.failed = false;
        const keep = l.filter((b) => b.price > 0 && !b.items.every((i) => i.owned));
        const cur = this.current()?.id;
        this.list.set(keep);
        const at = keep.findIndex((b) => b.id === cur);
        this.idx.set(at >= 0 ? at : 0);
      },
      error: () => (this.failed = true),
    });
  }

  text(t: Record<string, string> | null | undefined): string {
    return pickText(t, this.i18n.lang());
  }

  endsIn(iso: string): string {
    const m = Math.max(0, Math.floor((Date.parse(iso) - this.now()) / 60000));
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    return d > 0 ? translate('market.deal.leftDays', { d, h }) : translate('market.deal.leftHours', { h, m: m % 60 });
  }

  open(b: ShopBundle): void {
    void this.router.navigate(['/market'], { queryParams: { tab: 'deals', paket: b.id } });
  }
}

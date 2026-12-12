import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { ShopBundle } from '../../core/api/api.service';
import { I18nService, TranslatePipe, translate, translateOr } from '../../core/i18n/i18n.service';
import { pickText } from '../../core/live/live.service';
import { AuthService } from '../../core/services/auth.service';
import { RARITY_LABEL } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { GameIconComponent } from '../../shared/game-icon.component';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';

type Entry = ShopBundle['items'][number];

/**
 * A bundle opened big: the player's character wearing the bundle on its table, every item
 * as a large picture card, then the price and "Satın Al". Buying needs this second tap.
 */
@Component({
  selector: 'app-bundle-showcase',
  standalone: true,
  imports: [AvatarComponent, FaceComponent, TableBgComponent, GameIconComponent, TranslatePipe],
  template: `
    <div class="bs-backdrop" (click)="closed.emit()">
      <div class="bs" (click)="$event.stopPropagation()">
        <button class="bs-x" (click)="closed.emit()" aria-label="✕">✕</button>
        <header class="bs-head">
          <span class="bs-rays"></span>
          <div class="bs-titles">
            @if (bundle.badge) {
              <span class="bs-badge">{{ text(bundle.badge) }}</span>
            }
            <h2>{{ text(bundle.name) }}</h2>
            <p>{{ text(bundle.description) }}</p>
          </div>
          @if (bundle.savePct && bundle.price) {
            <span class="bs-save"><b>%{{ bundle.savePct }}</b><small>{{ 'market.deal.off' | t }}</small></span>
          }
        </header>

        <div class="bs-body">
          <section class="bs-stage" [style.background]="tableCss(look().table)">
            @if (look().table) {
              <app-table-bg [value]="look().table" />
            }
            <span class="bs-spot"></span>
            <span class="bs-hero">
              <app-avatar [emoji]="look().avatar" [frame]="look().frame" [size]="150" />
              @if (look().emote; as e) {
                <span class="bs-bubble"><app-face [value]="e" /></span>
              }
            </span>
            <span class="bs-plate">{{ auth.user()?.username }}</span>
            @if (emotes().length > 1) {
              <span class="bs-emotes">
                @for (e of emotes(); track e.id; let i = $index) {
                  <button [class.on]="emoteIdx() === i" (click)="emoteIdx.set(i)"><app-face [value]="e.value" /></button>
                }
              </span>
            }
          </section>

          <section class="bs-items">
            <h3>{{ 'market.deal.inside' | t: { n: bundle.items.length } }}</h3>
            <ul>
              @for (e of bundle.items; track e.id; let i = $index) {
                <li [class.owned]="e.owned" [style.--r]="rarity[e.rarity].color" [style.--i]="i">
                  <span class="bs-pic" [class.table]="e.type === 'table'" [style.background]="e.type === 'table' ? tableCss(e.value) : null">
                    @switch (e.type) {
                      @case ('avatar') {
                        <app-avatar [emoji]="e.value" [size]="78" />
                      }
                      @case ('frame') {
                        <app-avatar [emoji]="auth.user()?.avatar ?? '😎'" [frame]="e.value" [size]="78" />
                      }
                      @case ('table') {
                        <app-table-bg [value]="e.value" />
                      }
                      @case ('emote') {
                        <span class="bs-emote"><app-face [value]="e.value" /></span>
                      }
                    }
                  </span>
                  <span class="bs-rar">{{ rarity[e.rarity].label }}</span>
                  <b>{{ name(e) }}</b>
                  <small>{{ typeName(e.type) }}</small>
                  @if (e.owned) {
                    <span class="bs-own">✓ {{ 'market.owned' | t }}</span>
                  } @else {
                    <span class="bs-val"><app-icon name="gem" /> {{ e.gems }}</span>
                  }
                </li>
              }
            </ul>
          </section>
        </div>

        <footer class="bs-foot">
          <div class="bs-price">
            @if (bundle.price) {
              <span class="bs-was">{{ 'market.deal.worth' | t }} <s><app-icon name="gem" /> {{ bundle.worth }}</s></span>
              <span class="bs-now"><app-icon name="gem" /> {{ bundle.price }}</span>
              @if (bundle.ownedCount) {
                <small class="bs-note">{{ 'market.deal.ownedOff' | t: { n: bundle.ownedCount } }}</small>
              }
              <small class="bs-left" [class.short]="left() < 0">{{ 'market.confirmLeft' | t: { n: left() } }}</small>
            } @else {
              <span class="bs-have">✓ {{ 'market.deal.allOwned' | t }}</span>
            }
            @if (bundle.endsAt && endsIn) {
              <small class="bs-ends">⏳ {{ 'market.deal.ends' | t: { t: endsIn } }}</small>
            }
          </div>
          <div class="bs-actions">
            <button class="bs-try" (click)="tryOn.emit()">{{ 'market.deal.try' | t }}</button>
            @if (bundle.price) {
              <button class="bs-buy" [disabled]="busy" (click)="buy.emit()">
                {{ (busy ? 'market.processing' : 'market.deal.buy') | t: { n: bundle.price } }}
              </button>
            }
          </div>
        </footer>
      </div>
    </div>
  `,
  styleUrl: './bundle-showcase.component.scss',
})
export class BundleShowcaseComponent {
  @Input({ required: true }) set value(b: ShopBundle) {
    this.bundle = b;
    this.bundleSig.set(b);
    this.emoteIdx.set(0);
  }
  @Input() busy = false;
  @Input() endsIn = '';
  @Output() closed = new EventEmitter<void>();
  @Output() buy = new EventEmitter<void>();
  @Output() tryOn = new EventEmitter<void>();

  readonly auth = inject(AuthService);
  private i18n = inject(I18nService);
  bundle!: ShopBundle;
  private readonly bundleSig = signal<ShopBundle | null>(null);
  readonly rarity = RARITY_LABEL;
  readonly tableCss = tableCss;
  readonly emoteIdx = signal(0);

  readonly emotes = computed(() => (this.bundleSig()?.items ?? []).filter((i) => i.type === 'emote'));
  /** The character wearing the bundle: its items over what the player uses now. */
  readonly look = computed(() => {
    const items = this.bundleSig()?.items ?? [];
    const u = this.auth.user();
    const of = (t: string) => items.find((i) => i.type === t)?.value;
    return {
      avatar: of('avatar') ?? u?.avatar ?? '😎',
      frame: of('frame') ?? u?.frame?.value ?? null,
      table: of('table') ?? u?.table?.value ?? null,
      emote: this.emotes()[this.emoteIdx()]?.value ?? null,
    };
  });
  readonly left = computed(() => (this.auth.user()?.gems ?? 0) - (this.bundleSig()?.price ?? 0));

  text(t: Record<string, string> | null | undefined): string {
    return pickText(t, this.i18n.lang());
  }
  name(e: Entry): string {
    return translateOr('item.' + e.id + '.name', e.name);
  }
  typeName(type: string): string {
    return translate('market.type.' + type);
  }
}

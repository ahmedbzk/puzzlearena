import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LiveCampaign, LiveService, mediaUrl, pickText } from '../core/live/live.service';
import { I18nService, TranslatePipe } from '../core/i18n/i18n.service';
import { GameIconComponent } from './game-icon.component';
import { MODAL_STYLES } from './modals/modal.styles';

const SEEN_KEY = 'pa.seenCampaigns';

function readSeen(): number[] {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as number[];
  } catch {
    return [];
  }
}

/** "2 gün 4 sa" style time left. */
function left(ms: number, t: (k: string) => string): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return d ? `${d} ${t('time.day')} ${h} ${t('time.hour')}` : h ? `${h} ${t('time.hour')} ${m % 60} ${t('time.min')}` : `${m % 60} ${t('time.min')}`;
}

/**
 * Lobby campaign card (banner, sale and boost campaigns from the admin panel; several
 * rotate) plus the one-time popup campaign, shown once per player.
 */
@Component({
  selector: 'app-campaigns',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (current(); as c) {
      <button class="camp" [class.has-img]="!!c.imageUrl" (click)="open(c)" [style.--img]="c.imageUrl ? 'url(' + media(c.imageUrl) + ')' : null">
        <span class="c-tag">
          @if (c.kind === 'sale' && c.discountPct) {
            {{ 'live.sale' | t: { n: c.discountPct } }}
          } @else if (c.kind === 'sale' && c.bonusPct) {
            {{ 'live.bonus' | t: { n: c.bonusPct } }}
          } @else if (c.kind === 'boost') {
            {{ 'live.boost' | t: { n: c.boostPct / 100 } }}
          } @else {
            <app-icon name="gift" />
          }
        </span>
        <span class="c-text">
          <strong>{{ text(c.title) }}</strong>
          <small>{{ 'live.endsIn' | t: { t: timeLeft(c) } }}</small>
        </span>
        @if (banners().length > 1) {
          <span class="dots">
            @for (b of banners(); track b.id; let i = $index) {
              <i [class.on]="i === index() % banners().length"></i>
            }
          </span>
        }
      </button>
    }

    @if (popup(); as p) {
      <div class="backdrop" (click)="dismiss(p)">
        <div class="panel-box pop" style="--w: 460px" (click)="$event.stopPropagation()">
          <button class="close" (click)="dismiss(p)" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
          @if (p.imageUrl) {
            <img class="pop-img" [src]="media(p.imageUrl)" alt="" draggable="false" />
          }
          <h2 class="title">{{ text(p.title) }}</h2>
          @if (text(p.body); as body) {
            <p class="pop-body">{{ body }}</p>
          }
          <button class="chunky green" (click)="dismiss(p); go(p)">{{ text(p.ctaLabel) || ('common.close' | t) }}</button>
        </div>
      </div>
    }
  `,
  styles: [
    MODAL_STYLES,
    `
      :host { display: block; }
      .camp {
        position: relative;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border: 3px solid rgba(255, 255, 255, 0.18);
        border-radius: 18px;
        text-align: left;
        color: #fff;
        background: linear-gradient(135deg, #e11d48, #7c3aed);
        box-shadow: 0 6px 0 rgba(0, 0, 0, 0.35), 0 10px 20px rgba(0, 0, 0, 0.3);
        overflow: hidden;
        cursor: pointer;
      }
      .camp.has-img {
        background: linear-gradient(90deg, rgba(15, 10, 40, 0.85), rgba(15, 10, 40, 0.2)), var(--img) center / cover no-repeat;
      }
      .c-tag {
        flex-shrink: 0;
        padding: 5px 8px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 900;
        color: #1c1203;
        background: linear-gradient(180deg, #fde047, #f59e0b);
        app-icon { font-size: 20px; vertical-align: -0.2em; }
      }
      .c-text { display: grid; min-width: 0; }
      .c-text strong { font-size: 14px; line-height: 1.15; font-weight: 900; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-shadow: 0 2px 3px rgba(0, 0, 0, 0.4); }
      .c-text small { margin-top: 2px; font-size: 11px; white-space: nowrap; color: rgba(255, 255, 255, 0.8); }
      .dots { position: absolute; right: 10px; bottom: 6px; display: flex; gap: 4px; }
      .dots i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255, 255, 255, 0.35); }
      .dots i.on { background: #fff; }
      .pop { text-align: center; }
      .pop-img { width: 100%; max-height: 220px; object-fit: contain; margin: 4px 0 8px; border-radius: 14px; }
      .pop-body { margin: 8px 0 16px; color: #c7d2fe; line-height: 1.5; white-space: pre-line; }
      .pop .chunky { padding: 12px 28px; font-size: 18px; }
    `,
  ],
})
export class CampaignsComponent implements OnDestroy {
  private live = inject(LiveService);
  private i18n = inject(I18nService);
  private router = inject(Router);

  readonly index = signal(0);
  private seen = signal<number[]>(readSeen());
  private now = signal(Date.now());
  private timer = setInterval(() => {
    this.now.set(Date.now());
    this.index.update((i) => i + 1);
  }, 6000);

  /** Campaigns with a title worth a lobby card. */
  readonly banners = computed(() =>
    this.live.campaigns().filter((c) => c.kind !== 'popup' && c.endsAt > this.now() && pickText(c.title, this.i18n.lang())),
  );
  readonly current = computed(() => {
    const list = this.banners();
    return list.length ? list[this.index() % list.length] : null;
  });
  readonly popup = computed(() => this.live.campaigns().find((c) => c.kind === 'popup' && c.endsAt > this.now() && !this.seen().includes(c.id)) ?? null);

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  text(t: LiveCampaign['title']): string {
    return pickText(t, this.i18n.lang());
  }

  media(url: string): string {
    return mediaUrl(url);
  }

  timeLeft(c: LiveCampaign): string {
    return left(c.endsAt - this.now(), (k) => this.i18n.t(k));
  }

  open(c: LiveCampaign): void {
    if (c.ctaRoute) this.go(c);
    else if (c.kind === 'sale') void this.router.navigateByUrl('/market');
  }

  go(c: LiveCampaign): void {
    if (c.ctaRoute) void this.router.navigateByUrl(c.ctaRoute);
  }

  dismiss(c: LiveCampaign): void {
    const next = [...this.seen().filter((id) => id !== c.id), c.id].slice(-50);
    this.seen.set(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  }
}

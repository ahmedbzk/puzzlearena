import { AfterViewChecked, Component, ElementRef, EventEmitter, OnDestroy, OnInit, Output, ViewChild, computed, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SeasonReward, SeasonService, SeasonTier, SeasonTrack, SeasonView } from '../../core/services/season.service';
import { SoundService } from '../../core/services/sound.service';
import { ShortfallService } from '../../core/services/shortfall.service';
import { MODAL_STYLES } from './modal.styles';
import { TranslatePipe, currentLocale, translate, translateOr } from '../../core/i18n/i18n.service';
import { tierName } from '../../core/tiers';
import { GameIconComponent } from '../game-icon.component';
import { IconsPipe } from '../icons.pipe';
import { NoEmojiPipe } from '../no-emoji.pipe';
import { ConfirmBuyComponent } from './confirm-buy.component';

const GAME_IDS = ['jigsaw', 'sudoku', 'memory'];
const TYPE_IDS = ['coins', 'avatar', 'frame', 'table', 'emote'];
const TRACKS: SeasonTrack[] = ['free', 'premium'];

/** Monthly season pass: 30 tiers, free track on top, premium track below. */
@Component({
  selector: 'app-season-pass-modal',
  standalone: true,
  imports: [ConfirmBuyComponent, GameIconComponent, TranslatePipe, NoEmojiPipe, IconsPipe],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 880px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        @if (season(); as s) {
          <h2 class="title"><app-icon name="seasonpass" /> {{ seasonName(s.key, s.name) }}</h2>
          <p class="subtitle">{{ 'season.endsIn' | t }} <b>{{ remaining() }}</b> · {{ 'season.xpCounts' | t }}</p>

          <div class="head">
            <div class="level">
              <span class="badge" [title]="'season.tier' | t">{{ s.tier }}</span>
              <div class="xp">
                <div class="bar"><div [style.width.%]="progressPct()"></div></div>
                <small>
                  @if (s.tier >= s.maxTier) {
                    {{ 'season.allUnlocked' | t }} · {{ s.xp }} XP
                  } @else {
                    {{ 'season.toNextTier' | t: { n: s.tier + 1 } }} {{ xpIntoTier() }} / {{ s.xpPerTier }} XP
                  }
                </small>
              </div>
            </div>
            @if (s.premium) {
              <span class="premium-on"><app-icon name="premium" /> {{ 'season.premiumOn' | t | noEmoji }}</span>
            } @else {
              <button class="chunky gold unlock" (click)="buyPremium()" [disabled]="busy() === 'premium'">
                <app-icon name="premium" /> {{ 'season.unlockPremium' | t | noEmoji }} · <app-icon name="gem" /> {{ s.premiumPrice }}
              </button>
              @if (askPremium()) {
                <app-confirm-buy [what]="'season.unlockPremium' | t | noEmoji" [price]="s.premiumPrice" currency="gems" [left]="(auth.user()?.gems ?? 0) - s.premiumPrice" [busy]="busy() === 'premium'" (ok)="payPremium()" (cancel)="askPremium.set(false)" />
              }
            }
          </div>

          <div class="track-wrap">
            <div class="labels">
              <span class="lbl">{{ 'season.free' | t }}</span>
              <span class="lbl-gap"></span>
              <span class="lbl prem"><app-icon name="premium" /> Premium</span>
            </div>
            <div class="track" #track>
              @for (t of s.tiers; track t.tier) {
                <div class="col" [class.current]="t.tier === s.tier" [class.locked]="!t.unlocked" [attr.data-tier]="t.tier">
                  <span class="num">{{ t.tier }}</span>
                  @for (tr of tracks; track tr) {
                    @if (reward(t, tr); as r) {
                      <div
                        class="reward {{ r.rarity }}"
                        [class.premium]="tr === 'premium'"
                        [class.ready]="canClaim(t, tr)"
                        [class.claimed]="claimed(t, tr)"
                        [title]="rewardName(r) + ' · ' + typeName(r)"
                      >
                        @if (isSwatch(r)) {
                          <span class="swatch" [class.ring]="r.type === 'frame'" [style.background]="r.value"></span>
                        } @else {
                          <span class="icon">{{ r.value }}</span>
                        }
                        <span class="r-name">{{ r.kind === 'coins' ? r.amount : rewardName(r) }}</span>
                        <small>{{ typeName(r) }}</small>
                        @if (claimed(t, tr)) {
                          <span class="state">{{ 'quests.claimed' | t }}</span>
                        } @else if (canClaim(t, tr)) {
                          <button class="chunky green claim" (click)="claim(t, tr)" [disabled]="busy() !== null">{{ 'quests.claim' | t }}</button>
                        } @else if (tr === 'premium' && !s.premium) {
                          <span class="state dim"><app-icon name="lock" /></span>
                        } @else {
                          <span class="state dim">{{ t.tier * s.xpPerTier }} XP</span>
                        }
                      </div>
                    }
                  }
                </div>
              }
            </div>
          </div>

          @if (s.lastSeason; as last) {
            <div class="last">
              <strong><app-icon name="trophy" /> {{ 'season.lastResults' | t: { name: seasonName(last.key, last.name) } }}</strong>
              <div class="results">
                @for (r of last.results; track r.gameType) {
                  <div class="res">
                    <span>{{ gameName(r.gameType) }}</span>
                    <b>{{ tierName(r.tier) }}</b>
                    <small>{{ 'season.ratingLine' | t: { rating: r.finalRating, peak: r.peakRating } }}</small>
                    <small class="coins">@if (r.rewardCoins > 0) {+{{ r.rewardCoins }} <app-icon name="coin" />} @else { {{ 'season.noRanked' | t }} }</small>
                  </div>
                }
              </div>
            </div>
          }
        } @else if (!error()) {
          <p class="subtitle">{{ 'common.loading' | t }}</p>
        }
        @if (flash(); as f) {
          <div class="flash" [innerHTML]="f | icons"></div>
        }
        @if (error(); as e) {
          <p class="error">{{ e }}</p>
        }
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      .subtitle b { color: var(--text); }
      .head {
        display: flex;
        align-items: center;
        gap: 16px;
        flex-wrap: wrap;
        margin-bottom: 14px;
      }
      .level { flex: 1; min-width: 220px; display: flex; align-items: center; gap: 12px; }
      .badge {
        flex: none;
        width: 52px;
        height: 52px;
        display: grid;
        place-items: center;
        border-radius: 16px;
        font-size: 24px;
        font-weight: 900;
        color: #3b1d00;
        background: linear-gradient(180deg, #ffe066, #f59e0b);
        border-bottom: 4px solid rgba(0, 0, 0, 0.35);
      }
      .xp { flex: 1; small { font-size: 12px; color: var(--text-dim); } }
      .bar {
        height: 12px;
        margin: 2px 0 5px;
        border-radius: 99px;
        background: rgba(0, 0, 0, 0.35);
        overflow: hidden;
        div { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #22d3ee, #4ade80); transition: width 0.4s; }
      }
      .unlock { padding: 12px 18px; font-size: 15px; }
      .premium-on {
        padding: 10px 16px;
        border-radius: 14px;
        font-weight: 900;
        color: #fde68a;
        background: rgba(251, 191, 36, 0.15);
        border: 2px solid rgba(251, 191, 36, 0.5);
      }

      .track-wrap { display: flex; gap: 8px; }
      .labels {
        flex: none;
        width: 22px;
        display: grid;
        grid-template-rows: 1fr 26px 1fr;
        padding-bottom: 10px;
      }
      .lbl {
        writing-mode: vertical-rl;
        transform: rotate(180deg);
        text-align: center;
        font-size: 12px;
        font-weight: 900;
        letter-spacing: 1px;
        color: var(--text-dim);
        &.prem { color: #fbbf24; }
      }
      .track {
        flex: 1;
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding: 4px 2px 10px;
        scroll-behavior: smooth;
      }
      .col {
        flex: none;
        width: 118px;
        display: grid;
        grid-template-rows: 1fr 26px 1fr;
        gap: 6px;
        &.locked .reward:not(.claimed) { opacity: 0.55; }
      }
      .num {
        order: 1;
        display: grid;
        place-items: center;
        border-radius: 99px;
        font-size: 13px;
        font-weight: 900;
        color: var(--text-dim);
        background: rgba(0, 0, 0, 0.3);
      }
      .col:not(.locked) .num { color: #0b0f1f; background: linear-gradient(90deg, #22d3ee, #4ade80); }
      .col.current .num { box-shadow: 0 0 0 2px #fff; }
      .reward {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        min-height: 150px;
        padding: 10px 6px 8px;
        border-radius: 16px;
        text-align: center;
        background: rgba(255, 255, 255, 0.06);
        border: 2px solid rgba(255, 255, 255, 0.08);
        &.premium {
          order: 2;
          background: linear-gradient(180deg, rgba(251, 191, 36, 0.14), rgba(255, 255, 255, 0.04));
          border-color: rgba(251, 191, 36, 0.25);
        }
        &.rare { border-color: rgba(56, 189, 248, 0.55); }
        &.epic { border-color: rgba(168, 85, 247, 0.7); }
        &.legendary { border-color: rgba(251, 191, 36, 0.9); box-shadow: 0 0 14px rgba(251, 191, 36, 0.25); }
        &.priceless { border-color: rgba(255, 95, 210, 0.95); box-shadow: 0 0 16px rgba(255, 95, 210, 0.4); }
        &.ready { border-color: #4ade80; background: rgba(34, 197, 94, 0.14); }
        &.claimed { opacity: 0.5; }
        small { font-size: 11px; color: var(--text-dim); }
      }
      .icon { font-size: 34px; line-height: 44px; }
      .swatch {
        width: 44px;
        height: 44px;
        border-radius: 12px;
        &.ring {
          border-radius: 50%;
          -webkit-mask: radial-gradient(circle, transparent 13px, #000 14px);
          mask: radial-gradient(circle, transparent 13px, #000 14px);
        }
      }
      .r-name { font-size: 13px; font-weight: 900; line-height: 1.15; }
      .state { margin-top: auto; font-size: 12px; font-weight: 900; color: #4ade80; &.dim { color: var(--text-dim); } }
      button.claim { margin-top: auto; padding: 6px 18px; font-size: 14px; }

      .last {
        margin-top: 14px;
        padding: 12px 14px;
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.06);
        strong { display: block; margin-bottom: 8px; }
      }
      .results { display: flex; flex-wrap: wrap; gap: 10px; }
      .res {
        flex: 1;
        min-width: 160px;
        display: grid;
        gap: 2px;
        padding: 10px;
        border-radius: 12px;
        background: rgba(0, 0, 0, 0.25);
        span { font-size: 12px; color: var(--text-dim); }
        b { font-size: 18px; color: #fde68a; }
        small { font-size: 12px; color: var(--text-dim); }
        .coins { color: #4ade80; font-weight: 900; }
      }
      .flash {
        margin-top: 12px;
        padding: 10px;
        border-radius: 12px;
        text-align: center;
        font-weight: 900;
        color: #bbf7d0;
        background: rgba(34, 197, 94, 0.2);
      }
    `,
  ],
})
export class SeasonPassModalComponent implements OnInit, OnDestroy, AfterViewChecked {
  @Output() closed = new EventEmitter<void>();
  /** Fires after a reward claim or premium purchase (e.g. to refresh lobby badges). */
  @Output() changed = new EventEmitter<void>();

  @ViewChild('track') private trackEl?: ElementRef<HTMLElement>;

  private seasons = inject(SeasonService);
  readonly auth = inject(AuthService);
  private sound = inject(SoundService);
  private shortfall = inject(ShortfallService);

  readonly tracks = TRACKS;
  readonly season = signal<SeasonView | null>(null);
  readonly busy = signal<string | null>(null);
  readonly askPremium = signal(false);
  readonly flash = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  private readonly msLeft = signal(0);
  readonly remaining = computed(() => {
    const ms = this.msLeft();
    const d = Math.floor(ms / 86_400_000);
    const h = Math.floor((ms % 86_400_000) / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    return translate(d ? 'season.leftDH' : h ? 'season.leftHM' : 'season.leftM', { d, h, m });
  });
  readonly coins = computed(() => this.auth.user()?.coins ?? 0);
  readonly xpIntoTier = computed(() => {
    const s = this.season();
    return s ? s.xp - s.tier * s.xpPerTier : 0;
  });
  readonly progressPct = computed(() => {
    const s = this.season();
    if (!s) return 0;
    return s.tier >= s.maxTier ? 100 : Math.min(100, (this.xpIntoTier() / s.xpPerTier) * 100);
  });

  private timer?: ReturnType<typeof setInterval>;
  private scrolled = false;

  ngOnInit(): void {
    this.seasons.current().subscribe({
      next: (s) => {
        this.season.set(s);
        this.tick();
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
    this.timer = setInterval(() => this.tick(), 30_000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  /** Once the track is rendered, bring the first claimable (or current) tier into view. */
  ngAfterViewChecked(): void {
    const s = this.season();
    const el = this.trackEl?.nativeElement;
    if (this.scrolled || !s || !el) return;
    this.scrolled = true;
    const target = s.tiers.find((t) => this.canClaim(t, 'free') || this.canClaim(t, 'premium'))?.tier ?? Math.max(1, s.tier);
    const col = el.querySelector<HTMLElement>(`[data-tier="${target}"]`);
    if (col) el.scrollLeft = Math.max(0, col.offsetLeft - el.offsetLeft - 130);
  }

  reward(t: SeasonTier, track: SeasonTrack): SeasonReward {
    return track === 'free' ? t.free : t.premium;
  }

  claimed(t: SeasonTier, track: SeasonTrack): boolean {
    return track === 'free' ? t.freeClaimed : t.premiumClaimed;
  }

  canClaim(t: SeasonTier, track: SeasonTrack): boolean {
    if (!t.unlocked || this.claimed(t, track)) return false;
    return track === 'free' || !!this.season()?.premium;
  }

  isSwatch(r: SeasonReward): boolean {
    return r.type === 'frame' || r.type === 'table';
  }

  /** Reward name from the server (Turkish), translated by item id in other languages. */
  rewardName(r: SeasonReward): string {
    return r.kind === 'coins' ? translateOr('market.coinsN', r.name, { n: r.amount ?? 0 }) : translateOr('item.' + r.itemId + '.name', r.name);
  }

  typeName(r: SeasonReward): string {
    return TYPE_IDS.includes(r.type) ? translate('season.type.' + r.type) : r.type;
  }

  readonly tierName = tierName;

  /** The server names seasons in Turkish ("Sezon Aralık 2026"); other languages rebuild it from the key "2026-12". */
  seasonName(key: string, serverName: string): string {
    const [year, month] = key.split('-').map(Number);
    if (!year || !month) return serverName;
    const monthName = new Date(year, month - 1, 1).toLocaleString(currentLocale(), { month: 'long' });
    return translateOr('season.name', serverName, { month: monthName, year });
  }

  gameName(id: string): string {
    return GAME_IDS.includes(id) ? translate('game.' + id + '.name') : id;
  }

  claim(t: SeasonTier, track: SeasonTrack): void {
    this.busy.set(`${t.tier}${track}`);
    this.error.set(null);
    this.seasons.claim(t.tier, track).subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.season.set(res.season);
        const r = res.reward;
        this.flash.set(r.kind === 'coins' ? `+${r.amount} 🪙` : translate('season.newItem', { type: this.typeName(r).toLocaleLowerCase(currentLocale()), name: this.rewardName(r) }));
        this.sound.board();
        this.busy.set(null);
        this.changed.emit();
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(null);
      },
    });
  }

  buyPremium(): void {
    const price = this.season()?.premiumPrice ?? 0;
    if (!this.shortfall.check({ currency: 'gems', price, onRetry: () => this.buyPremium() })) return;
    this.askPremium.set(true);
  }

  /** "Evet, satın al" in the are-you-sure window. */
  payPremium(): void {
    this.busy.set('premium');
    this.error.set(null);
    this.seasons.buyPremium().subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.season.set(res.season);
        this.askPremium.set(false);
        this.flash.set(translate('season.premiumUnlocked'));
        this.sound.win();
        this.busy.set(null);
        this.changed.emit();
      },
      error: (e) => {
        this.askPremium.set(false);
        this.error.set(errorMessage(e));
        this.busy.set(null);
      },
    });
  }

  private tick(): void {
    const s = this.season();
    if (!s) return;
    this.msLeft.set(Math.max(0, s.endsAt - Date.now()));
  }
}

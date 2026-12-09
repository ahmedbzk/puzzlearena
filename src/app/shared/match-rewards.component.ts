import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { GameId, UserProfile } from '../core/api/api.service';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { HapticsService } from '../core/services/haptics.service';
import { SoundService } from '../core/services/sound.service';
import { tierName, tierStyle } from '../core/tiers';
import { GameIconComponent } from './game-icon.component';

/** What every end screen gets back from the server (bot match REST or arena match:end). */
export interface RewardResult {
  xpGained: number;
  coinsGained: number;
  ratingChange: number | null;
  ratingAfter: number;
  tierChanged: { from: string; to: string } | null;
  levelUp: number | null;
  practice?: boolean;
}

/** Same rule as server/src/users/progression.ts: level n needs 100·n(n-1)/2 total XP. */
const xpForLevel = (level: number) => (100 * level * (level - 1)) / 2;
const levelFromXp = (xp: number) => Math.floor((1 + Math.sqrt(1 + (8 * xp) / 100)) / 2);

/** Tier floors, same as the server's TIERS. */
const TIER_MINS = [0, 1100, 1250, 1400, 1600];
const TIER_NAMES = ['Bronz', 'Gümüş', 'Altın', 'Platin', 'Elmas'];
function tierRange(rating: number): { min: number; next: number | null; nextName: string | null } {
  let i = 0;
  TIER_MINS.forEach((m, k) => {
    if (rating >= m) i = k;
  });
  return { min: TIER_MINS[i], next: TIER_MINS[i + 1] ?? null, nextName: TIER_NAMES[i + 1] ?? null };
}

const XP_MS = 1300;
const COIN_START = 350;
const COIN_MS = 1000;
const RATING_START = 700;
const RATING_MS = 1000;

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

interface Goal {
  icon: string;
  text: string;
  params: Record<string, string | number>;
}

/**
 * The reward part of a match's end screen: the XP bar fills (and wraps on a level up),
 * gold counts up with coins popping out, the league bar moves, and below it what the
 * next goal is and roughly how many matches it takes.
 */
@Component({
  selector: 'app-match-rewards',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!result().practice) {
      <div class="row xp" [class.flash]="levelFlash()">
        <span class="lvl">{{ 'rw.lv' | t: { n: shownLevel() } }}</span>
        <span class="track">
          <span class="fill" [style.width.%]="xpPct()"></span>
          <span class="num">{{ shownXpInLevel() }} / {{ shownLevelSpan() }}</span>
        </span>
        <span class="gain">+{{ xpCount() }} XP</span>
        @if (levelFlash()) {
          <span class="burst">{{ 'rw.levelUp' | t: { n: shownLevel() } }}</span>
        }
      </div>

      <div class="row gold">
        <span class="coin-ico" [class.bump]="coinBump()"><app-icon name="coin" /></span>
        <span class="gain big">+{{ coinCount() }}</span>
        <span class="total">{{ 'rw.balance' | t: { n: coinTotal() } }}</span>
        @for (c of coinBits; track c) {
          <span class="bit" [style.--a.deg]="c * 51" [style.animation-delay.ms]="COIN_START + c * 70"><app-icon name="coin" /></span>
        }
      </div>
    }

    @if (rating(); as rt) {
      <div class="row league" [class.up]="rt.change >= 0" [class.down]="rt.change < 0" [style.--c]="rt.color">
        <span class="t-ico"><app-icon [name]="rt.art" /></span>
        <span class="track">
          <span class="fill" [style.width.%]="ratingPct()"></span>
          <span class="num">{{ shownRating() }}</span>
        </span>
        <span class="gain">{{ rt.change >= 0 ? '▲ +' + rt.change : '▼ ' + rt.change }}</span>
      </div>
      @if (result().tierChanged; as t) {
        <div class="tier-banner" [style.--c]="rt.color">
          <app-icon [name]="rt.art" />
          {{ (rt.change >= 0 ? 'rw.promoted' : 'rw.demoted') | t: { tier: tierLabel(t.to) } }}
        </div>
      }
    }

    @if (goals().length) {
      <div class="goals">
        <small>{{ 'rw.next' | t }}</small>
        @for (g of goals(); track g.text) {
          <span class="goal"><app-icon [name]="g.icon" /> {{ g.text | t: g.params }}</span>
        }
      </div>
    }
  `,
  styles: [
    `
      :host { display: flex; flex-direction: column; gap: 9px; flex-basis: 100%; width: 100%; margin-top: 10px; text-align: left; }
      .row { position: relative; display: flex; align-items: center; gap: 8px; }
      .track {
        position: relative;
        flex: 1;
        height: 20px;
        border-radius: 99px;
        background: linear-gradient(180deg, #161a36, #2a3058);
        border: 2px solid rgba(203, 213, 225, 0.4);
        box-shadow: inset 0 3px 5px rgba(0, 0, 0, 0.5);
        overflow: hidden;
      }
      .fill {
        position: absolute;
        inset: 0 auto 0 0;
        border-radius: 99px;
        background: linear-gradient(180deg, #ffe08a, #fbbf24 55%, #d97706);
        box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.55);
      }
      .num {
        position: relative;
        display: block;
        text-align: center;
        font-size: 11px;
        font-weight: 900;
        line-height: 16px;
        color: #fff;
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
      }
      .lvl {
        flex: none;
        min-width: 50px;
        padding: 3px 8px;
        border-radius: 10px;
        text-align: center;
        font-size: 12px;
        font-weight: 900;
        color: #7a3e00;
        background: linear-gradient(180deg, #fff3a0, #ffd43b 48%, #f5a400);
        box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.7), 0 3px 0 #b86a00;
      }
      .gain { flex: none; min-width: 64px; text-align: right; font-weight: 900; font-size: 14px; color: #fde68a; font-variant-numeric: tabular-nums; }
      .xp.flash .lvl { animation: lvlpop 0.6s ease-out; }
      .xp.flash .fill { background: linear-gradient(180deg, #fff, #fde68a); }
      .burst {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        padding: 2px 12px;
        border-radius: 99px;
        font-weight: 900;
        font-size: 14px;
        white-space: nowrap;
        color: #3b1d00;
        background: #fbbf24;
        box-shadow: 0 4px 14px rgba(251, 191, 36, 0.6);
        animation: rise 1.6s ease-out forwards;
        pointer-events: none;
      }
      .gold { padding: 4px 0; }
      .coin-ico { font-size: 28px; line-height: 1; transition: transform 0.08s; }
      .coin-ico.bump { transform: scale(1.18); }
      .gold .big { min-width: 0; text-align: left; font-size: 22px; color: #fef08a; text-shadow: 0 2px 0 rgba(120, 60, 0, 0.6); }
      .total { margin-left: auto; font-size: 12px; font-weight: 700; color: var(--text-dim); font-variant-numeric: tabular-nums; }
      .bit {
        position: absolute;
        left: 6px;
        top: 6px;
        font-size: 16px;
        opacity: 0;
        pointer-events: none;
        animation: spray 0.9s ease-out forwards;
      }
      .league .t-ico { font-size: 26px; line-height: 1; }
      .league .fill { background: linear-gradient(180deg, color-mix(in srgb, var(--c) 60%, #fff), var(--c)); }
      .league.up .gain { color: #86efac; }
      .league.down .gain { color: #fda4af; }
      .tier-banner {
        align-self: center;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 5px 14px;
        border-radius: 99px;
        font-weight: 900;
        color: var(--c);
        background: color-mix(in srgb, var(--c) 18%, transparent);
        border: 2px solid color-mix(in srgb, var(--c) 55%, transparent);
        animation: lvlpop 0.6s ease-out 1.6s both;
        app-icon { font-size: 22px; }
      }
      .goals { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 2px; }
      .goals small { width: 100%; font-size: 11px; font-weight: 800; letter-spacing: 0.6px; text-transform: uppercase; color: var(--text-dim); }
      .goal {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 700;
        background: rgba(255, 255, 255, 0.07);
        border: 1px solid rgba(255, 255, 255, 0.1);
        app-icon { font-size: 16px; }
      }
      @keyframes lvlpop { 0% { transform: scale(1); } 40% { transform: scale(1.3); } 100% { transform: scale(1); } }
      @keyframes rise { 0% { opacity: 0; transform: translate(-50%, -50%) scale(0.6); } 15% { opacity: 1; transform: translate(-50%, -50%) scale(1.15); } 80% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -90%) scale(1); } }
      @keyframes spray {
        0% { opacity: 0; transform: rotate(var(--a)) translateX(0); }
        20% { opacity: 1; }
        100% { opacity: 0; transform: rotate(var(--a)) translateX(46px) rotate(calc(-1 * var(--a))); }
      }
      @media (prefers-reduced-motion: reduce) { .bit, .burst { display: none; } }
    `,
  ],
})
export class MatchRewardsComponent implements OnInit, OnDestroy {
  readonly result = input.required<RewardResult>();
  readonly user = input.required<UserProfile>();
  readonly game = input.required<GameId>();

  private haptics = inject(HapticsService);
  private sound = inject(SoundService);
  readonly COIN_START = COIN_START;
  readonly tierLabel = tierName;

  /** 0 → 1 along the whole sequence (milliseconds since the screen opened). */
  private readonly t = signal(0);
  private raf = 0;
  private startedAt = 0;
  private lastLevel = 0;
  private lastCoin = 0;
  readonly levelFlash = signal(false);
  readonly coinBump = signal(false);

  // ---------------------------------------------------------------- XP

  private readonly xpAfter = computed(() => this.user().xp);
  private readonly xpBefore = computed(() => Math.max(0, this.xpAfter() - this.result().xpGained));
  private readonly xpNow = computed(() => this.xpBefore() + (this.xpAfter() - this.xpBefore()) * ease(this.t() / XP_MS));
  readonly shownLevel = computed(() => levelFromXp(this.xpNow()));
  readonly shownLevelSpan = computed(() => xpForLevel(this.shownLevel() + 1) - xpForLevel(this.shownLevel()));
  readonly shownXpInLevel = computed(() => Math.floor(this.xpNow() - xpForLevel(this.shownLevel())));
  readonly xpPct = computed(() => (100 * this.shownXpInLevel()) / this.shownLevelSpan());
  readonly xpCount = computed(() => Math.round(this.result().xpGained * ease(this.t() / XP_MS)));

  // ---------------------------------------------------------------- gold

  private readonly coinT = computed(() => ease((this.t() - COIN_START) / COIN_MS));
  readonly coinCount = computed(() => Math.round(this.result().coinsGained * this.coinT()));
  readonly coinTotal = computed(() => (this.user().coins - this.result().coinsGained + this.coinCount()).toLocaleString());
  /** A few coins spray out of the icon (none when nothing was won). */
  get coinBits(): number[] {
    const n = Math.min(7, this.result().coinsGained);
    return Array.from({ length: n }, (_, i) => i);
  }

  // ---------------------------------------------------------------- league

  readonly rating = computed(() => {
    const r = this.result();
    if (r.ratingChange === null) return null;
    const style = tierStyle(this.user().games[this.game()]?.tier);
    return { before: r.ratingAfter - r.ratingChange, after: r.ratingAfter, change: r.ratingChange, color: style.color, art: style.art };
  });
  private readonly ratingNow = computed(() => {
    const rt = this.rating();
    if (!rt) return 0;
    return rt.before + (rt.after - rt.before) * ease((this.t() - RATING_START) / RATING_MS);
  });
  readonly shownRating = computed(() => Math.round(this.ratingNow()));
  readonly ratingPct = computed(() => {
    const now = this.ratingNow();
    const { min, next } = tierRange(now);
    if (next === null) return 100;
    return Math.max(3, Math.min(100, (100 * (now - min)) / (next - min)));
  });

  // ---------------------------------------------------------------- next goals

  readonly goals = computed<Goal[]>(() => {
    const u = this.user();
    const r = this.result();
    const out: Goal[] = [];
    const perMatch = (gain: number, left: number) => (gain > 0 ? Math.max(1, Math.ceil(left / gain)) : null);

    const xpLeft = u.nextLevelXp - u.xp;
    const xpMatches = perMatch(r.xpGained, xpLeft);
    out.push({
      icon: 'shieldlevel',
      text: xpMatches ? 'rw.goalLevelN' : 'rw.goalLevel',
      params: { level: u.level + 1, xp: xpLeft, n: xpMatches ?? 0 },
    });

    const g = u.games[this.game()];
    if (g && !g.rankedUnlocked) {
      out.push({ icon: 'lock', text: 'rw.goalRanked', params: { n: Math.max(1, g.unrankedRequired - g.unrankedPlayed) } });
    } else if (g && g.nextTierMin !== null) {
      const { nextName } = tierRange(g.rating);
      const left = g.nextTierMin - g.rating;
      const n = r.ratingChange !== null && r.ratingChange > 0 ? perMatch(r.ratingChange, left) : null;
      out.push({
        icon: tierStyle(nextName).art,
        text: n ? 'rw.goalTierN' : 'rw.goalTier',
        params: { tier: tierName(nextName), pts: left, n: n ?? 0 },
      });
    }
    return out;
  });

  // ---------------------------------------------------------------- animation

  ngOnInit(): void {
    this.lastLevel = levelFromXp(this.xpBefore());
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const total = Math.max(XP_MS, COIN_START + COIN_MS, this.rating() ? RATING_START + RATING_MS : 0);
    if (reduced) {
      this.t.set(total);
      if (this.result().levelUp) this.levelFlash.set(true);
      return;
    }
    this.startedAt = performance.now();
    const step = () => {
      const t = performance.now() - this.startedAt;
      this.t.set(t);
      this.onFrame();
      if (t < total) this.raf = requestAnimationFrame(step);
    };
    // Let the result card pop in first.
    this.raf = requestAnimationFrame(() => {
      this.startedAt = performance.now() + 250;
      step();
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
  }

  private onFrame(): void {
    const level = this.shownLevel();
    if (level > this.lastLevel) {
      this.lastLevel = level;
      this.levelFlash.set(true);
      this.sound.board();
      this.haptics.play('celebrate');
    }
    const coins = this.coinCount();
    if (coins !== this.lastCoin) {
      this.lastCoin = coins;
      this.coinBump.set(true);
      this.haptics.play('tick');
      setTimeout(() => this.coinBump.set(false), 70);
    }
  }
}

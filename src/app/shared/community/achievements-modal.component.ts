import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { Achievement, CommunityService } from '../../core/services/community.service';
import { AuthService } from '../../core/services/auth.service';
import { errorMessage } from '../../core/api/api.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from '../modals/modal.styles';

/** Icon per achievement (drawn icon set). */
export const ACH_ICONS: Record<string, string> = {
  veteran: 'swords',
  winner: 'trophy',
  jigsaw: 'jigsaw',
  sudoku: 'sudoku',
  memory: 'memory',
  online: 'swords',
  royale: 'crown',
  level: 'shieldlevel',
  streak: 'calendar',
  social: 'friends',
  collector: 'basket',
  daily: 'gift',
  quests: 'scroll',
  inviter: 'friends',
};

/** Başarımlar: tiered badges counted from what the player already did; every tier pays once. */
@Component({
  selector: 'app-achievements-modal',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box" style="--w: 640px" (click)="$event.stopPropagation()">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h2 class="title"><app-icon name="trophy" /> {{ 'comm.achTitle' | t }}</h2>
        <p class="subtitle">{{ 'comm.achSubtitle' | t: { done: doneTiers(), total: totalTiers() } }}</p>
        <p class="sc-note">📌 {{ 'comm.showcaseNote' | t: { n: showcase().length } }}</p>
        <ul class="list">
          @for (a of list(); track a.id) {
            <li [class.ready]="a.ready" [class.complete]="a.reached === a.total">
              <span class="ico"><app-icon [name]="icon(a.id)" /></span>
              <div class="body">
                <div class="top">
                  <b>{{ 'comm.ach.' + a.id | t }}</b>
                  @if (hasClaimed(a)) {
                    <button class="pin" [class.on]="showcase().includes(a.id)" [disabled]="busy()" (click)="togglePin(a.id)" [title]="'comm.showcasePin' | t">📌</button>
                  }
                  <span class="stars">
                    @for (t of a.tiers; track t.tier) {
                      <i [class.on]="t.reached">★</i>
                    }
                  </span>
                </div>
                <small>{{ 'comm.achDesc.' + a.id | t: { n: next(a)?.target ?? a.tiers[a.tiers.length - 1].target } }}</small>
                @if (next(a); as t) {
                  <div class="bar"><span [style.width.%]="pct(a.value, t.target)"></span><em>{{ a.value }} / {{ t.target }}</em></div>
                } @else {
                  <div class="bar full"><span style="width: 100%"></span><em>✓ {{ 'comm.achComplete' | t }}</em></div>
                }
              </div>
              @if (claimable(a); as t) {
                <button class="chunky gold" [disabled]="busy()" (click)="claim(a, t.tier)">
                  <span><app-icon name="coin" /> {{ t.coins }}</span>
                  @if (t.gems) { <span><app-icon name="gem" /> {{ t.gems }}</span> }
                </button>
              } @else {
                @if (next(a); as t) {
                  <span class="reward">
                    <span><app-icon name="coin" /> {{ t.coins }}</span>
                    @if (t.gems) { <span><app-icon name="gem" /> {{ t.gems }}</span> }
                  </span>
                }
              }
            </li>
          } @empty {
            <li class="empty">{{ 'common.loading' | t }}</li>
          }
        </ul>
        @if (error(); as e) {
          <p class="error">{{ e }}</p>
        }
      </div>
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; max-height: min(560px, calc(calc(var(--vh) * 100) - 200px)); overflow-y: auto; }
      .list li { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 16px; background: rgba(255, 255, 255, 0.05); border: 2px solid transparent; }
      .list li.ready { border-color: rgba(251, 191, 36, 0.7); background: rgba(251, 191, 36, 0.1); }
      .list li.complete { opacity: 0.75; }
      .list li.empty { justify-content: center; color: var(--text-dim); }
      .ico { font-size: 36px; line-height: 0; }
      .body { flex: 1; min-width: 0; display: grid; gap: 3px; }
      .top { display: flex; align-items: center; gap: 8px; b { font-size: 15px; } }
      .stars { font-size: 13px; letter-spacing: 1px; color: rgba(255, 255, 255, 0.2); i { font-style: normal; } i.on { color: #fbbf24; text-shadow: 0 0 6px rgba(251, 191, 36, 0.6); } }
      .body small { font-size: 12px; color: var(--text-dim); }
      .bar { position: relative; height: 16px; border-radius: 99px; background: rgba(0, 0, 0, 0.35); overflow: hidden; }
      .bar span { position: absolute; inset: 0 auto 0 0; border-radius: 99px; background: linear-gradient(90deg, #7c5cff, #38bdf8); }
      .bar.full span { background: linear-gradient(90deg, #16a34a, #4ade80); }
      .bar em { position: relative; display: block; text-align: center; font-size: 11px; font-style: normal; font-weight: 900; line-height: 16px; }
      .chunky, .reward { display: grid; gap: 2px; justify-items: center; min-width: 84px; padding: 6px 10px; font-size: 14px; font-weight: 900; span { display: inline-flex; align-items: center; gap: 3px; } app-icon { font-size: 18px; } }
      .chunky { cursor: pointer; }
      .reward { color: var(--text-dim); opacity: 0.8; }
      .sc-note { margin: -10px 0 12px; text-align: center; font-size: 12px; color: var(--text-dim); }
      .pin { border: none; background: none; cursor: pointer; font-size: 15px; padding: 0 4px; filter: grayscale(1); opacity: 0.45; transition: transform 0.12s; }
      .pin.on { filter: none; opacity: 1; transform: rotate(-12deg) scale(1.15); }
    `,
  ],
})
export class AchievementsModalComponent implements OnInit {
  @Output() closed = new EventEmitter<void>();
  private community = inject(CommunityService);
  private auth = inject(AuthService);

  readonly list = signal<Achievement[]>([]);
  /** Picked for the player card (at most 3). */
  readonly showcase = signal<string[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.community.achievements().subscribe({
      next: (b) => this.apply(b),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  hasClaimed(a: Achievement): boolean {
    return a.tiers.some((t) => t.claimed);
  }

  togglePin(id: string): void {
    const cur = this.showcase();
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-3);
    this.busy.set(true);
    this.community.setShowcase(next).subscribe({
      next: () => {
        this.showcase.set(next);
        this.busy.set(false);
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }

  private apply(b: { achievements: Achievement[]; ready: number; showcase?: string[] }): void {
    if (b.showcase) this.showcase.set(b.showcase);
    // Something to take first, then the rest in their usual order.
    this.list.set([...b.achievements].sort((x, y) => Number(y.ready > 0) - Number(x.ready > 0)));
    this.community.achievementsReady.set(b.ready);
  }

  icon(id: string): string {
    return ACH_ICONS[id] ?? 'trophy';
  }

  next(a: Achievement) {
    return a.tiers.find((t) => !t.reached) ?? null;
  }

  claimable(a: Achievement) {
    return a.tiers.find((t) => t.reached && !t.claimed) ?? null;
  }

  pct(value: number, target: number): number {
    return Math.min(100, Math.round((value / target) * 100));
  }

  doneTiers(): number {
    return this.list().reduce((s, a) => s + a.reached, 0);
  }

  totalTiers(): number {
    return this.list().reduce((s, a) => s + a.total, 0);
  }

  claim(a: Achievement, tier: number): void {
    this.busy.set(true);
    this.error.set(null);
    this.community.claimAchievement(a.id, tier).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.auth.setUser(r.user);
        this.apply(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

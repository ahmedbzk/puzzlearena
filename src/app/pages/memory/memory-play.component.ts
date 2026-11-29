import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, SubmitMatchResponse, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { BotRace, Racer } from '../../core/race/bot-race';
import { EmoteChannel } from '../../core/race/emote-channel';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { MemoryCard, createDeck, deckSize } from '../../games/memory/memory-deck';

type Phase = 'countdown' | 'playing' | 'finished';
type SaveState =
  | { kind: 'saving' }
  | { kind: 'saved'; res: SubmitMatchResponse }
  | { kind: 'error'; message: string };

const MISMATCH_MS = 750;
const GAP = 10;

/** Memory cards race: same shuffled deck for everyone, find all pairs first. */
@Component({
  selector: 'app-memory-play',
  standalone: true,
  imports: [EmoteBarComponent],
  templateUrl: './memory-play.component.html',
  styleUrls: ['../play/play.component.scss', './memory-play.component.scss'],
})
export class MemoryPlayComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('board', { static: true }) boardRef!: ElementRef<HTMLDivElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly sound = inject(SoundService);

  readonly phase = signal<Phase>('countdown');
  readonly countdown = signal('3');
  readonly deck = signal<MemoryCard[]>([]);
  readonly open = signal<number[]>([]);
  readonly matched = signal<Set<number>>(new Set());
  readonly moves = signal(0);
  readonly elapsed = signal(0);
  readonly racers = signal<Racer[]>([]);
  readonly toast = signal<string | null>(null);
  readonly result = signal<{ placement: number; timeMs: number; standings: Racer[] } | null>(null);
  readonly save = signal<SaveState>({ kind: 'saving' });
  readonly cardW = signal(100);

  readonly ranked = signal(false);
  readonly emotes = new EmoteChannel();
  readonly size = signal(deckSize(16));
  readonly pairs = computed(() => this.size().cards / 2);
  readonly found = computed(() => this.matched().size / 2);
  readonly progress = computed(() => this.found() / this.pairs());
  readonly timeText = computed(() => formatTime(this.elapsed()));
  readonly tableBackground = computed(() => this.auth.user()?.table?.value ?? null);
  readonly savedResult = computed(() => {
    const s = this.save();
    return s.kind === 'saved' ? s.res : null;
  });
  readonly saveError = computed(() => {
    const s = this.save();
    return s.kind === 'error' ? s.message : null;
  });

  readonly format = formatTime;
  readonly tier = tierStyle;
  readonly medal = (place: number): string => ['🥇', '🥈', '🥉'][place - 1] ?? '🏅';

  private seed = 0;
  private bots?: BotRace;
  private startAt = 0;
  private startedAt = new Date();
  private locked = false;
  private timer?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private announced = new Set<string>();
  private resizeObserver?: ResizeObserver;

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.size.set(deckSize(Number(q.get('kart')) || 16));
    this.seed = Number(q.get('seed')) || randomSeed();
    this.ranked.set(q.get('ranked') === '1');

    const u = this.auth.user();
    if (this.ranked() && !this.auth.restoring() && (!u || !u.games.memory.rankedUnlocked || !this.size().rankedAllowed)) {
      this.router.navigate(['/oyun', 'memory']);
      return;
    }

    this.deck.set(createDeck(this.seed, this.size().cards));
    const speed = this.ranked() ? Math.min(1.2, Math.max(0.75, 1000 / (u?.games.memory.rating ?? 1000))) : 1;
    this.bots = new BotRace(this.seed, this.pairs(), 3, speed);
    this.refreshRacers(null);
    this.runCountdown();
  }

  ngAfterViewInit(): void {
    this.resizeObserver = new ResizeObserver(() => this.fitCards());
    this.resizeObserver.observe(this.boardRef.nativeElement);
    this.fitCards();
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.timeouts.forEach(clearTimeout);
    this.resizeObserver?.disconnect();
    this.emotes.dispose();
  }

  sendEmote(emoji: string): void {
    this.emotes.show('me', emoji);
    this.emotes.playerSent(this.bots?.racers.filter((b) => b.finishedAt === null) ?? []);
  }

  // ------------------------------------------------------------ cards

  isUp(i: number): boolean {
    return this.open().includes(i) || this.matched().has(i);
  }

  flip(card: MemoryCard): void {
    if (this.phase() !== 'playing' || this.locked || this.isUp(card.index)) return;
    const open = [...this.open(), card.index];
    this.open.set(open);
    this.sound.pickUp();
    if (open.length < 2) return;

    this.moves.update((m) => m + 1);
    const [a, b] = open.map((i) => this.deck()[i]);
    if (a.pairId === b.pairId) {
      const next = new Set(this.matched());
      next.add(a.index).add(b.index);
      this.matched.set(next);
      this.open.set([]);
      this.sound.join();
      if (next.size === this.deck().length) this.finish();
    } else {
      this.locked = true;
      this.timeouts.push(
        setTimeout(() => {
          this.open.set([]);
          this.locked = false;
        }, MISMATCH_MS),
      );
    }
  }

  /** Largest card (3:4) that lets the whole grid fit the board area. */
  private fitCards(): void {
    const el = this.boardRef?.nativeElement;
    if (!el) return;
    const { cols, rows } = this.size();
    const w = (el.clientWidth - (cols - 1) * GAP) / cols;
    const h = (el.clientHeight - (rows - 1) * GAP) / rows;
    this.cardW.set(Math.max(40, Math.floor(Math.min(w, h * 0.75, 150))));
  }

  // ------------------------------------------------------------ match flow

  home(): void {
    this.router.navigate(['/oyun', 'memory']);
  }

  playAgain(): void {
    const params = this.route.snapshot.queryParams;
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/hafiza'], { queryParams: { ...params, seed: randomSeed() } }));
  }

  openMatch(id: number): void {
    this.router.navigate(['/mac', id]);
  }

  private runCountdown(): void {
    const steps = ['3', '2', '1', 'BAŞLA!'];
    steps.forEach((label, i) =>
      this.timeouts.push(
        setTimeout(() => {
          this.countdown.set(label);
          this.sound.countdown(i === steps.length - 1);
          if (i === steps.length - 1) this.begin();
        }, i * 800),
      ),
    );
  }

  private begin(): void {
    this.phase.set('playing');
    this.startAt = performance.now();
    this.startedAt = new Date();
    this.timer = setInterval(() => this.tick(), 100);
  }

  private tick(): void {
    const now = performance.now() - this.startAt;
    this.elapsed.set(now);
    this.bots?.update(now);
    this.refreshRacers(null);
    for (const bot of this.bots?.racers ?? []) {
      if (bot.finishedAt !== null && !this.announced.has(bot.id)) {
        this.announced.add(bot.id);
        this.emotes.botFinished(bot);
        this.showToast(`${bot.avatar} ${bot.name} bitirdi! (${formatTime(bot.finishedAt)})`);
      }
    }
  }

  private finish(): void {
    if (this.phase() === 'finished') return;
    clearInterval(this.timer);
    const timeMs = performance.now() - this.startAt;
    this.elapsed.set(timeMs);
    this.bots?.update(timeMs);
    const standings = this.refreshRacers(timeMs);
    const placement = standings.findIndex((r) => r.isPlayer) + 1;
    this.phase.set('finished');
    this.submit(standings, timeMs);
    this.timeouts.push(
      setTimeout(() => {
        if (placement === 1) this.sound.win();
        else this.sound.lose();
        this.result.set({ placement, timeMs, standings });
      }, 900),
    );
  }

  private submit(standings: Racer[], timeMs: number): void {
    this.api
      .submitMatch({
        gameType: 'memory',
        ranked: this.ranked(),
        mode: this.size().cards,
        pieceCount: this.size().cards,
        seed: this.seed,
        picture: 'cards',
        startedAt: this.startedAt.toISOString(),
        stats: { moves: this.moves(), previewUsed: false, ghostUsed: false, edgesUsed: false },
        standings: standings.map((r) => ({
          isPlayer: r.isPlayer,
          name: r.name,
          avatar: r.avatar,
          finishedAt: r.isPlayer ? Math.round(timeMs) : r.finishedAt === null ? null : Math.round(r.finishedAt),
          progress: Math.min(1, Math.max(0, r.progress)),
        })),
      })
      .subscribe({
        next: (res) => {
          this.save.set({ kind: 'saved', res });
          this.auth.setUser(res.user);
        },
        error: (err) => this.save.set({ kind: 'error', message: errorMessage(err) }),
      });
  }

  private refreshRacers(playerFinishedAt: number | null): Racer[] {
    const u = this.auth.user();
    const me: Racer = {
      id: 'me',
      name: u?.username ?? 'Sen',
      avatar: u?.avatar ?? '😎',
      color: '#34d399',
      isPlayer: true,
      progress: this.progress(),
      finishedAt: playerFinishedAt,
    };
    const all = [me, ...(this.bots?.racers ?? []).map((r) => ({ ...r }))];
    all.sort((a, b) => {
      if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
      if (a.finishedAt !== null) return -1;
      if (b.finishedAt !== null) return 1;
      return b.progress - a.progress;
    });
    this.racers.set(all);
    return all;
  }

  private showToast(text: string): void {
    this.toast.set(text);
    this.timeouts.push(setTimeout(() => this.toast.set(null), 2600));
  }
}

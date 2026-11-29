import { AfterViewInit, Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, SubmitMatchResponse, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { AuthService } from '../../core/services/auth.service';
import { ART_THEMES, ArtThemeId, coverImageToCanvas, createArtCanvas } from '../../core/art/procedural-art';
import { BotRace, Racer } from '../../core/race/bot-race';
import { EmoteChannel } from '../../core/race/emote-channel';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { GAME_MODES, GameSetupService } from '../../core/services/game-setup.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';
import { createJigsawLayout } from '../../games/jigsaw/core/jigsaw-layout';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { JigsawEngine } from '../../games/jigsaw/render/jigsaw-engine';

type Phase = 'loading' | 'countdown' | 'playing' | 'finished';

interface MatchResult {
  placement: number;
  timeMs: number;
  standings: Racer[];
}

/** What happened to the result on the server. */
type SaveState =
  | { kind: 'guest' }
  | { kind: 'saving' }
  | { kind: 'saved'; res: SubmitMatchResponse }
  | { kind: 'error'; message: string };

@Component({
  selector: 'app-play',
  standalone: true,
  imports: [EmoteBarComponent],
  templateUrl: './play.component.html',
  styleUrl: './play.component.scss',
})
export class PlayComponent implements AfterViewInit, OnDestroy {
  @ViewChild('stage', { static: true }) stageRef!: ElementRef<HTMLDivElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private zone = inject(NgZone);
  private setup = inject(GameSetupService);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly sound = inject(SoundService);

  readonly phase = signal<Phase>('loading');
  readonly countdown = signal<string>('3');
  readonly elapsed = signal(0);
  readonly connected = signal(0);
  readonly totalSteps = signal(1);
  readonly pieceCount = signal(0);
  readonly modeName = signal('');
  readonly pictureName = signal('');
  readonly previewUrl = signal<string | null>(null);
  readonly showPreview = signal(false);
  readonly ghost = signal(false);
  readonly racers = signal<Racer[]>([]);
  readonly toast = signal<string | null>(null);
  readonly result = signal<MatchResult | null>(null);
  readonly save = signal<SaveState>({ kind: 'guest' });
  readonly savedResult = computed(() => {
    const s = this.save();
    return s.kind === 'saved' ? s.res : null;
  });
  readonly saveError = computed(() => {
    const s = this.save();
    return s.kind === 'error' ? s.message : null;
  });

  readonly ranked = signal(false);
  readonly emotes = new EmoteChannel();
  readonly tableBackground = computed(() => this.auth.user()?.table?.value ?? null);
  readonly tier = tierStyle;

  readonly progress = computed(() => this.connected() / this.totalSteps());
  readonly timeText = computed(() => formatTime(this.elapsed()));

  private engine?: JigsawEngine;
  private bots?: BotRace;
  private startAt = 0;
  private timer?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private seed = 0;
  private mode = 0;
  private picture = '';
  private announced = new Set<string>();
  private startedAt = new Date();
  /** Recorded with the result (shown in match detail). */
  private playStats = { moves: 0, previewUsed: false, ghostUsed: false, edgesUsed: false };

  async ngAfterViewInit(): Promise<void> {
    const params = this.route.snapshot.queryParamMap;
    const requested = Number(params.get('pieces')) || 48;
    const picture = (params.get('picture') ?? 'sunset') as ArtThemeId | 'custom';
    this.seed = Number(params.get('seed')) || randomSeed();
    this.mode = requested;
    this.picture = picture;
    this.ranked.set(params.get('ranked') === '1');

    // Ranked needs an unlocked account (the server checks this too).
    const u = this.auth.user();
    if (this.ranked() && !this.auth.restoring() && (!u || !u.games.jigsaw.rankedUnlocked)) {
      this.router.navigate(['/oyun', 'jigsaw']);
      return;
    }

    const custom = this.setup.customImage();
    if (picture === 'custom' && !custom) {
      this.router.navigate(['/oyun', 'jigsaw']);
      return;
    }

    const aspect = picture === 'custom' && custom ? clamp(custom.width / custom.height, 0.6, 1.9) : 4 / 3;
    const layout = createJigsawLayout({ seed: this.seed, pieceCount: requested, aspect });
    const canvas =
      picture === 'custom' && custom
        ? coverImageToCanvas(custom, layout.width, layout.height)
        : createArtCanvas(layout.width, layout.height, picture as ArtThemeId, this.seed);

    this.pieceCount.set(layout.pieceCount);
    this.totalSteps.set(layout.pieceCount - 1);
    this.modeName.set(GAME_MODES.find((m) => m.pieces === requested)?.name ?? 'Özel');
    this.pictureName.set(picture === 'custom' ? 'Kendi resmin' : ART_THEMES.find((t) => t.id === picture)?.name ?? '');
    this.previewUrl.set(canvas.toDataURL('image/jpeg', 0.8));

    // In ranked, rivals get faster as the player's rating climbs.
    const botSpeed = this.ranked() ? clamp(1000 / (u?.games.jigsaw.rating ?? 1000), 0.75, 1.2) : 1;
    this.bots = new BotRace(this.seed, layout.pieceCount - 1, 3, botSpeed);
    this.refreshRacers(null);

    // Rendering runs outside Angular's zone; callbacks re-enter it explicitly.
    await this.zone.runOutsideAngular(async () => {
      this.engine = new JigsawEngine(layout, canvas, {
        onProgress: (connected) => this.zone.run(() => this.connected.set(connected)),
        onPickUp: () => {
          this.playStats.moves++;
          this.sound.pickUp();
        },
        onSnap: (kind) => (kind === 'board' ? this.sound.board() : this.sound.join()),
        onComplete: () => this.zone.run(() => this.finish()),
      });
      const wide = window.innerWidth > 900;
      this.engine.setSafeArea({ top: 100, right: wide ? 270 : 12, bottom: 70, left: 12 });
      await this.engine.init(this.stageRef.nativeElement);
    });

    // The await above resumes outside Angular's zone; timers started there would never
    // refresh the screen (frozen clock/countdown), so start the match flow inside the zone.
    this.zone.run(() => this.runCountdown());
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.timeouts.forEach(clearTimeout);
    this.engine?.destroy();
    this.emotes.dispose();
  }

  sendEmote(emoji: string): void {
    this.emotes.show('me', emoji);
    this.emotes.playerSent(this.bots?.racers.filter((b) => b.finishedAt === null) ?? []);
  }

  // ------------------------------------------------------------ toolbar

  toggleGhost(): void {
    this.ghost.update((v) => !v);
    if (this.ghost() && this.phase() === 'playing') this.playStats.ghostUsed = true;
    this.engine?.setGhostVisible(this.ghost());
  }

  togglePreview(): void {
    this.showPreview.update((v) => !v);
    if (this.showPreview() && this.phase() === 'playing') this.playStats.previewUsed = true;
  }

  gatherEdges(): void {
    if (this.phase() !== 'playing') return;
    this.playStats.edgesUsed = true;
    this.engine?.gatherEdges();
  }

  fit(): void {
    this.engine?.fitView();
  }

  zoom(factor: number): void {
    this.engine?.zoomBy(factor);
  }

  playAgain(): void {
    const params = this.route.snapshot.queryParams;
    // Leave and re-enter the route so a fresh component (and engine) is created.
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/play'], { queryParams: { ...params, seed: randomSeed() } }));
  }

  openMatch(id: number): void {
    this.router.navigate(['/mac', id]);
  }

  goLogin(): void {
    this.router.navigate(['/giris']);
  }

  /** Back to the jigsaw game screen (its own lobby). */
  home(): void {
    this.router.navigate(['/oyun', 'jigsaw']);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    switch (e.key.toLowerCase()) {
      case 'p':
        this.togglePreview();
        break;
      case 'g':
        this.toggleGhost();
        break;
      case 'e':
        this.gatherEdges();
        break;
      case 'f':
        this.fit();
        break;
      case 'escape':
        this.showPreview.set(false);
        break;
    }
  }

  // ------------------------------------------------------------ match flow

  private runCountdown(): void {
    this.phase.set('countdown');
    const steps = ['3', '2', '1', 'BAŞLA!'];
    steps.forEach((label, i) => {
      this.timeouts.push(
        setTimeout(() => {
          this.countdown.set(label);
          this.sound.countdown(i === steps.length - 1);
          if (i === steps.length - 1) this.begin();
        }, i * 800),
      );
    });
  }

  private begin(): void {
    this.phase.set('playing');
    this.engine?.setInteractive(true);
    this.startAt = performance.now();
    this.startedAt = new Date();
    // Helpers left open from the countdown count as used from the start.
    if (this.showPreview()) this.playStats.previewUsed = true;
    if (this.ghost()) this.playStats.ghostUsed = true;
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
    this.submitResult(standings, timeMs);
    this.timeouts.push(
      setTimeout(() => {
        if (placement === 1) this.sound.win();
        else this.sound.lose();
        this.result.set({ placement, timeMs, standings });
      }, 1400),
    );
  }

  private submitResult(standings: Racer[], timeMs: number): void {
    if (!this.auth.loggedIn()) {
      this.save.set({ kind: 'guest' });
      return;
    }
    this.save.set({ kind: 'saving' });
    this.api
      .submitMatch({
        gameType: 'jigsaw',
        ranked: this.ranked(),
        startedAt: this.startedAt.toISOString(),
        stats: this.playStats,
        mode: this.mode,
        pieceCount: this.pieceCount(),
        seed: this.seed,
        picture: this.picture,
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
      color: '#7c5cff',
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

  readonly medal = (place: number): string => ['🥇', '🥈', '🥉'][place - 1] ?? '🏅';
  readonly format = formatTime;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

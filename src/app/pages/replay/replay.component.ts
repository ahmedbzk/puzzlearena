import { Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FaceComponent } from '../../shared/faces/face.component';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, ReplayResponse, errorMessage } from '../../core/api/api.service';
import { ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { formatTime } from '../../core/format';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { createJigsawLayout } from '../../games/jigsaw/core/jigsaw-layout';
import { JigsawReplay, decodeReplay } from '../../games/jigsaw/core/replay';
import { IconsPipe } from '../../shared/icons.pipe';
import { JigsawEngine } from '../../games/jigsaw/render/jigsaw-engine';
import { OnlineSudokuComponent } from '../arena/online-sudoku.component';
import { OnlineMemoryComponent } from '../arena/online-memory.component';
import { localFaces } from '../../games/memory/memory-deck';
import { GameIconComponent } from '../../shared/game-icon.component';

const SPEEDS = [1, 2, 4, 8, 16];

/** Plays back a recorded solve with the same engine the game uses. */
@Component({
  selector: 'app-replay',
  standalone: true,
  imports: [FaceComponent, TranslatePipe, IconsPipe, OnlineSudokuComponent, OnlineMemoryComponent, GameIconComponent],
  templateUrl: './replay.component.html',
  styleUrls: ['../play/play.component.scss', './replay.component.scss'],
})
export class ReplayComponent implements OnInit, OnDestroy {
  @ViewChild('stage', { static: true }) stageRef!: ElementRef<HTMLDivElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  private zone = inject(NgZone);

  readonly info = signal<ReplayResponse | null>(null);
  readonly error = signal<string | null>(null);
  readonly playing = signal(false);
  readonly speed = signal(4);
  readonly time = signal(0);
  readonly connected = signal(0);
  readonly total = signal(1);
  readonly done = signal(false);
  readonly speeds = SPEEDS;
  readonly format = formatTime;
  readonly duration = computed(() => this.replay?.durationMs ?? this.info()?.durationMs ?? 0);
  /** Sudoku/memory: the solve is a list of accepted links [t, a, b], replayed onto the board. */
  readonly board = signal<{ game: string; seed: number; mode: number } | null>(null);
  readonly boardLinks = signal<[number, number][]>([]);
  private boardAll: [number, number, number][] = [];
  /** Memory: the found pairs with their faces (the match is over, so its deck is known). */
  readonly memoryPairs = computed(() => {
    const b = this.board();
    if (!b || b.game !== 'memory') return [];
    const faces = localFaces(b.seed, b.mode);
    return this.boardLinks()
      .filter(([a, c]) => a !== c && faces[a] !== undefined && faces[a] === faces[c])
      .map(([a, c]) => [a, c, faces[a]] as [number, number, number]);
  });
  readonly progress = computed(() => this.connected() / Math.max(1, this.total()));

  private replay?: JigsawReplay;
  private engine?: JigsawEngine;
  private next = 0;
  private raf = 0;
  private last = 0;
  private destroyed = false;

  ngOnInit(): void {
    const matchId = Number(this.route.snapshot.paramMap.get('matchId'));
    const userId = Number(this.route.snapshot.paramMap.get('userId'));
    this.api.replay(matchId, userId).subscribe({
      next: (res) => {
        if (res.gameType !== 'jigsaw') return this.loadBoard(res);
        const replay = decodeReplay(res.data);
        if (!replay) return this.error.set(translate('replay.unreadable'));
        this.info.set(res);
        this.replay = replay;
        void this.build(true);
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.engine?.destroy();
  }

  /** (Re)creates the board in its starting state. */
  private async build(autoplay: boolean): Promise<void> {
    const r = this.replay!;
    cancelAnimationFrame(this.raf);
    this.engine?.destroy();
    this.stageRef.nativeElement.innerHTML = '';
    const aspect = 4 / 3;
    const layout = createJigsawLayout({ seed: r.seed, pieceCount: r.pieces, aspect, rotate: r.variant === 'rotate' });
    const canvas = createArtCanvas(layout.width, layout.height, r.picture as ArtThemeId, r.seed);
    this.total.set(layout.pieceCount - 1);
    this.connected.set(0);
    this.time.set(0);
    this.next = 0;
    this.done.set(false);
    const engine = new JigsawEngine(layout, canvas, {
      onProgress: (c) => this.zone.run(() => this.connected.set(c)),
    });
    await this.zone.runOutsideAngular(async () => {
      engine.setSafeArea({ top: 90, right: 12, bottom: 90, left: 12 });
      await engine.init(this.stageRef.nativeElement);
    });
    if (this.destroyed) return engine.destroy();
    this.engine = engine;
    if (autoplay) this.play();
  }

  private loadBoard(res: ReplayResponse): void {
    try {
      const parsed = JSON.parse(res.data) as { v?: string; links?: [number, number, number][] };
      if (parsed.v !== 'links' || !Array.isArray(parsed.links)) throw new Error('bad');
      this.boardAll = parsed.links;
    } catch {
      return this.error.set(translate('replay.unreadable'));
    }
    this.info.set(res);
    this.board.set({ game: res.gameType, seed: res.seed, mode: res.mode });
    this.resetBoard();
    this.play();
  }

  private resetBoard(): void {
    this.boardLinks.set([]);
    this.total.set(Math.max(1, this.boardAll.length));
    this.connected.set(0);
    this.time.set(0);
    this.next = 0;
    this.done.set(false);
  }

  play(): void {
    if (this.done()) return void this.restart();
    this.playing.set(true);
    this.last = performance.now();
    this.zone.runOutsideAngular(() => (this.raf = requestAnimationFrame(this.board() ? this.boardStep : this.step)));
  }

  private boardStep = (now: number): void => {
    if (!this.playing()) return;
    const end = this.info()?.durationMs ?? 0;
    const t = this.time() + (now - this.last) * this.speed();
    this.last = now;
    const before = this.next;
    while (this.next < this.boardAll.length && this.boardAll[this.next][0] <= t) this.next++;
    this.zone.run(() => {
      if (this.next !== before) {
        this.boardLinks.set(this.boardAll.slice(0, this.next).map((x) => [x[1], x[2]] as [number, number]));
        this.connected.set(this.next);
      }
      this.time.set(Math.min(t, end));
      if (this.next >= this.boardAll.length && t >= end) {
        this.done.set(true);
        this.playing.set(false);
      }
    });
    if (this.playing()) this.raf = requestAnimationFrame(this.boardStep);
  };

  pause(): void {
    this.playing.set(false);
    cancelAnimationFrame(this.raf);
  }

  restart(): void {
    this.pause();
    if (this.board()) {
      this.resetBoard();
      this.play();
      return;
    }
    void this.build(true);
  }

  setSpeed(s: number): void {
    this.speed.set(s);
  }

  /** Jump to the end state instantly. */
  skip(): void {
    if (this.board()) {
      this.pause();
      this.next = this.boardAll.length;
      this.boardLinks.set(this.boardAll.map((x) => [x[1], x[2]] as [number, number]));
      this.connected.set(this.next);
      this.time.set(this.info()?.durationMs ?? 0);
      this.done.set(true);
      return;
    }
    const r = this.replay;
    if (!r || !this.engine) return;
    this.pause();
    for (; this.next < r.actions.length; this.next++) this.engine.applyAction(r.actions[this.next][1], false);
    this.time.set(r.durationMs);
    this.done.set(true);
  }

  private step = (now: number): void => {
    const r = this.replay;
    if (!r || !this.engine || !this.playing()) return;
    const t = this.time() + (now - this.last) * this.speed();
    this.last = now;
    // Fast speeds: skip animations so the board keeps up.
    const animate = this.speed() <= 4;
    while (this.next < r.actions.length && r.actions[this.next][0] <= t) {
      this.engine.applyAction(r.actions[this.next][1], animate);
      this.next++;
    }
    this.zone.run(() => {
      this.time.set(Math.min(t, r.durationMs));
      if (this.next >= r.actions.length && t >= r.durationMs) {
        this.done.set(true);
        this.playing.set(false);
      }
    });
    if (this.playing()) this.raf = requestAnimationFrame(this.step);
  };

  back(): void {
    const id = this.info()?.matchId;
    if (id) this.router.navigate(['/mac', id]);
    else this.router.navigate(['/profil']);
  }
}

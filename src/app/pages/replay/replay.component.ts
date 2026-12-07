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

const SPEEDS = [1, 2, 4, 8, 16];

/** Plays back a recorded solve with the same engine the game uses. */
@Component({
  selector: 'app-replay',
  standalone: true,
  imports: [FaceComponent, TranslatePipe, IconsPipe],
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

  play(): void {
    if (this.done()) return void this.restart();
    this.playing.set(true);
    this.last = performance.now();
    this.zone.runOutsideAngular(() => (this.raf = requestAnimationFrame(this.step)));
  }

  pause(): void {
    this.playing.set(false);
    cancelAnimationFrame(this.raf);
  }

  restart(): void {
    this.pause();
    void this.build(true);
  }

  setSpeed(s: number): void {
    this.speed.set(s);
  }

  /** Jump to the end state instantly. */
  skip(): void {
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

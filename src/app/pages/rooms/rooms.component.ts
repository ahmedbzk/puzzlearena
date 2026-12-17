import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { API_URL } from '../../core/api/api.service';
import { GAMES } from '../../core/games';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { PlayMode, modeCard, pieceOptions } from '../../core/play-modes';
import { FaceComponent } from '../../shared/faces/face.component';
import { GameIconComponent } from '../../shared/game-icon.component';
import { CreateRoomDialogComponent } from './create-room-dialog.component';
import { useNavBack } from '../../shared/nav-back.service';

interface OpenRoom {
  code: string;
  name: string;
  game: string;
  party: string;
  mode: number;
  variant: string;
  host: { name: string; avatar: string };
  players: number;
  humans: number;
  maxPlayers: number;
  locked: boolean;
  full: boolean;
  createdAt: number;
}

type GameFilter = 'all' | 'jigsaw' | 'sudoku' | 'memory';
type ModeFilter = 'all' | 'private' | 'teams' | 'duel' | 'royale';

/**
 * "Oyun Odaları": every open room lobby of every game, filtered by game and room type.
 * Refreshes itself every 5 seconds; a tap joins (a locked room asks its password in the lobby).
 */
@Component({
  selector: 'app-rooms',
  standalone: true,
  imports: [FaceComponent, GameIconComponent, TranslatePipe, CreateRoomDialogComponent],
  templateUrl: './rooms.component.html',
  styleUrl: './rooms.component.scss',
})
export class RoomsComponent implements OnInit {
  constructor() {
    useNavBack(() => this.back());
  }

  private http = inject(HttpClient);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  readonly games = GAMES.filter((g) => g.available);
  readonly modes: ModeFilter[] = ['all', 'private', 'teams', 'duel', 'royale'];
  readonly rooms = signal<OpenRoom[] | null>(null);
  readonly game = signal<GameFilter>('all');
  readonly mode = signal<ModeFilter>('all');
  readonly hideFull = signal(false);
  readonly joinCode = signal('');
  readonly loading = signal(false);
  /** The "Oda kur" dialog is open. */
  readonly creating = signal(false);
  /** Players sitting in the listed rooms. */
  readonly waiting = computed(() => (this.rooms() ?? []).reduce((n, r) => n + r.players, 0));

  readonly shown = computed(() =>
    (this.rooms() ?? []).filter(
      (r) => (this.game() === 'all' || r.game === this.game()) && (this.mode() === 'all' || r.party === this.mode()) && (!this.hideFull() || !r.full),
    ),
  );
  /** Rooms per game, for the counts on the filter chips. */
  readonly counts = computed(() => {
    const c: Record<string, number> = { all: 0, jigsaw: 0, sudoku: 0, memory: 0 };
    for (const r of this.rooms() ?? []) {
      c['all']++;
      c[r.game] = (c[r.game] ?? 0) + 1;
    }
    return c;
  });

  ngOnInit(): void {
    const g = this.route.snapshot.queryParamMap.get('oyun');
    if (g === 'jigsaw' || g === 'sudoku' || g === 'memory') this.game.set(g);
    this.load();
    const t = setInterval(() => this.load(), 5000);
    this.destroyRef.onDestroy(() => clearInterval(t));
  }

  load(): void {
    this.loading.set(true);
    this.http.get<{ rooms: OpenRoom[] }>(`${API_URL}/arena/rooms`).subscribe({
      next: (r) => {
        this.rooms.set(r.rooms);
        this.loading.set(false);
      },
      error: () => {
        this.rooms.set(this.rooms() ?? []);
        this.loading.set(false);
      },
    });
  }

  title(r: OpenRoom): string {
    return r.name?.trim() || translate('hub.roomOf', { name: r.host.name });
  }
  modeName(m: string): string {
    return m === 'all' ? translate('rooms.allModes') : modeCard(m as PlayMode).name;
  }
  size(r: OpenRoom): string {
    if (r.game === 'jigsaw') return translate('arena.pieces', { n: r.mode });
    return pieceOptions(r.party as PlayMode, r.game as 'sudoku' | 'memory').find((o) => o.pieces === r.mode)?.name ?? String(r.mode);
  }
  seats(n: number): number[] {
    return Array.from({ length: Math.min(8, n) }, (_, i) => i);
  }
  gradient(game: string): string {
    return GAMES.find((g) => g.id === game)?.gradient ?? '';
  }

  join(r: OpenRoom): void {
    if (r.full) return;
    void this.router.navigate(['/arena'], { queryParams: { kind: 'private', game: r.game, code: r.code } });
  }

  joinByCode(): void {
    const code = this.joinCode().trim().toUpperCase();
    if (code.length < 4) return;
    const game = this.game() === 'all' ? 'jigsaw' : this.game();
    void this.router.navigate(['/arena'], { queryParams: { kind: 'private', game, code } });
  }

  back(): void {
    void this.router.navigate(['/oyna']);
  }
}

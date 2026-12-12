import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, GameId, MatchDetail, errorMessage } from '../../core/api/api.service';
import { CommunityService } from '../../core/services/community.service';
import { ART_THEMES, ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { formatTime } from '../../core/format';
import { gameInfo, sizeLabel } from '../../core/games';
import { TranslatePipe, currentLocale } from '../../core/i18n/i18n.service';
import { KIND_LABELS, PICTURE_NAMES, formatDateTime } from '../../core/tiers';
import { FaceComponent } from '../../shared/faces/face.component';
import { useBackgroundGame } from '../../core/background-game.service';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';
import { EnergyService } from '../../core/services/energy.service';
import { lastBotLevels } from '../../core/race/bot-match';

@Component({
  selector: 'app-match-detail',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, FaceComponent, IconsPipe, MedalComponent],
  templateUrl: './match-detail.component.html',
  styleUrl: './match-detail.component.scss',
})
export class MatchDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  readonly community = inject(CommunityService);
  private api = inject(ApiService);
  private router = inject(Router);
  private setBgGame = useBackgroundGame();
  private energy = inject(EnergyService);
  readonly kindLabel = (k: string) => KIND_LABELS[k] ?? k;

  watch(userId: number | null): void {
    const m = this.match();
    if (m && userId !== null) this.router.navigate(['/tekrar', m.id, userId]);
  }

  /** "Tekrar oyna": only for your own match, and not for Günün Oyunu (one try a day). */
  readonly canPlayAgain = computed(() => {
    const m = this.match();
    return !!m && !!this.me() && m.kind !== 'daily';
  });

  /** Starts the same game again: bot matches at once (same size, rivals and levels), online modes in the same mode. */
  async playAgain(): Promise<void> {
    const m = this.match();
    if (!m) return;
    const game = m.gameType as GameId;
    if (m.kind === 'bots') {
      const rivals = Math.max(1, m.players.filter((p) => p.isBot).length);
      const zorluk = lastBotLevels(game, m.mode, rivals).join(',');
      if (game === 'memory') this.router.navigate(['/hafiza'], { queryParams: { kart: m.mode, rakip: rivals, zorluk } });
      else if (game === 'sudoku') this.router.navigate(['/sudoku'], { queryParams: { zor: m.mode, rakip: rivals, zorluk } });
      else {
        const picture = ART_THEMES.some((t) => t.id === m.picture) ? m.picture : undefined;
        this.router.navigate(['/play'], { queryParams: { pieces: m.mode, picture, variant: m.variant, rakip: rivals, zorluk } });
      }
      return;
    }
    if (m.kind === 'quick' || m.kind === 'ranked') {
      if (!(await this.energy.gate())) return;
      this.router.navigate(['/arena'], { queryParams: { kind: m.kind, game, mode: m.mode, variant: 'classic', players: 4 } });
      return;
    }
    if (m.kind === 'rush') {
      this.router.navigate(['/arena'], { queryParams: { kind: 'rush', game } });
      return;
    }
    if (m.kind === 'duel' || m.kind === 'royale' || m.kind === 'teams') {
      this.router.navigate(['/arena'], { queryParams: { kind: 'private', party: m.kind, game, mode: m.mode, variant: m.variant } });
      return;
    }
    // Private rooms: back to the game's mode list (the room itself is gone).
    this.router.navigate(['/oyun', game]);
  }

  readonly match = signal<MatchDetail | null>(null);
  readonly error = signal<string | null>(null);
  readonly picture = signal<string | null>(null);
  readonly me = computed(() => this.match()?.players.find((p) => p.isMe) ?? null);
  readonly realDuration = computed(() => {
    const m = this.match();
    return m ? new Date(m.endedAt).getTime() - new Date(m.startedAt).getTime() : 0;
  });

  readonly format = formatTime;
  readonly dateTime = (iso: string) =>
    new Date(iso).toLocaleString(currentLocale(), { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  readonly short = formatDateTime;
  readonly gameOf = gameInfo;
  readonly sizeLabel = sizeLabel;
  readonly pictureName = (id: string) => PICTURE_NAMES[id] ?? id;

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.match(id).subscribe({
      next: (m) => {
        this.match.set(m);
        this.setBgGame(m.gameType as GameId);
        // Re-create the exact picture from its seed (procedural themes only).
        if (m.gameType === 'jigsaw' && ART_THEMES.some((t) => t.id === m.picture)) {
          this.picture.set(createArtCanvas(480, 360, m.picture as ArtThemeId, m.seed).toDataURL('image/jpeg', 0.85));
        }
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }
}

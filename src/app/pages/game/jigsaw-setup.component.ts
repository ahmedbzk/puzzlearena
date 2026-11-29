import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ART_THEMES, ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { AuthService } from '../../core/services/auth.service';
import { GAME_MODES, GameMode, GameSetupService } from '../../core/services/game-setup.service';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { OpponentToggleComponent } from './opponent-toggle.component';

interface ThemeCard {
  id: ArtThemeId;
  name: string;
  description: string;
  preview: string;
}

type MatchType = 'unranked' | 'ranked';

/** Match setup for the jigsaw game: match type, mode, picture, start. */
@Component({
  selector: 'app-jigsaw-setup',
  standalone: true,
  imports: [OpponentToggleComponent],
  templateUrl: './jigsaw-setup.component.html',
  styleUrl: './jigsaw-setup.component.scss',
})
export class JigsawSetupComponent implements OnInit {
  private router = inject(Router);
  readonly auth = inject(AuthService);
  readonly setup = inject(GameSetupService);

  readonly modes = GAME_MODES;
  readonly themes = signal<ThemeCard[]>([]);
  readonly matchType = signal<MatchType>('unranked');
  readonly selectedMode = signal<GameMode>(GAME_MODES[1]);
  readonly selectedPicture = signal<ArtThemeId | 'custom'>('sunset');
  readonly previewSeed = signal(randomSeed());

  readonly game = computed(() => this.auth.user()?.games.jigsaw ?? null);
  readonly ranked = computed(() => this.matchType() === 'ranked');
  readonly rankedLocked = computed(() => !this.game()?.rankedUnlocked);
  readonly canStart = computed(() => {
    if (this.ranked()) return !this.rankedLocked() && this.selectedMode().rankedAllowed;
    return this.selectedPicture() !== 'custom' || !!this.setup.customImage();
  });

  ngOnInit(): void {
    this.renderPreviews();
  }

  setMatchType(type: MatchType): void {
    if (type === 'ranked' && this.rankedLocked()) return;
    this.matchType.set(type);
    if (type === 'ranked' && !this.selectedMode().rankedAllowed) this.selectedMode.set(GAME_MODES[1]);
  }

  selectMode(mode: GameMode): void {
    if (this.ranked() && !mode.rankedAllowed) return;
    this.selectedMode.set(mode);
  }

  shufflePreviews(): void {
    this.previewSeed.set(randomSeed());
    this.renderPreviews();
  }

  async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    await this.setup.loadCustomImage(file);
    this.selectedPicture.set('custom');
  }

  start(): void {
    if (!this.canStart()) return;
    if (this.ranked()) {
      // Ranked: fresh seed and a picture derived from it, so nobody can practise the exact puzzle.
      const seed = randomSeed();
      this.router.navigate(['/play'], {
        queryParams: { pieces: this.selectedMode().pieces, picture: ART_THEMES[seed % ART_THEMES.length].id, seed, ranked: 1 },
      });
      return;
    }
    const picture = this.selectedPicture();
    this.router.navigate(['/play'], {
      queryParams: {
        pieces: this.selectedMode().pieces,
        picture,
        seed: picture === 'custom' ? randomSeed() : this.previewSeed(),
      },
    });
  }

  private renderPreviews(): void {
    const seed = this.previewSeed();
    this.themes.set(
      ART_THEMES.map((t) => ({
        ...t,
        preview: createArtCanvas(400, 300, t.id, seed).toDataURL('image/jpeg', 0.85),
      })),
    );
  }
}

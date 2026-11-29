import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ART_THEMES, ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { GAME_MODES, GameMode, GameSetupService } from '../../core/services/game-setup.service';
import { randomSeed } from '../../games/jigsaw/core/rng';

interface ThemeCard {
  id: ArtThemeId;
  name: string;
  description: string;
  preview: string;
}

/**
 * Puzzle match setup: opponents, piece count, picture, start.
 * Bot matches are always unranked; ranked will come with online matches.
 */
@Component({
  selector: 'app-jigsaw-setup',
  standalone: true,
  templateUrl: './jigsaw-setup.component.html',
  styleUrls: ['./setup.styles.scss', './jigsaw-setup.component.scss'],
})
export class JigsawSetupComponent implements OnInit {
  private router = inject(Router);
  readonly setup = inject(GameSetupService);

  readonly modes = GAME_MODES;
  readonly themes = signal<ThemeCard[]>([]);
  readonly selectedMode = signal<GameMode>(GAME_MODES[1]);
  readonly selectedPicture = signal<ArtThemeId | 'custom'>('sunset');
  readonly previewSeed = signal(randomSeed());

  readonly canStart = computed(() => this.selectedPicture() !== 'custom' || !!this.setup.customImage());
  readonly pictureLabel = computed(() => {
    const id = this.selectedPicture();
    return id === 'custom' ? 'Kendi resmin' : (ART_THEMES.find((t) => t.id === id)?.name ?? '');
  });

  ngOnInit(): void {
    this.renderPreviews();
  }

  selectMode(mode: GameMode): void {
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

import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ApiService, MatchDetail, errorMessage } from '../../core/api/api.service';
import { ART_THEMES, ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { formatTime } from '../../core/format';
import { gameInfo, sizeLabel } from '../../core/games';
import { PICTURE_NAMES, formatDateTime, medal } from '../../core/tiers';

@Component({
  selector: 'app-match-detail',
  standalone: true,
  templateUrl: './match-detail.component.html',
  styleUrl: './match-detail.component.scss',
})
export class MatchDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);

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
    new Date(iso).toLocaleString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  readonly short = formatDateTime;
  readonly medal = medal;
  readonly gameOf = gameInfo;
  readonly sizeLabel = sizeLabel;
  readonly pictureName = (id: string) => PICTURE_NAMES[id] ?? id;

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.match(id).subscribe({
      next: (m) => {
        this.match.set(m);
        // Re-create the exact picture from its seed (procedural themes only).
        if (ART_THEMES.some((t) => t.id === m.picture)) {
          this.picture.set(createArtCanvas(480, 360, m.picture as ArtThemeId, m.seed).toDataURL('image/jpeg', 0.85));
        }
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }
}

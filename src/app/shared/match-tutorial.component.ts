import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { GameIconComponent } from './game-icon.component';
import { IconsPipe } from './icons.pipe';
import { TranslatePipe, localized } from '../core/i18n/i18n.service';

export interface TutorialStep {
  icon: string;
  title: string;
  text: string;
  /** Keyboard shortcut shown as a key cap. */
  key?: string;
}

const KEY = (game: string, userId: number | undefined) => `pa.tutorial.${game}.${userId ?? 0}`;

/** True the first time this player starts this game on this device. */
/**
 * The how-to is for a player's very first match of a game. It is remembered on this device,
 * and an account that already has matches of the game (on any device) never sees it again.
 */
export function needsTutorial(game: string, userId: number | undefined, played = 0): boolean {
  if (played > 0) return false;
  try {
    return localStorage.getItem(KEY(game, userId)) !== '1';
  } catch {
    return false;
  }
}

export function markTutorialSeen(game: string, userId: number | undefined): void {
  try {
    localStorage.setItem(KEY(game, userId), '1');
  } catch {
    /* storage unavailable: it may show again, that's fine */
  }
}

/** Short step-by-step "how to play" shown before a player's first match of a game. */
@Component({
  selector: 'app-match-tutorial',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, IconsPipe],
  template: `
    <div class="veil">
      <div class="card">
        <span class="badge">{{ 'arena.tut.badge' | t: { i: i() + 1, n: steps.length } }}</span>
        @for (s of [steps[i()]]; track i()) {
          <div class="step">
            <div class="icon">@if (isArt(s.icon)) {<app-icon [name]="s.icon" />} @else { {{ s.icon }} }</div>
            <h2>{{ s.title }}</h2>
            <p>{{ s.text }}</p>
            @if (s.key) {
              <span class="key">{{ s.key }}</span>
            }
          </div>
        }
        <div class="dots">
          @for (s of steps; track $index) {
            <i [class.on]="$index === i()" (click)="i.set($index)"></i>
          }
        </div>
        <div class="actions">
          <button class="skip" (click)="done.emit()">{{ 'arena.tut.skip' | t }}</button>
          @if (i() < steps.length - 1) {
            <button class="next" (click)="i.set(i() + 1)">{{ 'arena.tut.next' | t }}</button>
          } @else {
            <button class="next go" (click)="done.emit()"><span class="itx" [innerHTML]="'arena.tut.start' | t  | icons"></span></button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .veil { position: fixed; inset: 0; z-index: 95; display: grid; place-items: center; padding: 16px; background: rgba(5, 8, 22, 0.72); backdrop-filter: blur(6px); }
      .card {
        position: relative; width: min(440px, 100%); padding: 30px 26px 20px; border-radius: 28px; text-align: center; color: #fff;
        background: linear-gradient(180deg, #2a4a9e, #1a2f70); box-shadow: 0 0 0 4px #0f1d4a, 0 30px 70px rgba(0, 0, 0, 0.6);
        animation: pop 0.3s cubic-bezier(0.2, 1.4, 0.4, 1);
      }
      .badge { position: absolute; top: -14px; left: 50%; translate: -50% 0; padding: 5px 14px; border-radius: 99px; font-size: 12px; font-weight: 900; color: #3b1d02; background: #fbbf24; white-space: nowrap; }
      .step { min-height: 210px; animation: slide 0.25s ease-out; }
      .icon { font-size: 64px; filter: drop-shadow(0 8px 12px rgba(0, 0, 0, 0.4)); animation: bob 1.8s ease-in-out infinite; }
      h2 { margin: 8px 0 8px; font-size: 26px; font-weight: 900; }
      p { margin: 0; font-size: 15.5px; line-height: 1.5; color: #dbe4ff; }
      .key { display: inline-block; margin-top: 12px; padding: 6px 14px; border-radius: 10px; font-weight: 900; color: #1e293b; background: #f8fafc; box-shadow: inset 0 -4px 0 #94a3b8; }
      .dots { display: flex; justify-content: center; gap: 8px; margin: 14px 0; }
      .dots i { width: 10px; height: 10px; border-radius: 50%; background: rgba(255, 255, 255, 0.25); cursor: pointer; &.on { width: 26px; border-radius: 99px; background: #fbbf24; } }
      .actions { display: flex; gap: 10px; }
      button { border: none; border-radius: 16px; font-weight: 900; cursor: pointer; color: #fff; }
      .skip { height: 50px; padding: 0 18px; background: rgba(255, 255, 255, 0.12); }
      .next { flex: 1; height: 50px; font-size: 17px; background: linear-gradient(180deg, #60a5fa, #2563eb); box-shadow: inset 0 -5px 0 rgba(0, 0, 0, 0.2); }
      .next.go { background: linear-gradient(180deg, #a3e635, #22c55e 55%, #15803d); }
      @keyframes pop { from { opacity: 0; transform: scale(0.88); } }
      @keyframes slide { from { opacity: 0; transform: translateX(16px); } }
      @keyframes bob { 50% { transform: translateY(-6px); } }
    `,
  ],
})
export class MatchTutorialComponent {
  readonly isArt = (icon: string): boolean => /^[a-z]/.test(icon);
  @Input() steps: TutorialStep[] = [];
  @Output() done = new EventEmitter<void>();
  readonly i = signal(0);
}

/** Günün Oyunu has no rivals and no pause: its last step says so instead of "Yarış başlıyor!". */
export function dailyTutorial(steps: TutorialStep[]): TutorialStep[] {
  return [
    ...steps.slice(0, -1),
    localized({ icon: 'calendar', title: '', text: '' } as TutorialStep, { title: 'arena.tut.daily.title', text: 'arena.tut.daily.text' }),
  ];
}

/** Steps as written below; titles, texts and worded key hints are swapped for live translations after. */
export const TUTORIALS: Record<'jigsaw' | 'memory' | 'sudoku', TutorialStep[]> = {
  jigsaw: [
    { icon: 'jigsaw', title: 'Parçaları sürükle', text: 'Bir parçayı tutup komşusunun yanına bırak. Birbirine uyan parçalar kendiliğinden birleşir.' },
    { icon: '🧱', title: 'Önce kenarlar', text: 'Kenarlar butonu tüm kenar parçalarını bir araya toplar. Çerçeveyi kurmak gerisini kolaylaştırır.', key: 'E' },
    { icon: '🖼️', title: 'Resme göz at', text: 'Önizleme resmi gösterir, Hayalet resmi tahtaya soluk olarak koyar. Fare tekerleğiyle yakınlaş.', key: 'P · G' },
    { icon: 'trophy', title: 'Yarış başlıyor!', text: 'Sağda canlı sıralama var. Tüm parçaları ilk birleştiren kazanır. Bir rakibe tıklayıp tahtasını izleyebilirsin.', key: 'Space = duraklat' },
  ],
  memory: [
    { icon: '🃏', title: 'İki kart aç', text: 'Bir karta tıkla, sonra bir tane daha. Resimleri aynıysa ikisi de açık kalır.' },
    { icon: 'memory', title: 'Aklında tut', text: 'Eşleşmeyen kartlar kapanır; nerede ne olduğunu hatırla, bir sonraki turda kullan.' },
    { icon: 'trophy', title: 'Yarış başlıyor!', text: 'Tüm eşleri ilk bulan kazanır. Hız kadar dikkat de önemli.', key: 'Space = duraklat' },
  ],
  sudoku: [
    { icon: 'sudoku', title: 'Hücre seç, rakam gir', text: 'Her satır, sütun ve 3×3 kutuda 1-9 arası rakamlar birer kez bulunur. Hücreye tıkla, rakamı seç.', key: '1-9 · oklar' },
    { icon: '❌', title: 'Dikkat: hata cezası', text: 'Yanlış rakam yerleşmez ve süreye +10 saniye ekler. Emin değilsen not al.' },
    { icon: '✏️', title: 'Not modu', text: 'Not modunda küçük aday rakamlar yazarsın. Doğru rakam girilince notlar kendiliğinden temizlenir.', key: 'N' },
    { icon: 'trophy', title: 'Yarış başlıyor!', text: 'Herkes aynı tahtayı çözüyor. Tahtayı ilk doğru tamamlayan kazanır.', key: 'Space = duraklat' },
  ],
};

for (const [game, steps] of Object.entries(TUTORIALS)) {
  steps.forEach((step, i) => {
    const keys: { title: string; text: string; key?: string } = { title: `arena.tut.${game}.${i}.title`, text: `arena.tut.${game}.${i}.text` };
    if (step.key === 'Space = duraklat') keys.key = 'arena.tut.spacePause';
    else if (step.key === '1-9 · oklar') keys.key = `arena.tut.${game}.${i}.key`;
    localized(step, keys);
  });
}

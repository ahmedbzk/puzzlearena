import { Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, RewardSummary } from '../../core/api/api.service';
import { GAMES, SelectedGameService } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { tierStyle } from '../../core/tiers';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { LogoComponent } from '../../shared/logo.component';
import { DailyRewardModalComponent } from '../../shared/modals/daily-reward-modal.component';
import { QuestsModalComponent } from '../../shared/modals/quests-modal.component';
import { SettingsModalComponent } from '../../shared/modals/settings-modal.component';

/**
 * Game-style lobby HUD: profile top-left, coins + menu top-right, side buttons,
 * the player's avatar on a stage in the middle, selected game + big OYNA at the bottom.
 */
@Component({
  selector: 'app-lobby',
  standalone: true,
  imports: [TranslatePipe, AvatarComponent, LogoComponent, DailyRewardModalComponent, QuestsModalComponent, SettingsModalComponent],
  templateUrl: './lobby.component.html',
  styleUrl: './lobby.component.scss',
})
export class LobbyComponent implements OnInit {
  private router = inject(Router);
  readonly auth = inject(AuthService);
  readonly selected = inject(SelectedGameService);
  readonly games = GAMES;
  readonly tier = tierStyle;
  readonly menuOpen = signal(false);
  private api = inject(ApiService);
  readonly summary = signal<RewardSummary | null>(null);
  readonly modal = signal<'daily' | 'quests' | 'settings' | null>(null);

  ngOnInit(): void {
    this.loadSummary(true);
  }

  /** Lobby badges; on the first visit of the session the daily reward pops up by itself. */
  loadSummary(autoOpen = false): void {
    this.api.rewardSummary().subscribe({
      next: (s) => {
        this.summary.set(s);
        if (autoOpen && s.dailyAvailable && !sessionStorageFlag('pa.dailyShown')) this.modal.set('daily');
      },
    });
  }

  open(modal: 'daily' | 'quests' | 'settings'): void {
    this.menuOpen.set(false);
    this.modal.set(modal);
  }
  /** The centre avatar scales with the window height. */
  readonly heroSize = signal(this.calcHeroSize());

  @HostListener('window:resize')
  onResize(): void {
    this.heroSize.set(this.calcHeroSize());
  }

  private calcHeroSize(): number {
    return Math.round(Math.min(220, Math.max(110, window.innerHeight * 0.21)));
  }

  go(path: string, query?: Record<string, string>): void {
    this.menuOpen.set(false);
    this.router.navigate([path], query ? { queryParams: query } : {});
  }

  /** Big OYNA: straight into the selected game's screen. */
  play(): void {
    this.go('/oyun/' + this.selected.game().id);
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/giris']);
  }

  @HostListener('document:keydown.escape')
  closeMenu(): void {
    this.menuOpen.set(false);
    this.modal.set(null);
  }
}

/** Returns true if the flag was already set this session; sets it otherwise. */
function sessionStorageFlag(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return true;
    sessionStorage.setItem(key, '1');
  } catch {
    /* storage unavailable: just show it */
  }
  return false;
}

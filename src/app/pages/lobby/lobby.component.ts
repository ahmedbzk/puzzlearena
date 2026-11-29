import { Component, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { GAMES, SelectedGameService } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { tierStyle } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';
import { LogoComponent } from '../../shared/logo.component';

/**
 * Game-style lobby HUD: profile top-left, coins + menu top-right, side buttons,
 * the player's avatar on a stage in the middle, selected game + big OYNA at the bottom.
 */
@Component({
  selector: 'app-lobby',
  standalone: true,
  imports: [AvatarComponent, LogoComponent],
  templateUrl: './lobby.component.html',
  styleUrl: './lobby.component.scss',
})
export class LobbyComponent {
  private router = inject(Router);
  readonly auth = inject(AuthService);
  readonly selected = inject(SelectedGameService);
  readonly games = GAMES;
  readonly tier = tierStyle;
  readonly menuOpen = signal(false);
  /** The centre avatar scales with the window height. */
  readonly heroSize = signal(this.calcHeroSize());

  @HostListener('window:resize')
  onResize(): void {
    this.heroSize.set(this.calcHeroSize());
  }

  private calcHeroSize(): number {
    return Math.round(Math.min(240, Math.max(130, window.innerHeight * 0.25)));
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
  }
}

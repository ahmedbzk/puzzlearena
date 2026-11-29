import { Routes } from '@angular/router';
import { authGuard } from './core/services/auth.service';
import { curtainGuard } from './shared/curtain/curtain.service';

/**
 * Every screen goes through curtainGuard first, so the paper transition has fully
 * covered the old screen before the new one is swapped in.
 */
export const routes: Routes = [
  {
    path: 'giris',
    canActivate: [curtainGuard],
    loadComponent: () => import('./pages/auth/auth.component').then((m) => m.AuthComponent),
  },
  {
    // Everything else requires an account (no guest mode; Steam login later).
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shared/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', canActivate: [curtainGuard], loadComponent: () => import('./pages/lobby/lobby.component').then((m) => m.LobbyComponent) },
      { path: 'oyunlar', canActivate: [curtainGuard], loadComponent: () => import('./pages/games/games.component').then((m) => m.GamesComponent) },
      // One game screen, three views: play setup (after OYNA), ladder and guide (both opened from the lobby).
      {
        path: 'oyun/:game',
        canActivate: [curtainGuard],
        data: { view: 'play' },
        loadComponent: () => import('./pages/game/game-hub.component').then((m) => m.GameHubComponent),
      },
      {
        path: 'siralama/:game',
        canActivate: [curtainGuard],
        data: { view: 'ranking' },
        loadComponent: () => import('./pages/game/game-hub.component').then((m) => m.GameHubComponent),
      },
      {
        path: 'egitim/:game',
        canActivate: [curtainGuard],
        data: { view: 'guide' },
        loadComponent: () => import('./pages/game/game-hub.component').then((m) => m.GameHubComponent),
      },
      { path: 'profil', canActivate: [curtainGuard], loadComponent: () => import('./pages/profile/profile.component').then((m) => m.ProfileComponent) },
      { path: 'mac/:id', canActivate: [curtainGuard], loadComponent: () => import('./pages/match/match-detail.component').then((m) => m.MatchDetailComponent) },
      { path: 'market', canActivate: [curtainGuard], loadComponent: () => import('./pages/market/market.component').then((m) => m.MarketComponent) },
      { path: 'rehber', redirectTo: 'egitim/jigsaw', pathMatch: 'full' },
    ],
  },
  // PixiJS is only loaded when a match starts (separate lazy chunk).
  {
    path: 'play',
    canActivate: [curtainGuard, authGuard],
    loadComponent: () => import('./pages/play/play.component').then((m) => m.PlayComponent),
  },
  {
    path: 'hafiza',
    canActivate: [curtainGuard, authGuard],
    loadComponent: () => import('./pages/memory/memory-play.component').then((m) => m.MemoryPlayComponent),
  },
  { path: '**', redirectTo: '' },
];

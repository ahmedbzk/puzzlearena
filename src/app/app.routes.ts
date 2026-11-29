import { Routes } from '@angular/router';
import { authGuard } from './core/services/auth.service';

export const routes: Routes = [
  { path: 'giris', loadComponent: () => import('./pages/auth/auth.component').then((m) => m.AuthComponent) },
  {
    // Everything else requires an account (no guest mode; Steam login later).
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shared/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', loadComponent: () => import('./pages/lobby/lobby.component').then((m) => m.LobbyComponent) },
      { path: 'oyunlar', loadComponent: () => import('./pages/games/games.component').then((m) => m.GamesComponent) },
      // One game screen, three views: play setup (after OYNA), ladder and guide (both opened from the lobby).
      { path: 'oyun/:game', data: { view: 'play' }, loadComponent: () => import('./pages/game/game-hub.component').then((m) => m.GameHubComponent) },
      { path: 'siralama/:game', data: { view: 'ranking' }, loadComponent: () => import('./pages/game/game-hub.component').then((m) => m.GameHubComponent) },
      { path: 'egitim/:game', data: { view: 'guide' }, loadComponent: () => import('./pages/game/game-hub.component').then((m) => m.GameHubComponent) },
      { path: 'profil', loadComponent: () => import('./pages/profile/profile.component').then((m) => m.ProfileComponent) },
      { path: 'mac/:id', loadComponent: () => import('./pages/match/match-detail.component').then((m) => m.MatchDetailComponent) },
      { path: 'market', loadComponent: () => import('./pages/market/market.component').then((m) => m.MarketComponent) },
      { path: 'rehber', redirectTo: 'egitim/jigsaw', pathMatch: 'full' },
    ],
  },
  // PixiJS is only loaded when a match starts (separate lazy chunk).
  {
    path: 'play',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/play/play.component').then((m) => m.PlayComponent),
  },
  {
    path: 'hafiza',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/memory/memory-play.component').then((m) => m.MemoryPlayComponent),
  },
  { path: '**', redirectTo: '' },
];

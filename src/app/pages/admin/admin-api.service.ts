import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';

export type LocalText = Record<string, string>;

export interface AdminStats {
  users: number;
  newDay: number;
  newWeek: number;
  activeDay: number;
  activeWeek: number;
  onlineNow: number;
  banned: number;
  matchesDay: number;
  matchesWeek: number;
  revenue: { provider: string; cents: number; count: number }[];
  revenueWeek: { provider: string; cents: number; count: number }[];
  matchesByKind: { game: string; kind: string; count: number }[];
  topItems: { id: string; name: string; sold: number }[];
  signups: { day: string; count: number }[];
  matchesPerDay: { day: string; count: number }[];
  translations: Record<string, number>;
}

export interface AdminUserRow {
  id: number;
  username: string;
  email: string | null;
  avatar: string;
  coins: number;
  gems: number;
  xp: number;
  level: number;
  role: string;
  bannedAt: string | null;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface Paged<T> {
  total: number;
  page: number;
  pages: number;
  rows: T[];
}

export interface AdminItem {
  id: string;
  type: 'avatar' | 'frame' | 'table' | 'emote';
  name: string;
  description: string;
  price: number;
  gemPrice: number | null;
  value: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'priceless';
  sortOrder: number;
  active: boolean;
  managed: 'code' | 'admin';
  owners: number;
}

export interface AdminCampaign {
  id: number;
  name: string;
  kind: 'banner' | 'popup' | 'sale' | 'boost';
  title: string;
  body: string;
  ctaLabel: string | null;
  imageUrl: string | null;
  ctaRoute: string | null;
  startsAt: string;
  endsAt: string;
  active: boolean;
  priority: number;
  discountPct: number;
  bonusPct: number;
  boostPct: number;
  targets: string;
}

export interface AdminAsset {
  id: number;
  file: string;
  label: string;
  mime: string;
  size: number;
  createdAt: string;
}

export interface AdminPurchase {
  id: string;
  userId: number;
  packageId: string;
  coins: number;
  gems: number;
  priceCents: number;
  currency: string;
  provider: string;
  status: string;
  externalId: string | null;
  createdAt: string;
  user: { username: string };
}

export interface AdminLogRow {
  id: number;
  adminName: string;
  action: string;
  target: string | null;
  detail: string | null;
  createdAt: string;
}

/** Turkish message from the server (the panel is a Turkish tool). */
export function adminError(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'Sunucuya ulaşılamadı.';
    const m = e.error?.message;
    if (Array.isArray(m)) return m.join(' ');
    if (typeof m === 'string') return m;
    return `Hata (${e.status})`;
  }
  return 'Beklenmeyen hata.';
}

/** Admin panel API: every call needs an admin account (checked again on the server). */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private http = inject(HttpClient);
  private base = `${API_URL}/admin`;
  /** Short message at the bottom of the panel after a save. */
  readonly toast = signal<{ text: string; error: boolean } | null>(null);
  private toastTimer?: ReturnType<typeof setTimeout>;
  /** Open player reports (badge in the menu). */
  readonly reportCount = signal(0);
  /** Unanswered "Destek" messages (red number in the menu). */
  readonly supportCount = signal(0);

  refreshSupportCount(): void {
    this.get<{ open: number }>('support/count').subscribe({ next: (r) => this.supportCount.set(r.open), error: () => undefined });
  }

  refreshReportCount(): void {
    this.get<{ open: number }>('reports/count').subscribe({ next: (r) => this.reportCount.set(r.open), error: () => undefined });
  }

  notify(text: string, error = false): void {
    this.toast.set({ text, error });
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), error ? 6000 : 2800);
  }

  /** Runs a request; failures show as a red toast and resolve to null. */
  async run<T>(req: Observable<T>, ok?: string): Promise<T | null> {
    try {
      const res = await firstValueFrom(req);
      if (ok) this.notify(ok);
      return res;
    } catch (e) {
      this.notify(adminError(e), true);
      return null;
    }
  }

  get<T>(path: string, params: Record<string, string | number> = {}): Observable<T> {
    return this.http.get<T>(`${this.base}/${path}`, { params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  }
  post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.post<T>(`${this.base}/${path}`, body);
  }
  put<T>(path: string, body: unknown): Observable<T> {
    return this.http.put<T>(`${this.base}/${path}`, body);
  }
  delete<T>(path: string): Observable<T> {
    return this.http.delete<T>(`${this.base}/${path}`);
  }
  upload(file: File, label: string): Observable<AdminAsset & { url: string }> {
    const form = new FormData();
    form.append('file', file);
    form.append('label', label);
    return this.http.post<AdminAsset & { url: string }>(`${this.base}/assets`, form);
  }
}

/** Only admins get in (the server checks every request too). */
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!(await auth.ensureSession())) return router.createUrlTree(['/giris'], { queryParams: { r: '/admin' } });
  return auth.user()?.role === 'admin' || router.createUrlTree(['/']);
};

/** "12,34 $" from cents. */
export function money(cents: number): string {
  return (cents / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $';
}

export function dateTime(v: string | number | null | undefined): string {
  if (!v) return '—';
  return new Date(v).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const ITEM_TYPE_LABEL: Record<string, string> = { avatar: 'Avatar', frame: 'Çerçeve', table: 'Masa', emote: 'İfade' };
export const RARITY_LABEL: Record<string, string> = { common: 'Sıradan', rare: 'Nadir', epic: 'Destansı', legendary: 'Efsanevi', priceless: 'Paha Biçilemez' };
export const KIND_LABEL: Record<string, string> = {
  bots: 'Botlara karşı',
  quick: 'Hızlı maç',
  ranked: 'Dereceli',
  duel: 'Düello',
  royale: 'Battle royale',
  private: 'Özel oda',
  daily: 'Günlük bulmaca',
  rush: 'Hız modu',
  dailyChallenge: 'Günün Oyunu',
};
export const GAME_LABEL: Record<string, string> = { jigsaw: 'Puzzle', sudoku: 'Sudoku', memory: 'Hafıza' };

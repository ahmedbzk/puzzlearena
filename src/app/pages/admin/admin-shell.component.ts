import { ChangeDetectionStrategy, Component, ViewEncapsulation, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { AdminApi } from './admin-api.service';

/**
 * Management panel frame: side menu, page area and the save toast. The panel is an internal
 * Turkish tool, so its texts are written here directly (not in the game's translations).
 * Styles are global under .adm (ViewEncapsulation.None) so every panel page shares them.
 */
@Component({
  selector: 'app-admin-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="adm">
      <aside class="adm-side">
        <div class="adm-brand"><img src="assets/brand/logo-250.webp" alt="PuzzleArena" /><span>Yönetim</span></div>
        <nav>
          @for (l of links; track l.path) {
            <a [routerLink]="l.path" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: l.path === '/admin' }">
              <app-icon [name]="l.icon" [size]="22" /> <span>{{ l.label }}</span>
              @if (l.badge && badge(l.badge)) {<b class="adm-badge">{{ badge(l.badge) }}</b>}
            </a>
          }
        </nav>
        <div class="adm-me">
          <span>{{ auth.user()?.username }}</span>
          <a routerLink="/">← Oyuna dön</a>
        </div>
      </aside>
      <main class="adm-main">
        <router-outlet />
      </main>
      @if (api.toast(); as t) {
        <div class="adm-toast" [class.err]="t.error">{{ t.text }}</div>
      }
    </div>
  `,
  styles: [
    `
      .adm {
        --a-bg: #0d1222;
        --a-panel: #151c33;
        --a-panel2: #1c2541;
        --a-line: rgba(255, 255, 255, 0.09);
        --a-text: #e5e9f5;
        --a-dim: #94a0c2;
        --a-acc: #7c5cff;
        --a-ok: #22c55e;
        --a-warn: #f59e0b;
        --a-bad: #ef4444;
        position: fixed;
        inset: 0;
        display: grid;
        grid-template-columns: 230px 1fr;
        background: var(--a-bg);
        color: var(--a-text);
        font-family: var(--font);
        font-size: 14px;
        z-index: 10;
      }
      .adm * { box-sizing: border-box; }
      .adm-side { display: flex; flex-direction: column; gap: 14px; padding: 16px 12px; background: #0a0f1d; border-right: 1px solid var(--a-line); overflow-y: auto; }
      .adm-brand { display: flex; align-items: center; gap: 8px; padding: 0 6px 6px; }
      .adm-brand img { height: 44px; }
      .adm-brand span { font-weight: 800; color: var(--a-dim); font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; }
      .adm-side nav { display: grid; gap: 2px; }
      .adm-side nav a { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px; color: var(--a-dim); text-decoration: none; font-weight: 700; }
      .adm-side nav a:hover { background: rgba(255, 255, 255, 0.05); color: var(--a-text); }
      .adm-side nav a.on { background: rgba(124, 92, 255, 0.18); color: #fff; }
      .adm-main table a, .adm-main a.pill { color: #c4b5fd; text-decoration: none; }
      .adm-main table a:hover { text-decoration: underline; }
      .adm-badge { margin-left: auto; min-width: 20px; padding: 1px 6px; border-radius: 99px; background: #e5484d; color: #fff; font-size: 11px; text-align: center; }
      .adm-me { margin-top: auto; display: grid; gap: 6px; padding: 10px; border-top: 1px solid var(--a-line); color: var(--a-dim); }
      .adm-me a { color: #a5b4fc; text-decoration: none; font-weight: 700; }
      .adm-main { overflow-y: auto; padding: 22px 28px 60px; }

      .adm h1 { margin: 0 0 4px; font-size: 24px; font-weight: 800; }
      .adm h2 { margin: 26px 0 10px; font-size: 17px; font-weight: 800; }
      .adm .lead { margin: 0 0 18px; color: var(--a-dim); max-width: 900px; line-height: 1.5; }
      .adm .note { color: var(--a-dim); font-size: 12px; line-height: 1.5; }
      .adm .adm-help { margin: -6px 0 18px; max-width: 900px; background: rgba(124, 92, 255, 0.08); border: 1px solid rgba(124, 92, 255, 0.3); border-radius: 12px; padding: 10px 14px; }
      .adm .adm-help summary { cursor: pointer; font-weight: 800; color: #c4b5fd; }
      .adm .adm-help ul, .adm .adm-map ul { margin: 10px 0 4px; padding-left: 18px; display: grid; gap: 6px; line-height: 1.5; }
      .adm .adm-help .warn { margin: 6px 0 0; color: #fcd34d; font-size: 13px; }
      .adm .adm-map { margin-bottom: 18px; }
      .adm .adm-map h3 { margin: 0 0 4px; font-size: 14px; color: #fca5a5; }
      .adm .adm-map a { color: #a5b4fc; font-weight: 700; text-decoration: none; }
      .adm .f .tip, .adm label.f small { font-weight: 500; color: var(--a-dim); font-size: 11px; line-height: 1.4; }
      .adm .row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      .adm .spacer { flex: 1; }
      .adm .card { background: var(--a-panel); border: 1px solid var(--a-line); border-radius: 14px; padding: 16px; }
      .adm .grid { display: grid; gap: 12px; }
      .adm .cols-2 { grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); }
      .adm .cols-3 { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
      .adm .kpis { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
      .adm .kpi { background: var(--a-panel); border: 1px solid var(--a-line); border-radius: 14px; padding: 14px; }
      .adm .kpi small { display: block; color: var(--a-dim); font-weight: 700; font-size: 12px; }
      .adm .kpi b { display: block; margin-top: 4px; font-size: 26px; font-weight: 800; }
      .adm .kpi span { color: var(--a-dim); font-size: 12px; }

      .adm button, .adm .btn {
        display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 10px; border: 1px solid var(--a-line);
        background: var(--a-panel2); color: var(--a-text); font: inherit; font-weight: 700; cursor: pointer; text-decoration: none; white-space: nowrap;
      }
      .adm button:hover:not(:disabled) { border-color: rgba(255, 255, 255, 0.25); }
      .adm button:disabled { opacity: 0.45; cursor: default; }
      .adm button.primary { background: var(--a-acc); border-color: var(--a-acc); color: #fff; }
      .adm button.ok { background: #15803d; border-color: #15803d; color: #fff; }
      .adm button.danger { background: transparent; border-color: rgba(239, 68, 68, 0.5); color: #fca5a5; }
      .adm button.small { padding: 4px 9px; font-size: 12px; border-radius: 8px; }
      .adm button.link { background: none; border: none; color: #a5b4fc; padding: 0; }

      .adm input, .adm select, .adm textarea {
        padding: 8px 10px; border-radius: 9px; border: 1px solid var(--a-line); background: #0b1122; color: var(--a-text); font: inherit; min-width: 0;
      }
      .adm input:focus, .adm select:focus, .adm textarea:focus { outline: 2px solid rgba(124, 92, 255, 0.6); border-color: transparent; }
      .adm input[type='checkbox'] { width: 18px; height: 18px; accent-color: var(--a-acc); }
      .adm input.num { width: 100px; }
      .adm textarea { width: 100%; min-height: 70px; resize: vertical; }
      .adm label.f { display: grid; align-content: start; gap: 4px; font-size: 12px; font-weight: 700; color: var(--a-dim); }
      .adm label.f > input, .adm label.f > select, .adm label.f > textarea { font-size: 14px; color: var(--a-text); }
      .adm label.chk { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; cursor: pointer; }
      .adm .form { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
      .adm .form .wide { grid-column: 1 / -1; }

      .adm table { width: 100%; border-collapse: collapse; background: var(--a-panel); border: 1px solid var(--a-line); border-radius: 14px; overflow: hidden; }
      .adm th, .adm td { padding: 8px 10px; text-align: left; border-bottom: 1px solid var(--a-line); vertical-align: middle; }
      .adm th { font-size: 12px; color: var(--a-dim); font-weight: 800; background: rgba(0, 0, 0, 0.18); position: sticky; top: 0; }
      .adm tr.click { cursor: pointer; }
      .adm tr.click:hover td { background: rgba(255, 255, 255, 0.03); }
      .adm td.num, .adm th.num { text-align: right; font-variant-numeric: tabular-nums; }
      .adm .table-wrap { overflow-x: auto; border-radius: 14px; }

      .adm .pill { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 800; background: rgba(255, 255, 255, 0.08); color: var(--a-dim); }
      .adm .pill.ok { background: rgba(34, 197, 94, 0.18); color: #86efac; }
      .adm .pill.warn { background: rgba(245, 158, 11, 0.18); color: #fcd34d; }
      .adm .pill.bad { background: rgba(239, 68, 68, 0.18); color: #fca5a5; }
      .adm .pill.acc { background: rgba(124, 92, 255, 0.22); color: #c4b5fd; }

      .adm .tabs { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 0 14px; }
      .adm .tabs button { background: transparent; }
      .adm .tabs button.on { background: rgba(124, 92, 255, 0.2); border-color: rgba(124, 92, 255, 0.6); color: #fff; }

      .adm .pager { display: flex; align-items: center; gap: 8px; margin-top: 10px; color: var(--a-dim); }
      .adm .thumb { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 10px; background: #0b1122; overflow: hidden; }
      .adm .thumb img { max-width: 100%; max-height: 100%; object-fit: contain; }
      .adm .muted { color: var(--a-dim); }
      .adm .changed { box-shadow: inset 3px 0 0 var(--a-warn); }
      .adm .sticky-bar { position: sticky; bottom: -60px; margin: 18px -28px -60px; padding: 12px 28px; background: rgba(10, 15, 29, 0.95); border-top: 1px solid var(--a-line); display: flex; gap: 10px; align-items: center; backdrop-filter: blur(6px); }

      .adm-toast { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); padding: 10px 18px; border-radius: 12px; background: #15803d; color: #fff; font-weight: 800; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4); z-index: 20; }
      .adm-toast.err { background: #b91c1c; }

      .adm .drawer-bg { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.55); z-index: 15; display: flex; justify-content: flex-end; }
      .adm .drawer { width: min(640px, 100%); height: 100%; overflow-y: auto; background: var(--a-panel); border-left: 1px solid var(--a-line); padding: 20px 22px 80px; }

      @container app (max-width: 900px) {
        .adm { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
        .adm-side { flex-direction: row; overflow-x: auto; padding: 8px; }
        .adm-side nav { display: flex; }
        .adm-side nav a span, .adm-brand span, .adm-me { display: none; }
        .adm-main { padding: 16px; }
      }
    `,
  ],
})
export class AdminShellComponent {
  readonly auth = inject(AuthService);
  readonly api = inject(AdminApi);

  constructor() {
    this.api.refreshReportCount();
    this.api.refreshSupportCount();
  }

  badge(kind: 'reports' | 'support'): number {
    return kind === 'support' ? this.api.supportCount() : this.api.reportCount();
  }

  readonly links: { path: string; label: string; icon: string; badge?: 'reports' | 'support' }[] = [
    { path: '/admin', label: 'Özet', icon: 'shieldlevel' },
    { path: '/admin/analiz', label: 'Analiz', icon: 'trophy' },
    { path: '/admin/oyuncular', label: 'Oyuncular', icon: 'friends' },
    { path: '/admin/sikayetler', label: 'Şikâyetler', icon: 'swords', badge: 'reports' },
    { path: '/admin/destek', label: 'Destek', icon: 'announce', badge: 'support' },
    { path: '/admin/posta', label: 'Duyurular & Hediye', icon: 'announce' },
    { path: '/admin/bildirimler', label: 'Bildirimler', icon: 'bell' },
    { path: '/admin/urunler', label: 'Mağaza Ürünleri', icon: 'basket' },
    { path: '/admin/paketler', label: 'Paketler & Fiyatlar', icon: 'gem' },
    { path: '/admin/kampanyalar', label: 'Kampanyalar', icon: 'gift' },
    { path: '/admin/ceviriler', label: 'Diller & Metinler', icon: 'flag-world' },
    { path: '/admin/gorseller', label: 'Görseller & İkonlar', icon: 'chest' },
    { path: '/admin/ayarlar', label: 'Oyun Ayarları', icon: 'gear' },
    { path: '/admin/gorevler', label: 'Görevler', icon: 'scroll' },
    { path: '/admin/satin-almalar', label: 'Satın Almalar', icon: 'coin' },
    { path: '/admin/kayitlar', label: 'İşlem Kaydı', icon: 'calendar' },
    { path: '/admin/hatalar', label: 'Hatalar', icon: 'report' },
  ];
}

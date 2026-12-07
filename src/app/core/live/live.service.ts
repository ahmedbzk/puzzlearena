import { Injectable, computed, effect, signal, untracked } from '@angular/core';
import { API_URL } from '../api/api.service';
import { LanguageInfo, currentLangSignal, setGlobalParams, setPanelLanguages, setTranslationOverrides } from '../i18n/i18n.service';
import { APP_VERSION, compareVersions, currentPlatform } from './app-version';

/** Text in several languages, as written in the admin panel. */
export type LocalText = Record<string, string>;

export interface LiveCampaign {
  id: number;
  kind: 'banner' | 'popup' | 'sale' | 'boost';
  title: LocalText;
  body: LocalText;
  imageUrl: string | null;
  ctaRoute: string | null;
  ctaLabel: LocalText;
  endsAt: number;
  discountPct: number;
  bonusPct: number;
  boostPct: number;
}

export interface LiveState {
  /** Panel numbers shown inside texts (guide). */
  economy?: { passPremiumPrice: number; passXpPerTier: number };
  rev: string;
  flags: {
    maintenance: { on: boolean; message: LocalText };
    minVersion: string;
    storeUrl: string;
    games: Record<string, boolean>;
    modes: Record<string, boolean>;
    market: boolean;
    registration: boolean;
  };
  icons: Record<string, string>;
  languages: { extra: LanguageInfo[]; disabled: string[]; fallback: string };
  i18n: Record<string, string>;
  campaigns: LiveCampaign[];
}

const CACHE_KEY = 'pa.live';
/** How often an open game asks whether anything changed (an unchanged answer is a few bytes). */
const POLL_MS = 3 * 60_000;

/** The panel's switches, readable from plain constants (core/games.ts). */
export const liveFlags = signal<LiveState['flags'] | null>(null);

/** Icons replaced in the panel: name → image URL. Read by GameIconComponent and the icons pipe. */
export const iconOverrides = signal<Record<string, string>>({});

/** Panel uploads are stored as "/api/media/…": make them absolute for the API server in use. */
export function mediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  return url.startsWith('/api/') ? API_URL.replace(/\/api$/, '') + url : url;
}

/** The text for the current language, else English, else Turkish, else any. */
export function pickText(t: LocalText | null | undefined, lang: string): string {
  if (!t) return '';
  return t[lang] ?? t[lang.slice(0, 2)] ?? t['en'] ?? t['tr'] ?? Object.values(t)[0] ?? '';
}

function readCache(): LiveState | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as LiveState) : null;
  } catch {
    return null;
  }
}

/**
 * Live settings from the admin panel: texts, pictures, switches (maintenance, games, modes,
 * market), the minimum app version and running campaigns. The last copy is kept in
 * localStorage, so it applies instantly on the next start, then a fresh copy is fetched.
 */
@Injectable({ providedIn: 'root' })
export class LiveService {
  readonly state = signal<LiveState | null>(readCache());
  /** Which language the cached texts belong to. */
  private stateLang = '';
  private started = false;

  readonly flags = computed(() => this.state()?.flags ?? null);
  readonly campaigns = computed(() => this.state()?.campaigns ?? []);
  readonly maintenance = computed(() => !!this.flags()?.maintenance.on);
  /** This build is older than the panel's minimum for this platform. */
  readonly updateRequired = computed(() => {
    const min = this.flags()?.minVersion ?? '0';
    return min !== '0' && compareVersions(APP_VERSION, min) < 0;
  });

  constructor() {
    try {
      this.stateLang = localStorage.getItem(CACHE_KEY + '.lang') ?? '';
    } catch {
      /* storage unavailable */
    }
    const cached = this.state();
    if (cached) this.apply(cached, this.stateLang);
    // First fetch now; a language change needs that language's panel texts.
    effect(() => {
      const lang = currentLangSignal();
      untracked(() => void this.refresh(lang !== this.stateLang));
    });
  }

  /** Called once at app start: keeps the settings fresh while the game is open. */
  start(): void {
    if (this.started) return;
    this.started = true;
    setInterval(() => void this.refresh(), POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.refresh();
    });
  }

  isGameOpen(game: string): boolean {
    return this.flags()?.games[game] !== false;
  }

  isModeOpen(mode: string): boolean {
    return this.flags()?.modes[mode] !== false;
  }

  /** Fetch the live state; with `full` the cached rev is not sent, so everything comes again. */
  async refresh(full = false): Promise<void> {
    const lang = currentLangSignal();
    const rev = !full && lang === this.stateLang ? this.state()?.rev : undefined;
    const q = new URLSearchParams({ lang, platform: currentPlatform(), ...(rev ? { rev } : {}) });
    try {
      const res = await fetch(`${API_URL}/live?${q}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as LiveState & { same?: boolean };
      if (data.same) return;
      this.state.set(data);
      this.stateLang = lang;
      this.apply(data, lang);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
        localStorage.setItem(CACHE_KEY + '.lang', lang);
      } catch {
        /* storage full or unavailable */
      }
    } catch {
      /* offline: keep the cached copy */
    }
  }

  private apply(s: LiveState, lang: string): void {
    if (lang) setTranslationOverrides(lang, s.i18n ?? {});
    setPanelLanguages(s.languages?.extra ?? [], s.languages?.disabled ?? []);
    const icons: Record<string, string> = {};
    for (const [k, v] of Object.entries(s.icons ?? {})) if (v) icons[k] = mediaUrl(v);
    iconOverrides.set(icons);
    liveFlags.set(s.flags ?? null);
    if (s.economy) setGlobalParams({ passPrice: s.economy.passPremiumPrice, passXp: s.economy.passXpPerTier });
  }
}

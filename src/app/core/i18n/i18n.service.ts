import { Injectable, Pipe, PipeTransform, computed, inject, signal } from '@angular/core';
import { BUNDLES } from './strings';

/** Languages built into the app. */
export type BuiltinLang = 'tr' | 'en' | 'de' | 'es' | 'it' | 'ru';
/** A built-in language or one added in the admin panel ("pt-BR", "fr" …). */
export type Lang = BuiltinLang | (string & {});

/** Source languages are bundled; the others are fetched on demand (see EXTRA_LOADERS). */
type ExtraLang = Exclude<BuiltinLang, 'tr' | 'en'>;

export interface LanguageInfo {
  id: Lang;
  label: string;
  english: string;
  locale: string;
  rtl?: boolean;
}

/** label: the language's own name; english: shown under it so anyone can find their way back. */
export const LANGUAGES: LanguageInfo[] = [
  { id: 'tr', label: 'Türkçe', english: 'Turkish', locale: 'tr-TR' },
  { id: 'en', label: 'English', english: 'English', locale: 'en-GB' },
  { id: 'de', label: 'Deutsch', english: 'German', locale: 'de-DE' },
  { id: 'es', label: 'Español', english: 'Spanish', locale: 'es-ES' },
  { id: 'it', label: 'Italiano', english: 'Italian', locale: 'it-IT' },
  { id: 'ru', label: 'Русский', english: 'Russian', locale: 'ru-RU' },
];

/** Languages added in the admin panel and built-in ones it hides (see LiveService). */
const remoteLanguages = signal<LanguageInfo[]>([]);
const disabledLanguages = signal<string[]>([]);

/** What the language picker offers. */
export const availableLanguages = computed<LanguageInfo[]>(() => [
  ...LANGUAGES.filter((l) => !disabledLanguages().includes(l.id)),
  ...remoteLanguages().filter((r) => !LANGUAGES.some((l) => l.id === r.id)),
]);

export function setPanelLanguages(extra: LanguageInfo[], disabled: string[]): void {
  remoteLanguages.set(extra);
  disabledLanguages.set(disabled);
  document.documentElement.dir = availableLanguages().find((l) => l.id === currentLang())?.rtl ? 'rtl' : 'ltr';
}

const LANG_RE = /^[a-z]{2}(-[A-Z]{2})?$/;
/** Built-in ids, plus any well-formed code (a panel language may not be known yet at startup). */
export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && LANG_RE.test(v);
}
const isBuiltin = (v: string): v is BuiltinLang => LANGUAGES.some((l) => l.id === v);

/** Texts changed in the admin panel, per language: they win over the built-in texts. */
const overrides = signal<Record<string, Dict>>({});

export function setTranslationOverrides(lang: string, dict: Dict): void {
  overrides.update((all) => ({ ...all, [lang]: dict }));
}

/** Each extra language is its own lazy chunk, so players only download the one they pick. */
const EXTRA_LOADERS: Record<ExtraLang, () => Promise<Dict>> = {
  de: () => import('./locales/de').then((m) => m.DE),
  es: () => import('./locales/es').then((m) => m.ES),
  it: () => import('./locales/it').then((m) => m.IT),
  ru: () => import('./locales/ru').then((m) => m.RU),
};

type Dict = Record<string, string>;

/**
 * Interface strings. Keys are grouped by screen. Turkish and English are the source
 * languages (kept in sync by the spec); German, Spanish, Italian and Russian live in
 * ./locales and fall back to English, then Turkish, so nothing ever shows a raw key.
 */
const TR: Dict = {
  // lobby
  'lobby.market': 'Market',
  'lobby.learn': 'Eğitim',
  'lobby.profile': 'Profil',
  'lobby.settings': 'Ayarlar',
  'lobby.level': 'Seviye',
  'lobby.wardrobe': 'Görünümünü Değiştir',
  'lobby.wardrobeHint': 'Avatar, çerçeve, masa ve ifadeler → Market',
  'lobby.leagues': 'Liglerin',
  'lobby.rank': 'Sıralaman',
  'lobby.rankedLocked': 'Dereceli',
  'lobby.daily': 'Günlük Ödül',
  'lobby.dailyReady': 'Almaya hazır!',
  'lobby.dailyTomorrow': 'Yarın yine gel',
  'lobby.quests': 'Görevler',
  'lobby.questsHint': 'Günlük · Haftalık · Aylık',
  'lobby.season': 'Sezon Bileti',
  'lobby.seasonHint': '30 kademe ödül',
  'lobby.selectedGame': 'Seçili oyun · değiştirmek için tıkla',
  'lobby.play': 'OYNA',
  'lobby.dailyGame': 'Günün Oyunu',
  'lobby.dailyGameHint': 'Herkese aynı oyun',
  'lobby.dailyGameNow': 'oyna, ödül kazan',
  'lobby.rejoin': 'Oyuna katıl',
  'lobby.rejoinHint': 'maçın hâlâ sürüyor',
  'lobby.dailyGameDone': 'Bitirdin · #{rank}',
  'lobby.dailyGameUsed': 'Yarın yeni oyun',
  'lobby.dailyGameReward': 'Sıra ödülün hazır!',
  'lobby.logout': 'Çıkış Yap',
  'lobby.buyCoins': 'Altın satın al',
  // navbar
  'nav.backToLobby': 'Lobiye Dön',
  'nav.back': 'Geri',
  'nav.level': 'Seviye',
  // games
  'games.titlePlay': 'Hangi oyunu oynamak istiyorsun?',
  'games.titleLearn': 'Hangi oyunu öğrenmek istiyorsun?',
  'games.subPlay': 'Her oyunun kendi ligi var; bir oyundaki derecen diğerlerini etkilemez.',
  'games.subLearn': 'Oyunu seç, kurallarını ve ipuçlarını adım adım öğren.',
  'games.play': '▶ Oyna',
  'games.view': '👀 İncele',
  'games.learn': '📘 Kuralları öğren',
  'games.soon': 'Yakında',
  'games.last': 'Son oynadığın',
  // settings
  'settings.title': 'Ayarlar',
  'common.close': 'Kapat',
  'settings.sound': 'Ses',
  'settings.master': 'Ana ses',
  'settings.masterHint': 'Oyundaki tüm seslerin genel seviyesi.',
  'settings.sfx': 'Oyun içi sesler',
  'settings.sfxHint': 'Parça oturma, kart çevirme, geri sayım, zafer.',
  'settings.ui': 'Arayüz sesleri',
  'settings.uiHint': 'Buton tıklamaları ve ekran geçişleri.',
  'settings.music': 'Müzik',
  'settings.musicHint': 'Menülerde ve maçlarda çalan arka plan müziği.',
  'settings.mute': 'Tüm sesleri kapat',
  'settings.display': 'Görüntü',
  'settings.fullscreen': 'Tam ekran',
  'settings.fullscreenIos': "iPhone'da tarayıcı tam ekrana geçemez. Safari'de Paylaş → Ana Ekrana Ekle'ye dokun ve oyunu ana ekrandaki simgeden aç: çubuklar olmadan tam ekran açılır.",
  'settings.language': 'Oyun dili',
  'settings.saving': 'Kaydediliyor…',
  // daily
  'daily.title': 'Günlük Ödül',
  'daily.subtitle': 'Her gün gir: kaçırdığın günün ödülü yanar! 7. gün büyük ödül seni bekliyor.',
  'daily.day': '{n}. gün',
  'daily.streak': 'Seri',
  'daily.days': 'gün',
  'daily.claim': '{n} Altını Al',
  'daily.claiming': 'Alınıyor…',
  'daily.claimed': '+{n} 🪙 hesabına eklendi!',
  'daily.wait': 'Bugünün ödülünü aldın. Yeni ödül {t} sonra.',
  // quests
  'quests.title': 'Görevler',
  'quests.daily': 'Günlük',
  'quests.weekly': 'Haftalık',
  'quests.monthly': 'Aylık',
  'quests.dailyText': 'Her gece yarısı yeni görevler',
  'quests.weeklyText': 'Her pazartesi yeni görevler',
  'quests.monthlyText': 'Her ayın ilk günü yeni görevler',
  'quests.resetsIn': 'yenilenmesine',
  'quests.reward': 'Ödül',
  'quests.claim': 'Al',
  'quests.claimed': '✓ Alındı',
  // games catalogue
  'game.jigsaw.name': 'Puzzle Yarışı',
  'game.jigsaw.short': 'Puzzle',
  'game.jigsaw.tagline': 'Aynı resmi rakiplerinden önce tamamla.',
  'game.sudoku.name': 'Sudoku Düellosu',
  'game.sudoku.short': 'Sudoku',
  'game.sudoku.tagline': 'Aynı tahta, ilk doğru çözen kazanır.',
  'game.memory.name': 'Hafıza Kartları',
  'game.memory.short': 'Hafıza',
  'game.memory.tagline': 'Eşleri en hızlı bulan kazanır.',
  // common
  'common.loading': 'Yükleniyor…',
  'common.tagline': 'Aynı bulmaca · aynı anda · aynı süre',
  'time.day': 'gün',
  'time.hour': 'sa',
  'time.min': 'dk',
};

const EN: Dict = {
  'lobby.market': 'Shop',
  'lobby.learn': 'Learn',
  'lobby.profile': 'Profile',
  'lobby.settings': 'Settings',
  'lobby.level': 'Level',
  'lobby.wardrobe': 'Change Your Look',
  'lobby.wardrobeHint': 'Avatars, frames, tables and emotes → Shop',
  'lobby.leagues': 'Your Leagues',
  'lobby.rank': 'Your rank',
  'lobby.rankedLocked': 'Ranked',
  'lobby.daily': 'Daily Reward',
  'lobby.dailyReady': 'Ready to claim!',
  'lobby.dailyTomorrow': 'Come back tomorrow',
  'lobby.quests': 'Quests',
  'lobby.questsHint': 'Daily · Weekly · Monthly',
  'lobby.season': 'Season Pass',
  'lobby.seasonHint': '30 reward tiers',
  'lobby.selectedGame': 'Selected game · click to change',
  'lobby.play': 'PLAY',
  'lobby.dailyGame': 'Game of the Day',
  'lobby.dailyGameHint': 'Same game for everyone',
  'lobby.dailyGameNow': 'play and win rewards',
  'lobby.rejoin': 'Rejoin match',
  'lobby.rejoinHint': 'your match is still on',
  'lobby.dailyGameDone': 'Finished · #{rank}',
  'lobby.dailyGameUsed': 'New game tomorrow',
  'lobby.dailyGameReward': 'Rank reward ready!',
  'lobby.logout': 'Sign Out',
  'lobby.buyCoins': 'Buy coins',
  'nav.backToLobby': 'Back to Lobby',
  'nav.back': 'Back',
  'nav.level': 'Level',
  'games.titlePlay': 'Which game do you want to play?',
  'games.titleLearn': 'Which game do you want to learn?',
  'games.subPlay': 'Every game has its own league; your rank in one does not affect the others.',
  'games.subLearn': 'Pick a game and learn its rules and tips step by step.',
  'games.play': '▶ Play',
  'games.view': '👀 Preview',
  'games.learn': '📘 Learn the rules',
  'games.soon': 'Soon',
  'games.last': 'Last played',
  'settings.title': 'Settings',
  'common.close': 'Close',
  'settings.sound': 'Sound',
  'settings.master': 'Master volume',
  'settings.masterHint': 'Overall level of every sound in the game.',
  'settings.sfx': 'Game sounds',
  'settings.sfxHint': 'Pieces snapping, cards flipping, countdown, victory.',
  'settings.ui': 'Interface sounds',
  'settings.uiHint': 'Button clicks and screen transitions.',
  'settings.music': 'Music',
  'settings.musicHint': 'Background music in menus and matches.',
  'settings.mute': 'Mute all sounds',
  'settings.display': 'Display',
  'settings.fullscreen': 'Full screen',
  'settings.fullscreenIos': 'On iPhone the browser cannot go full screen. In Safari tap Share → Add to Home Screen and open the game from its home-screen icon: it opens full screen, without bars.',
  'settings.language': 'Game language',
  'settings.saving': 'Saving…',
  'daily.title': 'Daily Reward',
  'daily.subtitle': 'Log in every day: a missed day\'s reward is lost! A big reward waits on day 7.',
  'daily.day': 'Day {n}',
  'daily.streak': 'Streak',
  'daily.days': 'days',
  'daily.claim': 'Claim {n} Coins',
  'daily.claiming': 'Claiming…',
  'daily.claimed': '+{n} 🪙 added to your account!',
  'daily.wait': 'You already claimed today. Next reward in {t}.',
  'quests.title': 'Quests',
  'quests.daily': 'Daily',
  'quests.weekly': 'Weekly',
  'quests.monthly': 'Monthly',
  'quests.dailyText': 'New quests every midnight',
  'quests.weeklyText': 'New quests every Monday',
  'quests.monthlyText': 'New quests on the 1st of each month',
  'quests.resetsIn': 'resets in',
  'quests.reward': 'Reward',
  'quests.claim': 'Claim',
  'quests.claimed': '✓ Claimed',
  'game.jigsaw.name': 'Puzzle Race',
  'game.jigsaw.short': 'Puzzle',
  'game.jigsaw.tagline': 'Finish the same picture before your rivals.',
  'game.sudoku.name': 'Sudoku Duel',
  'game.sudoku.short': 'Sudoku',
  'game.sudoku.tagline': 'Same board; the first correct solver wins.',
  'game.memory.name': 'Memory Cards',
  'game.memory.short': 'Memory',
  'game.memory.tagline': 'Whoever finds the pairs fastest wins.',
  'common.loading': 'Loading…',
  'common.tagline': 'Same puzzle · same moment · same clock',
  'time.day': 'd',
  'time.hour': 'h',
  'time.min': 'min',
};

/** Per-screen string bundles (src/app/core/i18n/strings/*), merged into the base dictionaries. */
for (const bundle of BUNDLES) {
  Object.assign(TR, bundle.tr);
  Object.assign(EN, bundle.en);
}

/** The built-in texts of a language (admin panel: shows them next to the overrides). Empty for panel languages. */
export async function loadBuiltinDict(lang: string): Promise<Readonly<Dict>> {
  if (lang === 'tr') return TR;
  if (lang === 'en') return EN;
  if (!isBuiltin(lang)) return {};
  return EXTRA_LOADERS[lang as ExtraLang]();
}

/** Exposed for the key-parity spec. */
export const DICTIONARIES: Record<'tr' | 'en', Readonly<Dict>> = { tr: TR, en: EN };
const STORAGE_KEY = 'pa.lang';

/** Extra languages that have been downloaded. A signal so screens re-render when one arrives. */
const extraDicts = signal<Partial<Record<ExtraLang, Dict>>>({});
const pending = new Map<ExtraLang, Promise<void>>();

/**
 * The active language. Module-level so plain functions and constants can translate too.
 * While an extra language is still downloading the screen shows English.
 */
const currentLang = signal<Lang>(readLang());
void ensureLoaded(currentLang());
document.documentElement.lang = currentLang();

/** The active language as a plain function (reading it inside an effect tracks it). */
export function currentLangSignal(): Lang {
  return currentLang();
}

function dictFor(lang: Lang): Dict | undefined {
  if (lang === 'tr') return TR;
  if (lang === 'en') return EN;
  return extraDicts()[lang as ExtraLang];
}

function ensureLoaded(lang: Lang): Promise<void> {
  // Panel languages have no bundle: their texts come with the live settings.
  if (lang === 'tr' || lang === 'en' || !isBuiltin(lang) || extraDicts()[lang as ExtraLang]) return Promise.resolve();
  const extra = lang as ExtraLang;
  let p = pending.get(extra);
  if (!p) {
    p = EXTRA_LOADERS[extra]()
      .then((d) => extraDicts.update((all) => ({ ...all, [extra]: d })))
      .catch(() => {
        pending.delete(extra);
      });
    pending.set(extra, p);
  }
  return p;
}

type Params = Record<string, string | number>;

/**
 * Values the admin panel can change that appear inside texts ({passPrice}, {passXp}…).
 * Filled from /api/live; used for any placeholder the caller didn't pass.
 */
const globalParams = signal<Params>({ passPrice: 600, passXp: 150 });
export function setGlobalParams(p: Params): void {
  globalParams.set({ ...globalParams(), ...p });
}
function fill(text: string, params?: Params): string {
  if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
  if (text.includes('{')) for (const [k, v] of Object.entries(globalParams())) text = text.split(`{${k}}`).join(String(v));
  return text;
}

/**
 * Translate a key; {name} placeholders are replaced from params. Reads a signal,
 * so templates, computed() and effects re-run when the language changes.
 */
export function translate(key: string, params?: Params): string {
  const lang = currentLang();
  let text = overrides()[lang]?.[key] ?? dictFor(lang)?.[key] ?? (lang === 'tr' ? undefined : (overrides()['en']?.[key] ?? EN[key])) ?? TR[key] ?? key;
  return fill(text, params);
}

/**
 * Translate a key that names server-sent content (a shop item, a quest...). The server's
 * own text is Turkish, so it is used as-is in Turkish and whenever no translation exists.
 */
export function translateOr(key: string, fallback: string, params?: Params): string {
  const lang = currentLang();
  let text = overrides()[lang]?.[key] ?? (lang === 'tr' ? fallback : (dictFor(lang)?.[key] ?? overrides()['en']?.[key] ?? EN[key] ?? fallback));
  return fill(text, params);
}

/** Server messages (strings/errors.ts): exact Turkish text -> key, plus patterns for {placeholders}. */
let serverIndex: { exact: Map<string, string>; patterns: { re: RegExp; key: string; names: string[] }[] } | undefined;

function buildServerIndex(): NonNullable<typeof serverIndex> {
  const exact = new Map<string, string>();
  const patterns: { re: RegExp; key: string; names: string[] }[] = [];
  for (const [key, text] of Object.entries(TR)) {
    if (!key.startsWith('srv.')) continue;
    const names = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    if (!names.length) exact.set(text, key);
    else {
      const body = text.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)');
      patterns.push({ re: new RegExp(`^${body}$`), key, names });
    }
  }
  return { exact, patterns };
}

/**
 * Translate a message the server sent (it speaks Turkish). Unknown messages are shown as-is.
 * Multiple validation messages may arrive joined; each is translated on its own.
 */
export function translateServer(message: string): string {
  serverIndex ??= buildServerIndex();
  const key = serverIndex.exact.get(message);
  if (key) return translateOr(key, message);
  for (const p of serverIndex.patterns) {
    const m = p.re.exec(message);
    if (m) return translateOr(p.key, message, Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])));
  }
  return message;
}

/** The active locale for number/date formatting ('tr-TR', 'en-GB', 'de-DE'...). */
export function currentLocale(): string {
  const lang = currentLang();
  return availableLanguages().find((l) => l.id === lang)?.locale ?? 'tr-TR';
}

/**
 * Turn string fields of a constant into live translations: each listed field
 * becomes a getter returning translate(key) (or an array of translations).
 * The object keeps its shape, so existing callers keep working.
 */
export function localized<T extends object>(target: T, keys: { [K in keyof T]?: string | string[] }): T {
  for (const [field, key] of Object.entries(keys) as [string, string | string[]][]) {
    Object.defineProperty(target, field, {
      enumerable: true,
      configurable: true,
      get: () => (Array.isArray(key) ? key.map((k) => translate(k)) : translate(key)),
    });
  }
  return target;
}

/** A Record whose values are live translations of `${prefix}${id}`. */
export function localizedRecord(prefix: string, ids: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of ids) Object.defineProperty(out, id, { enumerable: true, get: () => translate(prefix + id) });
  return out;
}

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = currentLang;

  set(lang: string): void {
    if (!isLang(lang)) return;
    void ensureLoaded(lang);
    currentLang.set(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = availableLanguages().find((l) => l.id === lang)?.rtl ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* storage unavailable */
    }
  }

  /** Translate a key; {name} placeholders are replaced from params. */
  t(key: string, params?: Params): string {
    return translate(key, params);
  }

  /** Locale for toLocaleString() etc. */
  locale(): string {
    return currentLocale();
  }
}

/** {{ 'quest.' + q.id + '.title' | tOr: q.title }} — server text, translated when a key exists. */
@Pipe({ name: 'tOr', standalone: true, pure: false })
export class TranslateOrPipe implements PipeTransform {
  transform(key: string, fallback: string | null | undefined, params?: Record<string, string | number>): string {
    return translateOr(key, fallback ?? '', params);
  }
}

/** {{ 'lobby.play' | t }} — impure so it follows language changes (reads a signal). */
@Pipe({ name: 't', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  private i18n = inject(I18nService);
  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}

function readLang(): Lang {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isLang(v) ? v : 'tr';
  } catch {
    return 'tr';
  }
}

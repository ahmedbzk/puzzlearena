import { Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';
import { BUNDLES } from './strings';

export type Lang = 'tr' | 'en';

export const LANGUAGES: { id: Lang; label: string; flag: string }[] = [
  { id: 'tr', label: 'Türkçe', flag: '🇹🇷' },
  { id: 'en', label: 'English', flag: '🇬🇧' },
];

type Dict = Record<string, string>;

/**
 * Interface strings. Keys are grouped by screen. Turkish is the source language;
 * a missing English key falls back to Turkish so nothing ever shows a raw key.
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
  'lobby.dailyGameDone': 'Bitirdin · #{rank}',
  'lobby.dailyGameUsed': 'Yarın yeni oyun',
  'lobby.dailyGameReward': 'Sıra ödülün hazır!',
  'lobby.logout': 'Çıkış Yap',
  'lobby.buyCoins': 'Altın satın al',
  // navbar
  'nav.backToLobby': 'Lobiye Dön',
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
  'settings.subtitle': 'Ayarların hesabına kaydedilir; hangi bilgisayardan girersen gir seninle gelir.',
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
  'settings.language': 'Oyun dili',
  'settings.languageHint': 'Menüler ve lobi bu dilde gösterilir.',
  'settings.saving': 'Kaydediliyor…',
  'settings.saved': '✓ Kaydedildi',
  // daily
  'daily.title': 'Günlük Ödül',
  'daily.subtitle': 'Her gün gir, seriyi bozma! 7. gün büyük ödül seni bekliyor.',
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
  'lobby.dailyGameDone': 'Finished · #{rank}',
  'lobby.dailyGameUsed': 'New game tomorrow',
  'lobby.dailyGameReward': 'Rank reward ready!',
  'lobby.logout': 'Sign Out',
  'lobby.buyCoins': 'Buy coins',
  'nav.backToLobby': 'Back to Lobby',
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
  'settings.subtitle': 'Saved to your account, so they follow you to any computer.',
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
  'settings.language': 'Game language',
  'settings.languageHint': 'Menus and the lobby are shown in this language.',
  'settings.saving': 'Saving…',
  'settings.saved': '✓ Saved',
  'daily.title': 'Daily Reward',
  'daily.subtitle': 'Log in every day and keep your streak! A big reward waits on day 7.',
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

/** Exposed for the key-parity spec. */
export const DICTIONARIES: Record<Lang, Readonly<Dict>> = { tr: TR, en: EN };
const DICTS: Record<Lang, Dict> = { tr: TR, en: EN };
const STORAGE_KEY = 'pa.lang';

/** The active language. Module-level so plain functions and constants can translate too. */
const currentLang = signal<Lang>(readLang());

type Params = Record<string, string | number>;

/**
 * Translate a key; {name} placeholders are replaced from params. Reads a signal,
 * so templates, computed() and effects re-run when the language changes.
 */
export function translate(key: string, params?: Params): string {
  let text = DICTS[currentLang()][key] ?? TR[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

/** The active locale for number/date formatting ('tr-TR' / 'en-GB'). */
export function currentLocale(): string {
  return currentLang() === 'en' ? 'en-GB' : 'tr-TR';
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

  set(lang: Lang): void {
    currentLang.set(lang);
    document.documentElement.lang = lang;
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
    return v === 'en' ? 'en' : 'tr';
  } catch {
    return 'tr';
  }
}

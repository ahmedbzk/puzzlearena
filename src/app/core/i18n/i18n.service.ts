import { Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';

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
  'lobby.selectedGame': 'Seçili oyun · değiştirmek için tıkla',
  'lobby.play': 'OYNA',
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
  'lobby.selectedGame': 'Selected game · click to change',
  'lobby.play': 'PLAY',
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
  'settings.title': 'Settings',
  'settings.subtitle': 'Saved to your account, so they follow you to any computer.',
  'settings.sound': 'Sound',
  'settings.master': 'Master volume',
  'settings.masterHint': 'Overall level of every sound in the game.',
  'settings.sfx': 'Game sounds',
  'settings.sfxHint': 'Pieces snapping, cards flipping, countdown, victory.',
  'settings.ui': 'Interface sounds',
  'settings.uiHint': 'Button clicks and screen transitions.',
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

const DICTS: Record<Lang, Dict> = { tr: TR, en: EN };
const STORAGE_KEY = 'pa.lang';

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<Lang>(readLang());

  set(lang: Lang): void {
    this.lang.set(lang);
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* storage unavailable */
    }
  }

  /** Translate a key; {name} placeholders are replaced from params. */
  t(key: string, params?: Record<string, string | number>): string {
    let text = DICTS[this.lang()][key] ?? TR[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
    return text;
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

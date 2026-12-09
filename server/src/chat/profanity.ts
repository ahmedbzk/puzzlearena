/**
 * Small swear filter for the chat (Turkish + English). Words are compared after folding case,
 * Turkish letters, look-alike digits and repeated letters ("s1kkk" → "sik"), and replaced
 * with stars. It also catches suffixed forms ("orospuluk", "götverenler"), stems glued into
 * a longer word ("ananısikeyim") and words typed letter by letter ("s i k t i r", "a.m.k").
 * Links are starred too (spam). It is a first line only: players can still report.
 */

/** Matched at the start of a word (catches suffixes: "siktir", "orospuluk"). */
const PREFIX = [
  'amk', 'amina', 'amini', 'amcik', 'aminakoy', 'orospu', 'orspu', 'sik', 'yarrak', 'yarak', 'yarag', 'pezevenk', 'kahpe',
  'ibne', 'gavat', 'yavsak', 'surtuk', 'kaltak', 'serefsiz', 'pust', 'dallama', 'gerizekali', 'gotveren', 'gotlek',
  'piclik', 'kancik', 'tasak', 'fuck', 'motherfuck', 'bitch', 'cunt', 'asshole', 'nigg', 'fagg', 'whore', 'slut',
  'bastard', 'shit', 'dick',
];
/** Matched only as a whole word (too short, or common inside other words). */
const EXACT = ['aq', 'amq', 'mk', 'oc', 'sg', 'pic', 'pice', 'got', 'gotu', 'gotun', 'gotunu', 'gote', 'gotten'];
/** Long stems that are bad wherever they appear, even glued inside another word. */
const INFIX = ['orospu', 'yarrak', 'pezevenk', 'aminakoy', 'aminak', 'sikeyim', 'sikerim', 'siktir', 'sikim', 'fuck', 'kahpe', 'serefsiz', 'gotveren'];
/**
 * Innocent words that start like a swear once "ı" is folded to "i" (sıkıldım, sıkıcı,
 * sıkıntı, sikke …). Only used when the word was typed without the Turkish letter.
 */
const INNOCENT = ['sikke', 'sikinti', 'sikici', 'sikil', 'sikist', 'sikis', 'sikiyo', 'sikma', 'siklet', 'sikca', 'dickens', 'shitake'];

const FOLD: Record<string, string> = {
  ç: 'c', ğ: 'g', ı: 'i', i̇: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u',
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i',
};

export function fold(word: string): string {
  const lower = word.toLocaleLowerCase('tr');
  let out = '';
  for (const ch of lower) out += FOLD[ch] ?? ch;
  // keep letters only, squeeze repeats ("siiiik" → "sik")
  return out.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
}

const squeeze = (w: string) => w.replace(/(.)\1+/g, '$1');
const PREFIX_F = PREFIX.map(squeeze);
const INFIX_F = INFIX.map(squeeze);
const INNOCENT_F = INNOCENT.map(squeeze);

function isBad(word: string): boolean {
  const f = fold(word);
  if (!f) return false;
  if (EXACT.includes(f)) return true;
  // "sık…" (with the dotless ı) is never the swear: sıkıldım, sıkıcı, sık sık.
  const sikFamily = f.startsWith('sik');
  const dotless = /^[^a-zçğıöşü]*s+ı/i.test(word.toLocaleLowerCase('tr'));
  if (PREFIX_F.some((p) => f.startsWith(p))) {
    if (sikFamily && (dotless || INNOCENT_F.some((w) => f.startsWith(w)))) return INFIX_F.some((p) => f.includes(p) && p !== 'sik');
    if (!sikFamily && INNOCENT_F.some((w) => f.startsWith(w))) return false;
    return true;
  }
  return f.length >= 6 && INFIX_F.some((p) => f.includes(p));
}

const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|gg|xyz|me|tr|ru|link|site)(?:\/\S*)?\b/gi;
/** Three or more single letters in a row ("s i k", "a m k"): checked as one word. */
const SPELLED = /(?:^|(?<=\s))(?:\S(?:[\s.\-_*]+)){2,}\S(?=\s|$)/g;

export function cleanChat(text: string): string {
  const stars = (s: string) => '*'.repeat(Math.max(3, Math.min(s.replace(/\s/g, '').length, 8)));
  return text
    .replace(LINK, (m) => '*'.repeat(Math.min(m.length, 8)))
    .replace(SPELLED, (m) => (m.split(/[\s.\-_*]+/).every((c) => c.length === 1) && isBad(m.replace(/[\s.\-_*]+/g, '')) ? stars(m) : m))
    .split(/(\s+)/)
    .map((part) => (/\s/.test(part) || !isBad(part) ? part : stars(part)))
    .join('');
}

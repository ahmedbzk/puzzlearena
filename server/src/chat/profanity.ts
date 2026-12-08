/**
 * Small swear filter for the chat (Turkish + English). Words are compared after folding case,
 * Turkish letters, look-alike digits and repeated letters ("s1kkk" → "sik"), and replaced
 * with stars. Links are starred too (spam). It is a first line only: players can still report.
 */

/** Matched at the start of a word (catches suffixes: "siktir", "orospuluk"). */
const PREFIX = [
  'amk', 'amina', 'amcik', 'aminakoy', 'orospu', 'orspu', 'sik', 'yarrak', 'yarak', 'pezevenk', 'kahpe', 'ibne',
  'gavat', 'yavsak', 'surtuk', 'kaltak', 'serefsiz', 'pust', 'dallama', 'gerizekali', 'fuck', 'motherfuck', 'bitch',
  'cunt', 'asshole', 'nigg', 'fagg', 'whore', 'slut',
];
/** Matched only as a whole word (too short or common inside other words). */
const EXACT = ['aq', 'mk', 'oc', 'gotveren', 'piclik', 'dick', 'shit', 'bastard', 'sg', 'siktir'];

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

function isBad(word: string): boolean {
  const f = fold(word);
  if (!f) return false;
  if (EXACT.includes(f)) return true;
  return PREFIX.some((p) => f.startsWith(p.replace(/(.)\1+/g, '$1')));
}

const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|gg|xyz|me|tr|ru|link|site)(?:\/\S*)?\b/gi;

export function cleanChat(text: string): string {
  return text
    .replace(LINK, (m) => '*'.repeat(Math.min(m.length, 8)))
    .split(/(\s+)/)
    .map((part) => (/\s/.test(part) || !isBad(part) ? part : '*'.repeat(Math.max(3, Math.min(part.length, 8)))))
    .join('');
}

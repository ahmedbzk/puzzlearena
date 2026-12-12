import { iconOverrides } from '../core/live/live.service';
/**
 * The one place that says which emoji is shown as which drawn icon. Texts (mostly translations)
 * keep their emoji, so they still read well anywhere; the `icons` pipe swaps them for the
 * pictures when they are put on screen. An emoji missing here stays an emoji.
 *
 * Values: a name in src/assets/icons, or a path under src/assets ("art/emotes/fire").
 */
export const EMOJI_ICONS: Record<string, string> = {
  '🤖': 'bot',
  '👑': 'crown',
  '🔑': 'key',
  '⚙': 'gear',
  '👥': 'friends',
  '🌐': 'flag-world',
  '🌍': 'flag-world',
  '⚡': 'energy',
  '🏆': 'trophy',
  '⭐': 'shieldlevel',
  '📈': 'shieldlevel',
  '📊': 'shieldlevel',
  '🪙': 'coin',
  '💰': 'chest',
  '💎': 'gem',
  '🛒': 'basket',
  '🎁': 'gift',
  '📅': 'calendar',
  '⏱': 'hourglass',
  '⏳': 'hourglass',
  '🔥': 'art/emotes/fire',
  '🧩': 'jigsaw',
  '🔢': 'sudoku',
  '🃏': 'memory',
  '🧠': 'memory',
  '🎉': 'art/emotes/party',
  '🥳': 'art/emotes/party',
  '⚔': 'swords',
  '📘': 'learn',
  '💡': 'bulb',
  '🎟': 'chest',
  '📜': 'scroll',
  '🔊': 'snd-master',
  '🔇': 'snd-mute',
  '🎵': 'snd-music',
  '🚀': 'art/emotes/rocket',
  '👍': 'art/emotes/like',
  '💖': 'art/emotes/heart',
  '🥇': 'tier-gold',
  '🥈': 'tier-silver',
  '🥉': 'tier-bronze',
  '💠': 'tier-platinum',
  '🔒': 'lock',
  '⚖': 'scale',
  '🧰': 'toolbox',
  '📏': 'ruler',
  '📐': 'ruler',
  '🖱': 'puzzlemove',
  '💬': 'chat',
  '📢': 'announce',
  '📣': 'announce',
  '📬': 'announce',
  '📮': 'announce',
  '👤': 'account',
  '📋': 'copy',
  '✉': 'invite',
  '📨': 'invite',
  '💌': 'invite',
};

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Emoji with an optional variation selector (⚙️ = ⚙ + U+FE0F). */
const EMOJI_RE = /(\p{Extended_Pictographic})️?/gu;

export function iconSrc(name: string): string {
  const o = iconOverrides()[name];
  if (o) return o;
  return name.includes('/') ? `assets/${name}.webp` : `assets/icons/${name}.webp`;
}

/**
 * HTML for a text with its known emoji drawn as pictures. Plain text is escaped first;
 * pass `html` for texts that already are trusted HTML (translations shown with innerHTML).
 */
export function iconsHtml(text: string | null | undefined, html = false): string {
  const src = text ?? '';
  const safe = html ? src : escapeHtml(src);
  return safe.replace(EMOJI_RE, (whole, emo: string) => {
    const name = EMOJI_ICONS[emo];
    return name ? `<img class="pa-ico" src="${iconSrc(name)}" alt="" draggable="false">` : whole;
  });
}

/**
 * Drawn artwork (src/assets/art) for avatars, emotes and frames. No text is baked into
 * the images, so they work in every language.
 *
 * New items use the value "art:<id>". Older catalogue values (emoji, "svg:…", "fx:…")
 * that have a drawn version are mapped here too, so players who already own or wear
 * them see the new art without any change on the server.
 */

import { mediaUrl } from '../../core/live/live.service';

export const ART_PREFIX = 'art:';
/**
 * Pictures uploaded in the admin panel: "img:<url>" is a round portrait (avatar) or a frame ring,
 * "imgs:<url>" a free-standing sticker (emote).
 */
export const IMG_PREFIX = 'img:';
export const STICKER_PREFIX = 'imgs:';

/**
 * Every picture also exists at 128 and 64 px ("name-128.webp", "name-64.webp"); avatars and frames
 * also at 512 px ("name-512.webp", cleaned-up enlargement for the big lobby portrait). Small slots
 * pick a small file (img sizes="auto"), so shrunken art stays crisp instead of shimmering.
 */
export function artSrcset(src: string, native: number, hi = false): string {
  const base = src.replace(/\.webp$/, '');
  const list = [`${base}-64.webp 64w`];
  if (native > 128) list.push(`${base}-128.webp 128w`);
  list.push(`${src} ${native}w`);
  if (hi) list.push(`${base}-512.webp 512w`);
  return list.join(', ');
}

export interface FaceArt {
  src: string;
  srcset: string;
  /** Round portrait (clipped to a circle) or a free-standing sticker (emotes). */
  round: boolean;
  /** Idle animation class (see ART_CSS in face.component). */
  anim: string;
}

const avatar = (id: string, anim = 'breathe'): FaceArt => {
  const src = `assets/art/avatars/${id}.webp`;
  return { src, srcset: artSrcset(src, 256, true), round: true, anim };
};
const emote = (id: string, anim: string): FaceArt => {
  const src = `assets/art/emotes/${id}.webp`;
  return { src, srcset: artSrcset(src, 192), round: false, anim };
};

const FACE_ART: Record<string, FaceArt> = {
  // avatars: new ones…
  'art:astronaut': avatar('astronaut', 'float'),
  'art:crab': avatar('crab'),
  'art:cosmocat': avatar('cosmocat', 'float'),
  'art:warcat': avatar('warcat'),
  // …and drawn versions of existing ones
  'svg:ninja': avatar('ninja'),
  'svg:dragon': avatar('dragon'),
  'svg:alien': avatar('alien', 'float'),
  'svg:robot': avatar('robot'),
  '🧙': avatar('wizard'),

  // emotes (existing catalogue values)
  '😂': emote('laugh', 'laugh'),
  '😭': emote('cry', 'sob'),
  'svg:e-cry': emote('cry', 'sob'),
  'svg:e-angry': emote('angry', 'shake'),
  '🫡': emote('wave', 'wave'),
  'svg:e-sleep': emote('sleep', 'sleep'),
  '🥳': emote('party', 'bounce'),
  '💀': emote('skull', 'tilt'),
  'svg:e-fire': emote('fire', 'flicker'),
  '🔥': emote('fire', 'flicker'),
  'svg:e-party': emote('popper', 'pop'),
  '💖': emote('heart', 'beat'),
  'svg:e-heart': emote('heart', 'beat'),
  '🚀': emote('rocket', 'rocket'),
  '👍': emote('like', 'float'),
};

export function faceArt(value: string | null | undefined): FaceArt | null {
  if (value?.startsWith(STICKER_PREFIX)) return { src: mediaUrl(value.slice(STICKER_PREFIX.length)), srcset: '', round: false, anim: 'float' };
  if (value?.startsWith(IMG_PREFIX)) return { src: mediaUrl(value.slice(IMG_PREFIX.length)), srcset: '', round: true, anim: 'breathe' };
  return (value && FACE_ART[value]) || null;
}

export interface FrameArt {
  src: string;
  srcset: string;
  /** Radius of the ring's hole as a fraction of the image's half-width: the face fills it. */
  hole: number;
  anim: string;
}

const frame = (id: string, hole: number, anim: string): FrameArt => {
  const src = `assets/art/frames/${id}.webp`;
  return { src, srcset: artSrcset(src, 256, true), hole, anim };
};

const FRAME_ART: Record<string, FrameArt> = {
  fire: frame('fire', 0.6, 'blaze'),
  violet: frame('violet', 0.58, 'blaze'),
  electric: frame('electric', 0.61, 'zap'),
  rainbow: frame('rainbow', 0.5, 'spin'),
  galaxy: frame('galaxy', 0.56, 'sway'),
  gold: frame('gold', 0.59, 'shine'),
  royal: frame('royal', 0.58, 'shine'),
  neon: frame('neon', 0.55, 'neon'),
  moon: frame('moon', 0.6, 'glow'),
  diamond: frame('diamond', 0.47, 'shine'),
  ice: frame('ice', 0.44, 'glow'),
  vine: frame('vine', 0.52, 'sway'),
};

/** Frame values that now show drawn art: "art:<id>", plus the older animated "fx:<id>" ones. */
export function frameArt(value: string | null | undefined): FrameArt | null {
  if (!value) return null;
  if (value.startsWith(IMG_PREFIX)) return { src: mediaUrl(value.slice(IMG_PREFIX.length)), srcset: '', hole: 0.56, anim: 'glow' };
  const id = value.startsWith(ART_PREFIX) ? value.slice(4) : value.startsWith('fx:') ? value.slice(3) : null;
  return (id && FRAME_ART[id]) || null;
}

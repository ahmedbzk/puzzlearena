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
  'art:phoenixgold': avatar('phoenixgold', 'glow'),
  'art:jadedragon': avatar('jadedragon', 'glow'),
  'art:lionking': avatar('lionking', 'glow'),
  'art:sungoddess': avatar('sungoddess', 'glow'),
  'art:firephoenix': avatar('firephoenix', 'flame'),
  'art:spiderking': avatar('spiderking', 'cosmic'),
  'art:steamdragon': avatar('steamdragon', 'glow'),
  'art:skyeagle': avatar('skyeagle', 'glow'),
  'art:valkyrie': avatar('valkyrie', 'glow'),
  'art:knightcat': avatar('knightcat', 'sway'),
  'art:cybercat': avatar('cybercat', 'neon'),
  'art:owlwizard': avatar('owlwizard', 'float'),
  'art:pirateghost': avatar('pirateghost', 'float'),
  'art:cosmofox': avatar('cosmofox', 'cosmic'),
  'art:axolotl': avatar('axolotl', 'hop'),
  'art:dapperfox': avatar('dapperfox', 'sway'),
  'art:starcat': avatar('starcat', 'float'),
  'art:cyberchameleon': avatar('cyberchameleon', 'neon'),
  'art:clockbunny': avatar('clockbunny', 'hop'),
  'art:lavasalamander': avatar('lavasalamander', 'flame'),
  'art:botty': avatar('botty', 'bounce'),
  'art:astropug': avatar('astropug', 'float'),
  'art:sailorpenguin': avatar('sailorpenguin', 'sway'),
  'art:slime': avatar('slime', 'wobble'),
  'art:rocketship': avatar('rocketship', 'rocket'),
  'art:parrot': avatar('parrot', 'tilt'),
  'art:yeti': avatar('yeti', 'hop'),
  'art:forestdeer': avatar('forestdeer', 'sway'),
  'art:steamoctopus': avatar('steamoctopus', 'float'),
  'art:aviatorraccoon': avatar('aviatorraccoon', 'sway'),
  'art:polarbear': avatar('polarbear', 'breathe'),
  'art:coolfrog': avatar('coolfrog', 'bounce'),
  'art:bunny': avatar('bunny', 'hop'),
  'art:cloudy': avatar('cloudy', 'float'),
  'art:puppy': avatar('puppy', 'hop'),
  'art:chefhog': avatar('chefhog', 'breathe'),
  'art:meerkat': avatar('meerkat', 'tilt'),
  'art:hamster': avatar('hamster', 'wobble'),
  'art:koala': avatar('koala', 'sleep'),
  'art:snackraccoon': avatar('snackraccoon', 'breathe'),
  // …and drawn versions of existing ones
  'svg:ninja': avatar('ninja'),
  'svg:dragon': avatar('dragon'),
  'svg:alien': avatar('alien', 'float'),
  'svg:robot': avatar('robot'),
  '🧙': avatar('wizard'),
  // season pass portraits (their catalogue values stay the old emoji)
  '☄️': avatar('cometstar', 'float'),
  '🦚': avatar('peacockqueen', 'glow'),
  '🐉': avatar('blossomdragon', 'glow'),
  // "Paha Biçilemez" collection
  'art:phoenixchick': avatar('phoenixchick', 'glow'),
  'art:tigerknight': avatar('tigerknight', 'breathe'),
  'art:clocklion': avatar('clocklion', 'glow'),
  'art:puzzleowl': avatar('puzzleowl', 'float'),
  'art:seadragon': avatar('seadragon', 'sway'),
  'art:sunprince': avatar('sunprince', 'glow'),
  'art:castleturtle': avatar('castleturtle', 'hop'),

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
  // drawn emote collection
  'art:piggy': emote('piggy', 'glow'),
  'art:treasure': emote('treasure', 'glow'),
  'art:champ': emote('champ', 'glow'),
  'art:fireworks': emote('fireworks', 'pop'),
  'art:stardj': emote('stardj', 'bounce'),
  'art:ufo': emote('ufo', 'float'),
  'art:puzzlebrain': emote('puzzlebrain', 'pop'),
  'art:eureka': emote('eureka', 'pop'),
  'art:ninja': emote('ninja', 'tilt'),
  'art:saboteur': emote('saboteur', 'tilt'),
  'art:chili': emote('chili', 'shake'),
  'art:onfire': emote('onfire', 'flame'),
  'art:bomb': emote('bomb', 'shake'),
  'art:frozen': emote('frozen', 'shake'),
  'art:mindblown': emote('mindblown', 'pop'),
  'art:clover': emote('clover', 'sway'),
  'art:matheyes': emote('matheyes', 'tilt'),
  'art:detective': emote('detective', 'tilt'),
  'art:dizzy': emote('dizzy', 'dizzy'),
  'art:binoculars': emote('binoculars', 'sway'),
  'art:popcorn': emote('popcorn', 'wobble'),
  'art:zipper': emote('zipper', 'wobble'),
  'art:stone': emote('stone', 'shake'),
  'art:melting': emote('melting', 'wobble'),
  'art:ghostwink': emote('ghostwink', 'float'),
  'art:dice': emote('dice', 'hop'),
  'art:robothumb': emote('robothumb', 'bounce'),
  'art:rage': emote('rage', 'shake'),
  'art:pillow': emote('pillow', 'sleep'),
  'art:tearsjoy': emote('tearsjoy', 'laugh'),
  'art:genius': emote('genius', 'tilt'),
  'art:starcool': emote('starcool', 'bounce'),
  'art:sobbing': emote('sobbing', 'sob'),
  'art:hello': emote('hello', 'wave'),
  'art:handshake': emote('handshake', 'beat'),
  'art:hugheart': emote('hugheart', 'beat'),
  'art:shush': emote('shush', 'tilt'),
  'art:partytime': emote('partytime', 'bounce'),
  'art:panic': emote('panic', 'shake'),
  'art:yawn': emote('yawn', 'sleep'),
};

export function faceArt(value: string | null | undefined): FaceArt | null {
  if (value?.startsWith(STICKER_PREFIX)) return { src: mediaUrl(value.slice(STICKER_PREFIX.length)), srcset: '', round: false, anim: 'float' };
  if (value?.startsWith(IMG_PREFIX)) return { src: mediaUrl(value.slice(IMG_PREFIX.length)), srcset: '', round: true, anim: 'breathe' };
  return (value && FACE_ART[value]) || null;
}

export interface FrameArt {
  src: string;
  srcset: string;
  /** Radius of the ring's inner edge as a fraction of the image's half-width (measured from the
   *  picture: median over 180 directions). The face sits in front of the ring and fills it. */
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
  gold: frame('gold', 0.598, 'shine'),
  royal: frame('royal', 0.605, 'shine'),
  neon: frame('neon', 0.574, 'neon'),
  moon: frame('moon', 0.6, 'glow'),
  diamond: frame('diamond', 0.602, 'shine'),
  ice: frame('ice', 0.44, 'glow'),
  vine: frame('vine', 0.598, 'sway'),
  // drawn frame collection
  phoenixwing: frame('phoenixwing', 0.504, 'blaze'),
  voidswirl: frame('voidswirl', 0.39, 'spin'),
  saturn: frame('saturn', 0.46, 'spinslow'),
  blackhole: frame('blackhole', 0.4, 'spinslow'),
  ouroboros: frame('ouroboros', 0.516, 'blaze'),
  champion: frame('champion', 0.504, 'shine'),
  timedragon: frame('timedragon', 0.504, 'shine'),
  flamering: frame('flamering', 0.602, 'blaze'),
  stormring: frame('stormring', 0.504, 'zap'),
  cyberhex: frame('cyberhex', 0.504, 'neon'),
  hologram: frame('hologram', 0.55, 'neon'),
  laurelcrown: frame('laurelcrown', 0.547, 'shine'),
  crystalring: frame('crystalring', 0.551, 'shine'),
  prism: frame('prism', 0.5, 'spin'),
  carnival: frame('carnival', 0.531, 'sway'),
  frostring: frame('frostring', 0.56, 'glow'),
  arcanerune: frame('arcanerune', 0.574, 'spinslow'),
  gearworks: frame('gearworks', 0.563, 'spinslow'),
  kraken: frame('kraken', 0.535, 'sway'),
  fairy: frame('fairy', 0.484, 'sway'),
  puzzlering: frame('puzzlering', 0.55, 'glow'),
  scrollrune: frame('scrollrune', 0.52, 'glow'),
  wildvine: frame('wildvine', 0.574, 'sway'),
  stonerune: frame('stonerune', 0.559, 'glow'),
  tidewave: frame('tidewave', 0.535, 'sway'),
  candycane: frame('candycane', 0.559, 'shine'),
  pirate: frame('pirate', 0.563, 'sway'),
  porthole: frame('porthole', 0.531, 'shine'),
};

/** Frame values that now show drawn art: "art:<id>", plus the older animated "fx:<id>" ones. */
export function frameArt(value: string | null | undefined): FrameArt | null {
  if (!value) return null;
  if (value.startsWith(IMG_PREFIX)) return { src: mediaUrl(value.slice(IMG_PREFIX.length)), srcset: '', hole: 0.56, anim: 'glow' };
  const id = value.startsWith(ART_PREFIX) ? value.slice(4) : value.startsWith('fx:') ? value.slice(3) : null;
  return (id && FRAME_ART[id]) || null;
}

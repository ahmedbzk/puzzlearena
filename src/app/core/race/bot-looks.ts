/**
 * Cosmetics the offline bots wear (values of market items), so watching a bot shows
 * its own table theme and avatar frame, like a real player's. Online bots get theirs
 * from the server (picked from the market catalogue).
 */
const FRAMES = [
  'fx:fire',
  'fx:gold',
  'fx:ice',
  'fx:electric',
  'linear-gradient(135deg,#34d399,#059669)',
  'linear-gradient(135deg,#fb7185,#be123c)',
  'linear-gradient(135deg,#fde047,#f59e0b)',
  'linear-gradient(135deg,#22d3ee,#a855f7)',
  'conic-gradient(#f43f5e,#f59e0b,#eab308,#22c55e,#06b6d4,#6366f1,#d946ef,#f43f5e)',
  'conic-gradient(#e0f2fe,#67e8f9,#ffffff,#a5b4fc,#e0f2fe,#22d3ee,#e0f2fe)',
];
const TABLES = [
  'anim:ocean',
  'anim:sakura',
  'anim:lava',
  'anim:aurora',
  'anim:snow',
  'anim:galaxy',
  'radial-gradient(ellipse at 50% 40%,#1f5135 0%,#12301f 50%,#07140d 100%)',
  'radial-gradient(ellipse at 50% 40%,#6b4423 0%,#43291a 55%,#1e120a 100%)',
  'radial-gradient(ellipse at 50% 40%,#6b1838 0%,#3d0d22 55%,#14040b 100%)',
];

function hash(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface Look {
  frame: string | null;
  table: string | null;
}

/** Same bot (name) → same look every match. */
export function botLook(key: string): Look {
  const h = hash(key);
  return { frame: FRAMES[h % FRAMES.length], table: TABLES[(h >>> 8) % TABLES.length] };
}

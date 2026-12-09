/**
 * Memory boards played through the server (bot matches, Günün Oyunu): the client never
 * gets the deck. Each card turned up is sent here and only then its face is revealed,
 * so a player can't read the whole board from the page and clear it with perfect turns.
 *
 * The log is every flip in order: two flips make a turn. With it the server knows
 * whether the board was cleared, in how many turns and with how many wrong pairs.
 */

/** One flip: card position, client time (ms since the start, -1 if not timed) and server time. */
export interface Flip {
  c: number;
  t: number;
  s: number;
}

/** Two clicks can't come faster than this (ms). */
export const MIN_FLIP_GAP_MS = 120;
/** After a wrong pair the board stays locked for 750 ms on the client. */
export const MISS_LOCK_MS = 650;
/** The client clock may run ahead of the server's by this much between two flips (network jitter). */
const CLOCK_JITTER_MS = 1500;

export function parseFlips(raw: string | null | undefined): Flip[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list as Flip[]) : [];
  } catch {
    return [];
  }
}

export interface FlipState {
  matched: Set<number>;
  /** The first card of the turn in progress, or null. */
  open: number | null;
  turns: number;
  mistakes: number;
}

export function flipState(faces: number[], log: Flip[]): FlipState {
  const matched = new Set<number>();
  let mistakes = 0;
  for (let i = 0; i + 1 < log.length; i += 2) {
    const a = log[i].c, b = log[i + 1].c;
    if (faces[a] === faces[b]) matched.add(a).add(b);
    else mistakes++;
  }
  return { matched, open: log.length % 2 ? log[log.length - 1].c : null, turns: Math.floor(log.length / 2), mistakes };
}

/**
 * Checks one flip and adds it to the log. Returns an error text, or null when it was taken.
 * `t` is the client's elapsed time (bot matches; null when the server clock is used): it
 * may never run faster than the server's clock, so a result can't claim less time than
 * really passed between the flips.
 */
export function addFlip(faces: number[], log: Flip[], card: number, t: number | null, now: number): string | null {
  const n = faces.length;
  if (!Number.isInteger(card) || card < 0 || card >= n) return 'Geçersiz kart.';
  // Even an unlucky player needs far fewer flips than this.
  if (log.length >= n * 16) return 'Çok fazla hamle.';
  const state = flipState(faces, log);
  if (state.matched.has(card)) return 'Bu kart zaten eşleşti.';
  if (state.open === card) return 'Bu kart zaten açık.';
  const prev = log[log.length - 1];
  let clientT = -1;
  if (t !== null) {
    if (!Number.isFinite(t) || t < 0) return 'Geçersiz süre.';
    clientT = Math.round(t);
    if (prev && prev.t >= 0) {
      // After a wrong pair the board is locked for a moment before the next card.
      const missed = log.length % 2 === 0 && log.length >= 2 && faces[log[log.length - 2].c] !== faces[prev.c];
      const gap = missed ? MISS_LOCK_MS : MIN_FLIP_GAP_MS;
      if (clientT - prev.t < gap) return 'Geçersiz süre.';
      if (clientT - prev.t > now - prev.s + CLOCK_JITTER_MS) return 'Geçersiz süre.';
    }
  }
  log.push({ c: card, t: clientT, s: now });
  return null;
}

/** The board was cleared by this log (the last turn is complete). */
export function boardCleared(faces: number[], log: Flip[]): boolean {
  return log.length % 2 === 0 && flipState(faces, log).matched.size === faces.length;
}

/**
 * How long the opening show keeps the solution on screen before the countdown, by difficulty:
 * easy 2 s, medium 1.5 s, hard (and above) 1 s.
 *  - jigsaw: the solved picture, by piece count (up to 48 easy, up to 100 medium)
 *  - memory: every card face up, by card count (16 easy, 24 medium, 36+ hard)
 */
export function previewMs(game: 'jigsaw' | 'memory', size: number): number {
  if (game === 'memory') return size <= 16 ? 2000 : size <= 24 ? 1500 : 1000;
  return size <= 48 ? 2000 : size <= 100 ? 1500 : 1000;
}

/** The pieces' flight to the table after the picture (see JigsawEngine.playIntro). */
export const JIGSAW_FLY_MS = 1600;
/** Cards turning back down before "HAZIR". */
export const MEMORY_TURN_MS = 500;

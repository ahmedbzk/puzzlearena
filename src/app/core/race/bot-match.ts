import { firstValueFrom } from 'rxjs';
import { ApiService, GameId, StartMatchResponse, SubmitMatchResponse, errorMessage } from '../api/api.service';
import { BotLevel, botLevel } from '../play-modes';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { Racer } from './bot-race';

/**
 * A bot match as the server started it: the board (seed) and the bots' levels come from
 * the ticket, so the URL can't pick or replay a board, and the server can replay the same
 * bot race to decide the standings. Without a ticket (guest, offline, no energy left on a
 * closed mode…) the match is played on a local board and not saved.
 */
export interface BotMatch {
  ticketId: string | null;
  seed: number;
  levels: BotLevel[];
  /** Why there is no ticket (shown as a toast), if the server refused. */
  error: string | null;
}

/** Rivals picked in the setup lobby: `rakip` (1-3) and `zorluk` ("easy,hard,normal"). */
export function lobbyBots(rivals: string | null, levels: string | null): BotLevel[] {
  const n = Math.min(3, Math.max(1, Number(rivals) || 3));
  const picked = (levels ?? '').split(',').filter(Boolean).map((id) => botLevel(id).id);
  return Array.from({ length: n }, (_, i) => picked[i] ?? 'normal');
}

/** The bot levels last raced in a game and size ("Tekrar oyna" on the result page uses them). */
export function lastBotLevels(game: GameId, mode: number, count: number): BotLevel[] {
  let saved: BotLevel[] = [];
  try {
    const v = JSON.parse(localStorage.getItem('pa.lastBots.' + game) ?? 'null');
    if (v && v.mode === mode && Array.isArray(v.levels)) saved = v.levels.map((id: string) => botLevel(id).id);
  } catch {
    // no saved choice
  }
  return Array.from({ length: Math.min(3, Math.max(1, count)) }, (_, i) => saved[i] ?? 'normal');
}

export async function startBotMatch(api: ApiService, loggedIn: boolean, game: GameId, mode: number, levels: BotLevel[], onStart?: (r: StartMatchResponse) => void): Promise<BotMatch> {
  try {
    localStorage.setItem('pa.lastBots.' + game, JSON.stringify({ mode, levels }));
  } catch {
    // storage full / blocked
  }
  const local = (error: string | null): BotMatch => ({ ticketId: null, seed: randomSeed(), levels, error });
  if (!loggedIn) return local(null);
  try {
    const r = await firstValueFrom(api.startMatch(game, mode, levels));
    onStart?.(r);
    return { ticketId: r.ticketId, seed: r.seed, levels: r.bots, error: null };
  } catch (err) {
    return local(errorMessage(err));
  }
}

/** The standings the server decided, as racers (bots keep the colours the screen gave them). */
export function serverStandings(res: SubmitMatchResponse, shown: Racer[]): Racer[] | null {
  if (!res.standings?.length) return null;
  return res.standings.map((s, i) => {
    const same = shown.find((r) => (s.isPlayer ? r.isPlayer : !r.isPlayer && r.name === s.name));
    return {
      id: same?.id ?? `r-${i}`,
      name: same?.name ?? s.name,
      avatar: same?.avatar ?? s.avatar,
      color: same?.color ?? '#94a3b8',
      isPlayer: s.isPlayer,
      progress: s.progress,
      finishedAt: s.finishedAt,
    };
  });
}

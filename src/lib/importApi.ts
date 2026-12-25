import { Chess } from 'chess.js';
import type { GameRecord } from '../types/chess';

interface ChessComGame {
  url: string;
  pgn?: string;
  time_control?: string;
  end_time: number;
  time_class?: string;
  white: { username: string; rating: number; result: string };
  black: { username: string; rating: number; result: string };
  eco?: string;
}

function chessComResultToScore(whiteRes: string, blackRes: string): string {
  if (whiteRes === 'win') return '1-0';
  if (blackRes === 'win') return '0-1';
  const draws = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
  if (draws.includes(whiteRes) || draws.includes(blackRes)) return '1/2-1/2';
  return '*';
}

function extractPgnHeader(pgn: string, header: string): string | undefined {
  const re = new RegExp(`\\[${header}\\s+"([^"]*)"\\]`, 'i');
  return pgn.match(re)?.[1];
}

function formatEcoSlug(urlOrCode?: string): string | undefined {
  if (!urlOrCode) return undefined;
  if (!urlOrCode.includes('/')) return urlOrCode;
  const slug = urlOrCode.split('/').filter(Boolean).pop();
  if (!slug) return undefined;
  return slug
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 48);
}

function formatDateFromUnix(sec: number): string {
  const d = new Date(sec * 1000);
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

/**
 * Fetch recent games directly from Chess.com's public CORS-enabled API.
 * Throttles archive requests sequentially to avoid HTTP 429 rate limits.
 */
export async function fetchChessComGames(
  username: string,
  limit = 25,
  signal?: AbortSignal
): Promise<GameRecord[]> {
  const clean = username.trim().toLowerCase();
  if (!clean) throw new Error('Enter a Chess.com username.');

  const archivesRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(clean)}/games/archives`,
    { signal }
  );

  if (archivesRes.status === 404) {
    throw new Error(`No Chess.com player found for “${username}”. Check the spelling and try again.`);
  }
  if (archivesRes.status === 429) {
    throw new Error('Chess.com rate limit reached. Wait a moment and retry.');
  }
  if (!archivesRes.ok) {
    throw new Error(`Chess.com returned HTTP ${archivesRes.status}. Try again shortly.`);
  }

  const data = (await archivesRes.json()) as { archives?: string[] };
  const archives = data.archives ?? [];
  if (archives.length === 0) {
    throw new Error(`“${username}” has no public game archives yet.`);
  }

  const collected: GameRecord[] = [];
  // Read newest archive first, stepping backwards until we have enough games (max 4 months)
  for (let i = archives.length - 1; i >= 0 && collected.length < limit && i >= archives.length - 4; i--) {
    const monthUrl = archives[i];
    if (typeof monthUrl !== 'string' || !monthUrl.startsWith('https://api.chess.com/')) continue;
    const monthRes = await fetch(monthUrl, { signal });
    if (!monthRes.ok) continue;
    const monthData = (await monthRes.json()) as { games?: ChessComGame[] };
    const games = (monthData.games ?? []).slice().reverse();

    for (const g of games) {
      if (!g.pgn) continue;
      // Validate standard starting chess (skip weird variants chess.js can't parse)
      if (!g.pgn.includes('1.')) continue;
      const ecoUrl = extractPgnHeader(g.pgn, 'ECOUrl') ?? g.eco;
      const ecoCode = extractPgnHeader(g.pgn, 'ECO');

      collected.push({
        id: `chesscom-${g.url.split('/').pop() ?? g.end_time}`,
        source: 'chesscom',
        url: g.url,
        white: g.white.username,
        black: g.black.username,
        whiteRating: g.white.rating,
        blackRating: g.black.rating,
        result: chessComResultToScore(g.white.result, g.black.result),
        date: formatDateFromUnix(g.end_time),
        timestamp: g.end_time * 1000,
        timeControl: g.time_control,
        timeClass: g.time_class,
        openingName: formatEcoSlug(ecoUrl),
        openingEco: ecoCode,
        pgn: g.pgn,
        focusedUser: clean,
      });

      if (collected.length >= limit) break;
    }
  }

  if (collected.length === 0) {
    throw new Error(`No standard games found for “${username}”.`);
  }

  return collected;
}

interface LichessGame {
  id: string;
  speed?: string;
  createdAt?: number;
  lastMoveAt?: number;
  winner?: 'white' | 'black';
  players?: {
    white?: { user?: { name?: string }; rating?: number };
    black?: { user?: { name?: string }; rating?: number };
  };
  opening?: { eco?: string; name?: string };
  pgn?: string;
  moves?: string;
}

/**
 * Fetch recent games from Lichess NDJSON stream API.
 * Gracefully falls back with actionable error if blocked by CORS or rate limits.
 */
export async function fetchLichessGames(
  username: string,
  limit = 20,
  signal?: AbortSignal
): Promise<GameRecord[]> {
  const clean = username.trim();
  if (!clean) throw new Error('Enter a Lichess username.');

  let res: Response;
  try {
    res = await fetch(
      `https://lichess.org/api/games/user/${encodeURIComponent(clean)}?max=${limit}&pgnInJson=true&opening=true&perfType=bullet,blitz,rapid,classical`,
      {
        headers: { Accept: 'application/x-ndjson' },
        signal,
      }
    );
  } catch {
    throw new Error('Could not reach Lichess directly from the browser (network or CORS restriction). Export the PGN and paste it below instead.');
  }

  if (res.status === 404) {
    throw new Error(`No Lichess player found for “${username}”. Check the spelling and try again.`);
  }
  if (!res.ok) {
    throw new Error(`Lichess returned HTTP ${res.status}. Try pasting a PGN below.`);
  }

  const text = await res.text();
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  const games: GameRecord[] = [];

  for (const line of lines) {
    try {
      const g = JSON.parse(line) as LichessGame;
      if (!g.pgn) continue;
      const white = g.players?.white?.user?.name ?? 'Anonymous';
      const black = g.players?.black?.user?.name ?? 'Anonymous';
      const ts = g.lastMoveAt ?? g.createdAt ?? Date.now();
      const result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';

      games.push({
        id: `lichess-${g.id}`,
        source: 'lichess',
        url: `https://lichess.org/${g.id}`,
        white,
        black,
        whiteRating: g.players?.white?.rating,
        blackRating: g.players?.black?.rating,
        result,
        date: formatDateFromUnix(Math.floor(ts / 1000)),
        timestamp: ts,
        timeClass: g.speed,
        openingName: g.opening?.name,
        openingEco: g.opening?.eco,
        pgn: g.pgn,
        focusedUser: clean.toLowerCase(),
      });
    } catch {
      // Skip malformed NDJSON lines
    }
  }

  if (games.length === 0) {
    throw new Error(`No standard games found for Lichess user “${username}”.`);
  }

  return games;
}

/**
 * Parse a manual PGN or raw FEN string into a playable GameRecord.
 */
export function parseManualInput(raw: string): GameRecord {
  const input = raw.trim();
  if (!input) {
    throw new Error('Paste a PGN or FEN string to load.');
  }

  // Try FEN first if it looks like one (single line with slashes)
  if (!input.includes('\n') && input.split('/').length === 8) {
    const test = new Chess();
    try {
      test.load(input);
    } catch {
      throw new Error('Invalid FEN string. Check piece placement and turn fields.');
    }
    return {
      id: `fen-${Date.now()}`,
      source: 'pgn',
      white: 'White',
      black: 'Black',
      result: '*',
      date: formatDateFromUnix(Math.floor(Date.now() / 1000)),
      timestamp: Date.now(),
      pgn: `[SetUp "1"]\n[FEN "${input}"]\n\n*`,
      initialFen: input,
      event: 'Custom Position',
    };
  }

  // Parse as PGN
  const chess = new Chess();
  try {
    chess.loadPgn(input);
  } catch {
    throw new Error('Could not parse PGN. Ensure moves use standard algebraic notation (e.g. 1. e4 e5).');
  }

  const headers = chess.getHeaders();
  const white = headers.White ?? 'White';
  const black = headers.Black ?? 'Black';
  const result = headers.Result ?? '*';
  const whiteRating = headers.WhiteElo ? Number(headers.WhiteElo) : undefined;
  const blackRating = headers.BlackElo ? Number(headers.BlackElo) : undefined;

  return {
    id: `pgn-${Date.now()}`,
    source: 'pgn',
    white,
    black,
    whiteRating: Number.isFinite(whiteRating) ? whiteRating : undefined,
    blackRating: Number.isFinite(blackRating) ? blackRating : undefined,
    result,
    date: headers.Date ?? formatDateFromUnix(Math.floor(Date.now() / 1000)),
    timestamp: Date.now(),
    openingName: headers.Opening,
    openingEco: headers.ECO,
    pgn: input,
    initialFen: headers.FEN,
    event: headers.Event,
  };
}

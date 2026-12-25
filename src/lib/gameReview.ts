import { Chess } from 'chess.js';
import {
  REVIEW_VERSION,
  type AnalyzedMove,
  type GameRecord,
  type GameReviewSummary,
  type MoveClassification,
  type PlayerSummary,
  type ReviewProgress,
  type Score,
} from '../types/chess';
import { classifyMove } from './classifier';
import { computeGameAccuracy, estimatePlayerElo } from './math';
import { ensureOpeningsLoaded, lookupOpening } from './openings';
import { StockfishEngine, uciPvToSan } from './stockfish';

export interface ReplayMove {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  promotion?: string;
  isCapture: boolean;
  isCheck: boolean;
  isCastle: boolean;
  isEnPassant: boolean;
  fenBefore: string;
  fenAfter: string;
  legalMoveCount: number;
}

export function extractGameMoves(game: GameRecord): { startFen: string; moves: ReplayMove[] } {
  const chess = new Chess();
  if (game.initialFen) {
    chess.load(game.initialFen);
  } else {
    chess.loadPgn(game.pgn);
  }

  const startFen = game.initialFen ?? new Chess().fen();
  const verbose = chess.history({ verbose: true });

  const replay = new Chess(startFen);
  const moves: ReplayMove[] = [];

  for (let i = 0; i < verbose.length; i++) {
    const m = verbose[i];
    const fenBefore = replay.fen();
    const legalMoveCount = replay.moves().length;
    const made = replay.move({ from: m.from, to: m.to, promotion: m.promotion });
    const fenAfter = replay.fen();
    const uci = `${m.from}${m.to}${m.promotion ?? ''}`;

    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: m.color,
      san: made.san,
      uci,
      from: m.from,
      to: m.to,
      piece: m.piece,
      captured: m.captured,
      promotion: m.promotion,
      isCapture: Boolean(m.captured),
      isCheck: replay.isCheck(),
      isCastle: made.isKingsideCastle() || made.isQueensideCastle(),
      isEnPassant: made.isEnPassant(),
      fenBefore,
      fenAfter,
      legalMoveCount,
    });
  }

  return { startFen, moves };
}

function emptyCounts(): Record<MoveClassification, number> {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    forced: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

/**
 * Full batch game review using Stockfish WASM (MultiPV=2) and our
 * honest Win%-based classifier with Brilliant/Great/Miss heuristics.
 */
export async function runGameReview(params: {
  game: GameRecord;
  engine: StockfishEngine;
  depth: number;
  onProgress: (p: ReviewProgress) => void;
  signal: AbortSignal;
}): Promise<GameReviewSummary> {
  const { game, engine, depth, onProgress, signal } = params;
  const { startFen, moves } = extractGameMoves(game);

  if (moves.length === 0) {
    throw new Error('This game has no moves to review.');
  }

  const totalPositions = moves.length + 1;
  onProgress({
    running: true,
    currentPly: 0,
    totalPlies: totalPositions,
    statusText: 'Starting Stockfish engine…',
  });

  await Promise.all([engine.init(), ensureOpeningsLoaded()]);

  const evals: Array<{ bestScore: Score; secondBestScore?: Score; bestMoveUci?: string; bestPv: string[] }> = [];

  // Analyze starting position + position after every move
  const fens = [startFen, ...moves.map((m) => m.fenAfter)];

  for (let i = 0; i < fens.length; i++) {
    if (signal.aborted) {
      throw new Error('ABORTED');
    }

    onProgress({
      running: true,
      currentPly: i,
      totalPlies: totalPositions,
      statusText: i === 0 ? 'Evaluating starting position…' : `Analyzing move ${Math.ceil(i / 2)} of ${Math.ceil(moves.length / 2)}…`,
    });

    // Skip deep search for forced-only responses after book? Still need eval after move.
    const posEval = await engine.analyzePosition(fens[i], depth, 2);
    const best = posEval.lines[0];
    const second = posEval.lines[1];

    evals.push({
      bestScore: best?.score ?? { cp: 0 },
      secondBestScore: second?.score,
      bestMoveUci: best?.pv[0],
      bestPv: best?.pv ?? [],
    });
  }

  // Classify every move
  const sanHistory: string[] = [];
  const analyzedMoves: AnalyzedMove[] = [];
  let deepestOpening: { eco: string; name: string } | undefined;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    sanHistory.push(m.san);
    const { isBookMove, opening } = lookupOpening(sanHistory, m.fenAfter);
    if (opening) deepestOpening = opening;

    const beforeEval = evals[i];
    const afterEval = evals[i + 1];
    const bestPvSan = beforeEval.bestPv.length > 0
      ? uciPvToSan(m.fenBefore, beforeEval.bestPv, 5)
      : undefined;
    const afterPvSan = afterEval.bestPv.length > 0
      ? uciPvToSan(m.fenAfter, afterEval.bestPv, 4)
      : undefined;
    const bestMoveSan = bestPvSan?.[0];

    const prevMove = analyzedMoves[i - 1];

    const result = classifyMove({
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      uci: m.uci,
      san: m.san,
      from: m.from,
      to: m.to,
      piece: m.piece,
      captured: m.captured,
      isCapture: m.isCapture,
      isCheck: m.isCheck,
      color: m.color,
      legalMoveCount: m.legalMoveCount,
      isBookMove,
      openingName: opening?.name,
      scoreBefore: beforeEval.bestScore,
      scoreAfter: afterEval.bestScore,
      bestMoveUci: beforeEval.bestMoveUci,
      bestMoveSan,
      secondBestScore: beforeEval.secondBestScore,
      bestPvSan,
      afterPvSan,
      prevOpponentEpLoss: prevMove?.epLoss,
      prevOpponentScoreBefore: prevMove?.scoreBefore,
      prevMoveWasCapture: prevMove?.isCapture,
      prevMoveTo: prevMove?.to,
    });

    analyzedMoves.push({
      ...m,
      scoreBefore: beforeEval.bestScore,
      scoreAfter: afterEval.bestScore,
      winBefore: result.winBefore,
      winAfter: result.winAfter,
      whiteWinAfter: result.whiteWinAfter,
      epLoss: result.epLoss,
      accuracy: result.accuracy,
      bestMoveUci: beforeEval.bestMoveUci,
      bestMoveSan,
      secondBestScore: beforeEval.secondBestScore,
      classification: result.classification,
      openingName: opening?.name,
      openingEco: opening?.eco,
      explanation: result.explanation,
      pv: beforeEval.bestPv,
      bestPvSan,
      afterPvSan,
    });
  }

  const whiteMoves = analyzedMoves.filter((m) => m.color === 'w');
  const blackMoves = analyzedMoves.filter((m) => m.color === 'b');

  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  for (const m of whiteMoves) whiteCounts[m.classification]++;
  for (const m of blackMoves) blackCounts[m.classification]++;

  const whiteAccuracy = computeGameAccuracy(whiteMoves);
  const blackAccuracy = computeGameAccuracy(blackMoves);

  const white: PlayerSummary = {
    name: game.white,
    rating: game.whiteRating,
    accuracy: whiteAccuracy,
    estimatedElo: estimatePlayerElo(whiteMoves),
    counts: whiteCounts,
  };

  const black: PlayerSummary = {
    name: game.black,
    rating: game.blackRating,
    accuracy: blackAccuracy,
    estimatedElo: estimatePlayerElo(blackMoves),
    counts: blackCounts,
  };

  return {
    gameId: game.id,
    version: REVIEW_VERSION,
    depth,
    analyzedAt: Date.now(),
    white,
    black,
    moves: analyzedMoves,
    startScore: evals[0]?.bestScore ?? { cp: 0 },
    openingName: deepestOpening?.name ?? game.openingName,
    openingEco: deepestOpening?.eco ?? game.openingEco,
  };
}

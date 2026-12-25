import { Chess, type Square, type PieceSymbol } from 'chess.js';
import type { MoveClassification, Score, Side } from '../types/chess';
import { formatScore, scoreToCp, scoreToWinPercent, winLossToAccuracy } from './math';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

function opposite(side: Side): Side {
  return side === 'w' ? 'b' : 'w';
}

function countMaterial(chess: Chess, side: Side): number {
  let sum = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.color === side && sq.type !== 'k') {
        sum += PIECE_VALUES[sq.type];
      }
    }
  }
  return sum;
}

/**
 * Standard Static Exchange Evaluation (SEE) on `square` for the piece
 * currently sitting there. Returns the net material (in pawns) the
 * attacker (`opposite(defenderColor)`) wins if both sides play the best
 * sequence of recaptures on that square.
 */
function staticHangingRisk(chess: Chess, square: Square, defenderColor: Side): number {
  const target = chess.get(square);
  if (!target || target.color !== defenderColor || target.type === 'k') return 0;

  const attackerColor = opposite(defenderColor);
  const atkSquares = chess.attackers(square, attackerColor);
  if (atkSquares.length === 0) return 0;

  const defSquares = chess.attackers(square, defenderColor);

  const atkVals = atkSquares
    .map((sq) => PIECE_VALUES[chess.get(sq)?.type ?? 'p'])
    .sort((a, b) => a - b);
  const defVals = defSquares
    .map((sq) => PIECE_VALUES[chess.get(sq)?.type ?? 'p'])
    .sort((a, b) => a - b);

  const gains: number[] = [PIECE_VALUES[target.type]];
  let aIdx = 0;
  let dIdx = 0;
  let sideToCapture: 'def' | 'atk' = 'def';
  let onSquareVal = atkVals[aIdx++];

  while (true) {
    if (sideToCapture === 'def') {
      if (dIdx >= defVals.length) break;
      gains.push(onSquareVal - gains[gains.length - 1]);
      onSquareVal = defVals[dIdx++];
      sideToCapture = 'atk';
    } else {
      if (aIdx >= atkVals.length) break;
      gains.push(onSquareVal - gains[gains.length - 1]);
      onSquareVal = atkVals[aIdx++];
      sideToCapture = 'def';
    }
  }

  for (let i = gains.length - 2; i >= 0; i--) {
    gains[i] = -Math.max(-gains[i], gains[i + 1]);
  }
  return Math.max(0, gains[0]);
}

function findHangingPieces(chess: Chess, side: Side): Array<{ square: Square; type: PieceSymbol; risk: number }> {
  const out: Array<{ square: Square; type: PieceSymbol; risk: number }> = [];
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== side || sq.type === 'k' || sq.type === 'p') continue;
      const risk = staticHangingRisk(chess, sq.square, side);
      if (risk >= 2) {
        out.push({ square: sq.square, type: sq.type, risk });
      }
    }
  }
  out.sort((a, b) => b.risk - a.risk);
  return out;
}

interface SacrificeInfo {
  isSacrifice: boolean;
  pieceName?: string;
  square?: string;
}

/**
 * Strict, honest sacrifice detector.
 * Explicitly rejects equal/favorable trades (e.g. N×B, B×N, R×R, Q×Q),
 * fork escapes, trapped pieces, and danger-level counter-captures.
 */
function detectGenuineSacrifice(params: {
  fenBefore: string;
  fenAfter: string;
  movedTo: Square;
  movedFrom: Square;
  movedPiece: PieceSymbol;
  capturedPiece?: PieceSymbol;
  color: Side;
  isCapture: boolean;
  isCheck: boolean;
}): SacrificeInfo {
  const { fenBefore, fenAfter, movedTo, movedFrom, movedPiece, capturedPiece, color, isCapture, isCheck } = params;

  if (movedPiece === 'p') return { isSacrifice: false };

  const capVal = capturedPiece ? PIECE_VALUES[capturedPiece] : 0;
  const movedVal = PIECE_VALUES[movedPiece];

  if (isCapture && capVal >= movedVal) {
    return { isSacrifice: false };
  }

  const before = new Chess(fenBefore);
  const after = new Chess(fenAfter);
  const opponent = opposite(color);

  const riskOnMoved = staticHangingRisk(after, movedTo, color);
  const netMovedLoss = riskOnMoved - capVal;
  const isMovedPieceSac = netMovedLoss >= 2;

  const hangingBefore = findHangingPieces(before, color);
  const hangingAfter = findHangingPieces(after, color);
  const prevTopRisk = hangingBefore[0]?.risk ?? 0;

  const leftOtherPiece = hangingAfter.find((h) => {
    if (h.square === movedTo) return false;
    const existedBefore = hangingBefore.find((b) => b.square === h.square);
    const netOtherLoss = h.risk - capVal;
    return netOtherLoss >= 2 && (!existedBefore || h.risk > existedBefore.risk + 1);
  });

  if (!isMovedPieceSac && !leftOtherPiece) {
    return { isSacrifice: false };
  }

  if (hangingBefore.length >= 2 && !leftOtherPiece && riskOnMoved <= prevTopRisk) {
    return { isSacrifice: false };
  }

  if (leftOtherPiece && capVal >= leftOtherPiece.risk - 1) {
    return { isSacrifice: false };
  }

  if (isMovedPieceSac && !leftOtherPiece) {
    const pieceCandidates = before.moves({ square: movedFrom, verbose: true });
    const hadSafeEscape = pieceCandidates.some((cand) => {
      const test = new Chess(fenBefore);
      test.move(cand);
      return staticHangingRisk(test, cand.to as Square, color) < 2;
    });
    const wasAlreadyHanging = hangingBefore.some((h) => h.square === movedFrom);
    if (!hadSafeEscape && wasAlreadyHanging) {
      return { isSacrifice: false };
    }
  }

  if (!isCheck && isCapture) {
    const ourRisk = Math.max(netMovedLoss, leftOtherPiece ? leftOtherPiece.risk - capVal : 0);
    const oppHanging = findHangingPieces(after, opponent);
    if ((oppHanging[0]?.risk ?? 0) >= ourRisk) {
      return { isSacrifice: false };
    }
  }

  const matDiff = countMaterial(after, color) - countMaterial(after, opponent);
  if (matDiff >= 9) return { isSacrifice: false };

  if (isMovedPieceSac) {
    return { isSacrifice: true, pieceName: PIECE_NAMES[movedPiece], square: movedTo };
  }

  return {
    isSacrifice: true,
    pieceName: PIECE_NAMES[leftOtherPiece!.type],
    square: leftOtherPiece!.square,
  };
}

/**
 * Inspect what the opponent's best reply actually does (capture a piece, give
 * check, deliver mate) so explanations read like a real coach.
 */
function describeBadMoveCause(params: {
  fenBefore: string;
  fenAfter: string;
  to: Square;
  piece: PieceSymbol;
  color: Side;
  scoreBefore: Score;
  scoreAfter: Score;
  bestMoveSan?: string;
  afterPvSan?: string[];
  bestPvSan?: string[];
  severity: 'inaccuracy' | 'mistake' | 'miss' | 'blunder';
}): string {
  const { fenBefore, fenAfter, to, piece, color, scoreBefore, scoreAfter, bestMoveSan, afterPvSan, severity } = params;
  const reply = afterPvSan?.[0];

  // Check for forced checkmate walked into or missed
  if (scoreAfter.mate !== undefined) {
    const signedAfter = color === 'w' ? scoreAfter.mate : -scoreAfter.mate;
    if (signedAfter < 0) {
      const m = Math.abs(signedAfter);
      return reply
        ? `Allows forced checkmate in ${m} starting with ${reply}.`
        : `Allows forced checkmate in ${m}.`;
    }
  }
  if (scoreBefore.mate !== undefined) {
    const signedBefore = color === 'w' ? scoreBefore.mate : -scoreBefore.mate;
    if (signedBefore > 0 && scoreAfter.mate === undefined) {
      return bestMoveSan
        ? `Missed a forced checkmate in ${Math.abs(signedBefore)} with ${bestMoveSan}.`
        : `Missed a forced checkmate in ${Math.abs(signedBefore)}.`;
    }
  }

  // Check if the opponent's immediate reply captures a piece on `to` or another hanging piece
  if (reply) {
    try {
      const after = new Chess(fenAfter);
      const replyMove = after.move(reply);
      if (replyMove && replyMove.captured) {
        const capName = PIECE_NAMES[replyMove.captured];
        if (replyMove.to === to && replyMove.captured === piece) {
          return `Leaves your ${capName} on ${to} open to ${reply}.`;
        }
        return `Lets your opponent win the ${capName} on ${replyMove.to} with ${reply}.`;
      }
      if (replyMove && after.isCheck()) {
        return `Walks into a strong check with ${reply}.`;
      }
    } catch {
      // Ignore SAN parse failure
    }
  }

  // Check if our own best move was a winning capture we missed
  if (bestMoveSan && (severity === 'miss' || severity === 'blunder' || severity === 'mistake')) {
    try {
      const before = new Chess(fenBefore);
      const best = before.move(bestMoveSan);
      if (best && best.captured) {
        const capName = PIECE_NAMES[best.captured];
        if (severity === 'miss') {
          return `Missed a chance to take the ${capName} on ${best.to} with ${bestMoveSan}.`;
        }
        return `Passed up ${bestMoveSan}, which wins the ${capName} on ${best.to}.`;
      }
      if (best && before.isCheck()) {
        return severity === 'miss'
          ? `Missed the forcing check ${bestMoveSan}.`
          : `Gives up a strong attack—${bestMoveSan} kept the pressure on.`;
      }
    } catch {
      // Ignore
    }
  }

  // Clean fallback phrasing with zero numeric jargon
  if (severity === 'miss') {
    return bestMoveSan
      ? `Missed a winning tactic—${bestMoveSan} punished the last move.`
      : 'Missed a strong chance to keep the upper hand.';
  }
  if (severity === 'blunder') {
    return bestMoveSan
      ? `Gives away a big advantage. ${bestMoveSan} kept things safe.`
      : 'Gives away a big advantage and puts the game in trouble.';
  }
  if (severity === 'mistake') {
    return bestMoveSan
      ? `Gives your opponent a clear chance. ${bestMoveSan} was much steadier.`
      : 'Gives your opponent a clear opening.';
  }
  return bestMoveSan
    ? `Slightly imprecise—${bestMoveSan} kept better control.`
    : 'A small inaccuracy that gives your opponent easier play.';
}

function positionFeel(score: Score, side: Side): string {
  if (score.mate !== undefined) {
    const signed = side === 'w' ? score.mate : -score.mate;
    if (signed > 0) return `forces mate in ${Math.abs(signed)}`;
    if (signed < 0) return `remains under mate threat`;
  }
  const win = scoreToWinPercent(score, side);
  if (win >= 80) return 'keeps a winning game';
  if (win >= 64) return 'keeps a clear edge';
  if (win >= 54) return 'keeps a slight edge';
  if (win >= 46) return 'keeps things balanced';
  return 'fights to stay in the game';
}

export interface ClassifyMoveInput {
  fenBefore: string;
  fenAfter: string;
  uci: string;
  san: string;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  isCapture: boolean;
  isCheck: boolean;
  color: Side;
  legalMoveCount: number;
  isBookMove: boolean;
  openingName?: string;
  scoreBefore: Score;
  scoreAfter: Score;
  bestMoveUci?: string;
  bestMoveSan?: string;
  secondBestScore?: Score;
  bestPvSan?: string[];
  afterPvSan?: string[];
  prevOpponentEpLoss?: number;
  prevOpponentScoreBefore?: Score;
  prevMoveWasCapture?: boolean;
  prevMoveTo?: string;
}

export interface ClassifyMoveOutput {
  classification: MoveClassification;
  winBefore: number;
  winAfter: number;
  whiteWinAfter: number;
  epLoss: number;
  accuracy: number;
  explanation: string;
}

export function classifyMove(input: ClassifyMoveInput): ClassifyMoveOutput {
  const {
    fenBefore,
    fenAfter,
    uci,
    from,
    to,
    piece,
    captured,
    isCapture,
    isCheck,
    color,
    legalMoveCount,
    isBookMove,
    openingName,
    scoreBefore,
    scoreAfter,
    bestMoveUci,
    bestMoveSan,
    secondBestScore,
    bestPvSan,
    afterPvSan,
    prevOpponentEpLoss,
    prevOpponentScoreBefore,
    prevMoveWasCapture,
    prevMoveTo,
  } = input;

  const winBefore = scoreToWinPercent(scoreBefore, color);
  const winAfter = scoreToWinPercent(scoreAfter, color);
  const whiteWinAfter = scoreToWinPercent(scoreAfter, 'w');
  const winLoss = Math.max(0, winBefore - winAfter);
  const epLoss = winLoss / 100;
  const accuracy = winLossToAccuracy(winBefore, winAfter);

  const cpBefore = color === 'w' ? scoreToCp(scoreBefore) : -scoreToCp(scoreBefore);
  const cpAfter = color === 'w' ? scoreToCp(scoreAfter) : -scoreToCp(scoreAfter);
  const cpLoss = Math.max(0, cpBefore - cpAfter);
  const isSameSqRecapture = Boolean(prevMoveWasCapture && isCapture && prevMoveTo === to);

  const isTopMove = Boolean(bestMoveUci && uci === bestMoveUci);
  const beforeChess = new Chess(fenBefore);
  const wasInCheck = beforeChess.isCheck();

  // 1. Forced move
  if (legalMoveCount <= 1) {
    return {
      classification: 'forced',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss: 0,
      accuracy: 100,
      explanation: wasInCheck
        ? 'The only legal way out of check.'
        : 'The only legal move on the board.',
    };
  }

  // 2. Book move
  if (isBookMove) {
    return {
      classification: 'book',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy: Math.max(accuracy, 95),
      explanation: openingName
        ? `Opening theory — ${openingName}.`
        : 'Standard opening theory.',
    };
  }

  // 3. Brilliant (strict, honest, rating-agnostic material sacrifice)
  if ((isTopMove || epLoss < 0.015) && winBefore < 82 && winAfter >= 45) {
    const sac = detectGenuineSacrifice({
      fenBefore,
      fenAfter,
      movedTo: to as Square,
      movedFrom: from as Square,
      movedPiece: piece as PieceSymbol,
      capturedPiece: captured as PieceSymbol | undefined,
      color,
      isCapture,
      isCheck,
    });
    if (sac.isSacrifice) {
      return {
        classification: 'brilliant',
        winBefore,
        winAfter,
        whiteWinAfter,
        epLoss,
        accuracy: Math.max(accuracy, 98),
        explanation: `Sacrifices the ${sac.pieceName} on ${sac.square}—and it works out well (${formatScore(scoreAfter, 'w')}).`,
      };
    }
  }

  // 4. Great move (only strong move)
  if (isTopMove && secondBestScore) {
    const secondWin = scoreToWinPercent(secondBestScore, color);
    const gap = winBefore - secondWin;
    const isTrivialRecapture =
      isCapture &&
      captured !== undefined &&
      PIECE_VALUES[captured as PieceSymbol] >= PIECE_VALUES[piece as PieceSymbol];
    const crossesOutcomeTier =
      (secondWin < 35 && winAfter >= 45) || (secondWin < 60 && winAfter >= 78);

    if ((gap >= 18 || (crossesOutcomeTier && gap >= 12)) && !isTrivialRecapture) {
      return {
        classification: 'great',
        winBefore,
        winAfter,
        whiteWinAfter,
        epLoss,
        accuracy: 100,
        explanation: `The only strong move here—anything else falls apart (${formatScore(secondBestScore, 'w')}).`,
      };
    }
  }

  // 5. Best move
  if (isTopMove || epLoss < 0.005) {
    const action = isCheck
      ? 'Delivers check and '
      : isCapture && captured
      ? `Takes the ${PIECE_NAMES[captured as PieceSymbol]} and `
      : '';
    return {
      classification: 'best',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy: Math.max(accuracy, 99),
      explanation: `Best move—${action}${positionFeel(scoreAfter, color)}.`,
    };
  }

  // 6. Natural same-square recapture while still comfortably winning
  if (isSameSqRecapture && winAfter >= 70 && epLoss < 0.14) {
    return {
      classification: 'good',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy,
      explanation: bestMoveSan
        ? `Simple recapture that keeps a clear win. ${bestMoveSan} was even sharper.`
        : 'Simple recapture that keeps a clear win.',
    };
  }

  // 7. Miss — only when not falling into clearly losing territory (winAfter >= 32%)
  if (
    prevOpponentEpLoss !== undefined &&
    prevOpponentEpLoss >= 0.10 &&
    epLoss >= 0.10 &&
    winAfter >= 32 &&
    prevOpponentScoreBefore
  ) {
    const preOppWin = scoreToWinPercent(prevOpponentScoreBefore, color);
    if (winAfter <= preOppWin + 8 && bestMoveSan) {
      return {
        classification: 'miss',
        winBefore,
        winAfter,
        whiteWinAfter,
        epLoss,
        accuracy,
        explanation: describeBadMoveCause({
          fenBefore,
          fenAfter,
          to: to as Square,
          piece: piece as PieceSymbol,
          color,
          scoreBefore,
          scoreAfter,
          bestMoveSan,
          afterPvSan,
          bestPvSan,
          severity: 'miss',
        }),
      };
    }
  }
  if (winBefore >= 75 && winAfter >= 38 && epLoss >= 0.18) {
    return {
      classification: 'miss',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy,
      explanation: describeBadMoveCause({
        fenBefore,
        fenAfter,
        to: to as Square,
        piece: piece as PieceSymbol,
        color,
        scoreBefore,
        scoreAfter,
        bestMoveSan,
        afterPvSan,
        bestPvSan,
        severity: 'miss',
      }),
    };
  }

  // 8. Blunder vs Mistake
  if (epLoss >= 0.20) {
    if (winBefore < 28 && !isSameSqRecapture) {
      return {
        classification: 'mistake',
        winBefore,
        winAfter,
        whiteWinAfter,
        epLoss,
        accuracy,
        explanation: describeBadMoveCause({
          fenBefore,
          fenAfter,
          to: to as Square,
          piece: piece as PieceSymbol,
          color,
          scoreBefore,
          scoreAfter,
          bestMoveSan,
          afterPvSan,
          bestPvSan,
          severity: 'mistake',
        }),
      };
    }
    return {
      classification: 'blunder',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy,
      explanation: describeBadMoveCause({
        fenBefore,
        fenAfter,
        to: to as Square,
        piece: piece as PieceSymbol,
        color,
        scoreBefore,
        scoreAfter,
        bestMoveSan,
        afterPvSan,
        bestPvSan,
        severity: 'blunder',
      }),
    };
  }

  // 9. Mistake
  if (epLoss >= 0.10 || (cpLoss >= 160 && !isSameSqRecapture && winAfter < 85)) {
    return {
      classification: 'mistake',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy,
      explanation: describeBadMoveCause({
        fenBefore,
        fenAfter,
        to: to as Square,
        piece: piece as PieceSymbol,
        color,
        scoreBefore,
        scoreAfter,
        bestMoveSan,
        afterPvSan,
        bestPvSan,
        severity: 'mistake',
      }),
    };
  }

  // 10. Inaccuracy
  if (epLoss >= 0.05 && cpLoss >= 90) {
    return {
      classification: 'inaccuracy',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy,
      explanation: describeBadMoveCause({
        fenBefore,
        fenAfter,
        to: to as Square,
        piece: piece as PieceSymbol,
        color,
        scoreBefore,
        scoreAfter,
        bestMoveSan,
        afterPvSan,
        bestPvSan,
        severity: 'inaccuracy',
      }),
    };
  }

  if (epLoss < 0.02) {
    return {
      classification: 'excellent',
      winBefore,
      winAfter,
      whiteWinAfter,
      epLoss,
      accuracy,
      explanation: bestMoveSan
        ? `Strong move—nearly as good as ${bestMoveSan}.`
        : `Strong move—${positionFeel(scoreAfter, color)}.`,
    };
  }

  return {
    classification: 'good',
    winBefore,
    winAfter,
    whiteWinAfter,
    epLoss,
    accuracy,
    explanation: bestMoveSan
      ? `Solid choice. ${bestMoveSan} was slightly cleaner.`
      : `Solid choice—${positionFeel(scoreAfter, color)}.`,
  };
}

import type { MoveClassification, Score, Side } from '../types/chess';

const WIN_PROB_K = 0.00368208;
const MAX_CP = 1000;

/**
 * Converts a Stockfish score (from White's perspective) to a clamped
 * centipawn equivalent suitable for win-probability calculation.
 */
export function scoreToCp(score: Score): number {
  if (score.mate !== undefined) {
    if (score.mate === 0) return 0;
    const sign = score.mate > 0 ? 1 : -1;
    // Smoothly map forced mate closer to +/-1000 as mate distance shrinks
    return sign * (MAX_CP - Math.min(Math.abs(score.mate), 20) * 6);
  }
  return Math.max(-MAX_CP, Math.min(MAX_CP, score.cp ?? 0));
}

/**
 * Lichess empirical logistic curve converting centipawns to Win% (0..100).
 * White's perspective when passing White's score.
 */
export function scoreToWinPercent(score: Score, perspective: Side = 'w'): number {
  let winWhite: number;
  if (score.mate !== undefined) {
    if (score.mate > 0) {
      winWhite = 100 - Math.min(Math.abs(score.mate), 15) * 0.12;
    } else if (score.mate < 0) {
      winWhite = Math.min(Math.abs(score.mate), 15) * 0.12;
    } else {
      winWhite = 50;
    }
  } else {
    const cp = Math.max(-MAX_CP, Math.min(MAX_CP, score.cp ?? 0));
    winWhite = 50 + 50 * (2 / (1 + Math.exp(-WIN_PROB_K * cp)) - 1);
  }

  const clamped = Math.max(0, Math.min(100, winWhite));
  return perspective === 'w' ? clamped : 100 - clamped;
}

/**
 * Lichess exponential decay formula turning Win% drop into per-move Accuracy% (0..100).
 */
export function winLossToAccuracy(winBefore: number, winAfter: number): number {
  const drop = Math.max(0, winBefore - winAfter);
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Computes overall player game accuracy by blending volatility-weighted
 * move accuracy and harmonic mean (similar to Lichess's approach).
 */
export function computeGameAccuracy(
  moves: Array<{ winBefore: number; accuracy: number; classification: MoveClassification }>
): number {
  const eligible = moves.filter((m) => m.classification !== 'book' && m.classification !== 'forced');
  const sample = eligible.length > 0 ? eligible : moves;
  if (sample.length === 0) return 100;

  // Weight critical/uncertain positions slightly higher than completely decided positions
  let weightedSum = 0;
  let totalWeight = 0;
  for (const m of sample) {
    const uncertainty = 1 - Math.abs(m.winBefore - 50) / 55;
    const weight = Math.max(0.4, Math.min(1.5, 0.55 + uncertainty));
    weightedSum += m.accuracy * weight;
    totalWeight += weight;
  }
  const weightedMean = weightedSum / totalWeight;

  // Harmonic mean tempers the effect of ignoring severe blunders
  const harmonicDenom = sample.reduce((acc, m) => acc + 1 / Math.max(m.accuracy, 5), 0);
  const harmonicMean = sample.length / harmonicDenom;

  const blended = weightedMean * 0.65 + harmonicMean * 0.35;
  return Math.round(Math.max(0, Math.min(100, blended)) * 10) / 10;
}

/**
 * Pure, single-pass performance-based Elo estimate (no account-rating anchoring).
 * Uses competitive-phase weighted ACPL (clamped at 500 cp per move so hanging
 * pieces & missed mates register without infinite spikes; already-decided moves
 * where winBefore > 88% or < 12% carry 0.4× weight so "garbage time" captures
 * don't inflate the score), mapped via the empirical ACPL→Elo exponential curve
 * with a mild severe-error penalty for blunders and misses.
 *
 * Note: Chess.com's official Game Rating heavily anchors toward the player's
 * account rating prior; this estimator grades purely from the moves played.
 */
export function estimatePlayerElo(
  moves: Array<{
    color: Side;
    scoreBefore: Score;
    scoreAfter: Score;
    winBefore: number;
    classification: MoveClassification;
  }>
): number {
  let cpWeightedSum = 0;
  let weightSum = 0;
  let severeCount = 0;
  let sampleCount = 0;

  for (const m of moves) {
    if (m.classification === 'book' || m.classification === 'forced') continue;
    const before = m.color === 'w' ? scoreToCp(m.scoreBefore) : -scoreToCp(m.scoreBefore);
    const after = m.color === 'w' ? scoreToCp(m.scoreAfter) : -scoreToCp(m.scoreAfter);
    const loss = Math.max(0, Math.min(500, before - after));

    const decided = m.winBefore > 88 || m.winBefore < 12;
    const w = decided ? 0.4 : 1.0;

    cpWeightedSum += loss * w;
    weightSum += w;
    sampleCount++;

    if (m.classification === 'blunder' || m.classification === 'miss') {
      severeCount++;
    }
  }

  if (sampleCount === 0 || weightSum === 0) return 1200;

  const weightedAcpl = cpWeightedSum / weightSum;
  // Empirical exponential fit: ~10cp→2670, ~20cp→2370, ~35cp→1990, ~50cp→1670, ~80cp→1180, ~128cp→670
  const baseElo = 3000 * Math.exp(-0.0117 * weightedAcpl);
  const severePenalty = Math.min(180, (severeCount / sampleCount) * 750);

  let raw = baseElo - severePenalty;

  // Gently damp extreme estimates on very short games (< 8 non-book moves)
  if (sampleCount < 8) {
    const t = sampleCount / 8;
    raw = raw * t + 1200 * (1 - t);
  }

  return Math.round(Math.max(100, Math.min(2900, raw)) / 50) * 50;
}

/** Format score from White's perspective, e.g. '+1.4', '-0.3', 'M4', '-M2'. */
export function formatScore(score: Score, forSide: Side = 'w'): string {
  if (score.mate !== undefined) {
    const mateVal = forSide === 'w' ? score.mate : -score.mate;
    if (mateVal === 0) return '0.0';
    return mateVal > 0 ? `M${mateVal}` : `-M${Math.abs(mateVal)}`;
  }
  const cp = (forSide === 'w' ? score.cp ?? 0 : -(score.cp ?? 0)) / 100;
  if (Math.abs(cp) < 0.05) return '0.0';
  return cp > 0 ? `+${cp.toFixed(1)}` : cp.toFixed(1);
}

/** Flip a side-to-move score from Stockfish into White's absolute perspective. */
export function normalizeScoreToWhite(score: Score, sideToMove: Side): Score {
  if (sideToMove === 'w') return score;
  return {
    cp: score.cp !== undefined ? -score.cp : undefined,
    mate: score.mate !== undefined ? -score.mate : undefined,
  };
}

/** Convert Score to numeric eval-bar percentage (5..95 for crisp visuals, 0/100 for mate). */
export function scoreToBarPercent(score: Score): number {
  const win = scoreToWinPercent(score, 'w');
  if (score.mate !== undefined) {
    return score.mate > 0 ? 100 : 0;
  }
  return Math.max(3, Math.min(97, win));
}

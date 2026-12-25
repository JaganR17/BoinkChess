import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Square, RotateCcw } from 'lucide-react';
import {
  CLASSIFICATION_META,
  type AnalyzedMove,
  type GameReviewSummary,
  type MoveClassification,
  type PositionEval,
  type ReviewProgress,
  type Score,
} from '../types/chess';
import type { ReplayMove } from '../lib/gameReview';
import { formatScore } from '../lib/math';
import { EASE_OUT, SPRING_LAYOUT, TICKER_TRANSITION } from '../lib/motion';
import { ClassificationBadge } from './ClassificationBadge';
import { EvalGraph } from './EvalGraph';

interface ReviewPanelProps {
  mode: 'sandbox' | 'game';
  moves: ReplayMove[];
  review: GameReviewSummary | null;
  moveGrades: Record<number, AnalyzedMove>;
  gradingPly: number | null;
  progress: ReviewProgress;
  currentPly: number;
  activeScore: Score;
  isExploring: boolean;
  onReturnToGame: () => void;
  onSelectPly: (ply: number) => void;
  onStartReview: () => void;
  onCancelReview: () => void;
  onOpenImport: () => void;
  liveEval: PositionEval | null;
  liveEnabled: boolean;
  onToggleLive: () => void;
}

const SUMMARY_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export function ReviewPanel({
  mode,
  moves,
  review,
  moveGrades,
  gradingPly,
  progress,
  currentPly,
  activeScore,
  isExploring,
  onReturnToGame,
  onSelectPly,
  onStartReview,
  onCancelReview,
  onOpenImport,
  liveEval,
  liveEnabled,
  onToggleLive,
}: ReviewPanelProps) {
  const movesListRef = useRef<HTMLDivElement | null>(null);
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = movesListRef.current;
    const el = activeMoveRef.current;
    if (!container || !el) return;
    // Scroll only inside the Moves box — never hijack page scroll on mobile
    const elTop = el.offsetTop;
    const elBottom = elTop + el.offsetHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;
    if (elTop < viewTop) {
      container.scrollTo({ top: elTop, behavior: 'smooth' });
    } else if (elBottom > viewBottom) {
      container.scrollTo({ top: elBottom - container.clientHeight, behavior: 'smooth' });
    }
  }, [currentPly]);

  const currentAnalyzed: AnalyzedMove | undefined =
    currentPly > 0
      ? moveGrades[currentPly] ?? (review ? review.moves[currentPly - 1] : undefined)
      : undefined;

  const pairs: Array<{ num: number; white?: ReplayMove; black?: ReplayMove }> = [];
  for (let i = 0; i < moves.length; i += 2) {
    pairs.push({
      num: moves[i].moveNumber,
      white: moves[i],
      black: moves[i + 1],
    });
  }

  const pct =
    progress.totalPlies > 0
      ? Math.min(100, Math.round((progress.currentPly / progress.totalPlies) * 100))
      : 0;

  const scoreDisplay = formatScore(activeScore, 'w');
  const whiteLeading =
    activeScore.mate !== undefined ? activeScore.mate > 0 : (activeScore.cp ?? 0) > 5;
  const blackLeading =
    activeScore.mate !== undefined ? activeScore.mate < 0 : (activeScore.cp ?? 0) < -5;

  const nonZeroClasses = review
    ? SUMMARY_ORDER.filter((cls) => review.white.counts[cls] + review.black.counts[cls] > 0)
    : [];

  return (
    <aside className="pane-halftone-dots flex h-full min-h-0 flex-col border-t-[1.5px] border-[var(--rule-strong)] lg:border-t-0 lg:border-l-[1.5px]">
      {/* 1. Halftone Instrument Readout Header */}
      <div className="pane-halftone-header flex items-end justify-between gap-4 border-b-[1.5px] border-[var(--rule-strong)] px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                liveEnabled || progress.running ? 'bg-[var(--accent)]' : 'bg-[var(--ink-muted)]'
              }`}
              aria-hidden="true"
            />
            <span className="font-mono">{mode === 'sandbox' ? 'Sandbox' : 'Game Review'}</span>
            {liveEnabled && liveEval && (
              <>
                <span>·</span>
                <span className="font-mono-tabular">d{liveEval.depth}</span>
                {liveEval.lines[0]?.nps && (
                  <>
                    <span>·</span>
                    <span className="font-mono-tabular">
                      {Math.round(liveEval.lines[0].nps / 1000)} kN/s
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="mt-1 flex h-[40px] items-baseline overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={scoreDisplay}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={TICKER_TRANSITION}
                className={`font-display text-[36px] font-bold leading-none tracking-[-0.04em] tabular-nums [text-shadow:2px_2px_0_#050506] ${
                  whiteLeading
                    ? 'text-[var(--ink-primary)]'
                    : blackLeading
                    ? 'text-[var(--ink-secondary)]'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                {scoreDisplay}
              </motion.span>
            </AnimatePresence>
            <span className="ml-2.5 text-[11px] text-[var(--ink-muted)]">
              {activeScore.mate !== undefined
                ? whiteLeading
                  ? 'White mates'
                  : 'Black mates'
                : whiteLeading
                ? 'White edge'
                : blackLeading
                ? 'Black edge'
                : 'Equal'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleLive}
          aria-pressed={liveEnabled}
          className={`cut-stamp-btn shrink-0 font-mono text-[10.5px] font-semibold px-2.5 py-1.5 border-[1.5px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
            liveEnabled
              ? 'border-[#0b0c0d] bg-[#3fb984] text-[#0b0c0d]'
              : 'border-[var(--rule-strong)] bg-[#1c1e21] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {liveEnabled ? 'ENGINE ON' : 'ENGINE OFF'}
        </button>
      </div>

      {/* Unified Scrollable Body (Engine Lines + Verdict + Moves + Review Summary) */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
        {/* Variation Banner */}
        <AnimatePresence>
          {isExploring && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="overflow-hidden"
            >
              <div className="cut-sheet flex items-center justify-between px-3 py-2 text-[12px] border-[rgba(96,165,250,0.45)]">
                <span className="text-[#93c5fd]">Exploring variation</span>
                <button
                  type="button"
                  onClick={onReturnToGame}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[#bfdbfe] underline-offset-4 hover:underline focus-visible:outline-none"
                >
                  <RotateCcw size={11} aria-hidden="true" />
                  <span>Return</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Auto-Review Progress Strip */}
        {progress.running && (
          <div aria-live="polite" className="cut-sheet px-3.5 py-3 space-y-2">
            <div className="flex items-center justify-between text-[12px]">
              <span className="truncate text-[var(--ink-primary)]">{progress.statusText}</span>
              <span className="font-mono-tabular font-semibold text-[var(--accent)]">{pct}%</span>
            </div>
            <div className="h-[3px] w-full overflow-hidden bg-[var(--bg-deep)]">
              <motion.div
                className="h-full bg-[var(--accent)]"
                initial={false}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onCancelReview}
                className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] focus-visible:outline-none"
              >
                <Square size={10} fill="currentColor" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Active Move Verdict Card */}
        <AnimatePresence mode="wait">
          {currentAnalyzed && !isExploring ? (
            <motion.div
              key={`verdict-${currentAnalyzed.ply}-${currentAnalyzed.classification}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
            >
              <div className="cut-sheet-strong relative px-3.5 py-2.5">
                <motion.span
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={SPRING_LAYOUT}
                  className="absolute inset-y-0 left-0 w-[4px] origin-top"
                  style={{ backgroundColor: CLASSIFICATION_META[currentAnalyzed.classification].color }}
                  aria-hidden="true"
                />
                <div className="flex items-center justify-between gap-2 pl-1">
                  <div className="flex items-center gap-2">
                    <ClassificationBadge type={currentAnalyzed.classification} size="sm" />
                    <span className="font-mono-tabular text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      {currentAnalyzed.moveNumber}
                      {currentAnalyzed.color === 'w' ? '.' : '…'} {currentAnalyzed.san}
                    </span>
                    <span
                      className="font-display text-[13.5px] font-bold tracking-[-0.01em]"
                      style={{ color: CLASSIFICATION_META[currentAnalyzed.classification].color }}
                    >
                      {CLASSIFICATION_META[currentAnalyzed.classification].label}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-[12px] font-medium text-[var(--ink-secondary)]">
                    {gradingPly === currentAnalyzed.ply
                      ? 'Grading…'
                      : formatScore(currentAnalyzed.scoreAfter, 'w')}
                  </span>
                </div>
                <p className="mt-1 pl-1 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
                  {currentAnalyzed.explanation}
                </p>

                {(currentAnalyzed.classification === 'inaccuracy' ||
                  currentAnalyzed.classification === 'mistake' ||
                  currentAnalyzed.classification === 'miss' ||
                  currentAnalyzed.classification === 'blunder') &&
                  (currentAnalyzed.afterPvSan?.length || currentAnalyzed.bestPvSan?.length) && (
                    <div className="mt-2 ml-1 space-y-1 border-t border-[var(--rule)] pt-2 font-mono text-[11px]">
                      {currentAnalyzed.afterPvSan && currentAnalyzed.afterPvSan.length > 0 && (
                        <div className="flex items-baseline gap-2">
                          <span className="w-11 shrink-0 text-[var(--ink-muted)]">After</span>
                          <span className="min-w-0 flex-1 truncate text-[var(--ink-secondary)]">
                            {currentAnalyzed.afterPvSan.slice(0, 4).join(' ')}
                          </span>
                          <span className="shrink-0 font-mono-tabular text-[var(--ink-muted)]">
                            {formatScore(currentAnalyzed.scoreAfter, 'w')}
                          </span>
                        </div>
                      )}
                      {currentAnalyzed.bestPvSan && currentAnalyzed.bestPvSan.length > 0 && (
                        <div className="flex items-baseline gap-2">
                          <span className="w-11 shrink-0 font-semibold text-[var(--accent)]">Better</span>
                          <span className="min-w-0 flex-1 truncate text-[var(--ink-primary)]">
                            {currentAnalyzed.bestPvSan.slice(0, 4).join(' ')}
                          </span>
                          <span className="shrink-0 font-mono-tabular font-semibold text-[var(--accent)]">
                            {formatScore(currentAnalyzed.scoreBefore, 'w')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
              </div>
            </motion.div>
          ) : gradingPly !== null && currentPly === gradingPly ? (
            <motion.div
              key="verdict-grading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              aria-live="polite"
              className="cut-sheet px-3.5 py-2 text-[12px] font-mono text-[var(--ink-secondary)]"
            >
              Grading move…
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* 3. Compact Top Engine Lines */}
        {(liveEnabled || (liveEval && liveEval.lines.length > 0)) && !progress.running && (
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
              <span className="font-display text-[12.5px] font-semibold text-[var(--ink-secondary)]">
                Engine lines
              </span>
              <span className="font-mono text-[10.5px]">MultiPV 3</span>
            </div>

            {liveEval && liveEval.lines.length > 0 ? (
              <div className="cut-sheet divide-y divide-[var(--rule)]">
                {liveEval.lines.map((line) => (
                  <div
                    key={line.multipv}
                    className="flex items-baseline gap-2.5 px-3 py-1.5"
                  >
                    <span className="w-10 shrink-0 font-mono-tabular text-[11.5px] font-semibold text-[var(--ink-primary)]">
                      {formatScore(line.score, 'w')}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      {(line.sanPv ?? line.pv.slice(0, 6)).slice(0, 6).join(' ')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="cut-sheet py-3 text-center text-[11.5px] text-[var(--ink-muted)]">
                {liveEnabled ? 'Calculating lines…' : 'Engine paused'}
              </div>
            )}
          </div>
        )}

        {/* 4. Clean, Airy Move Ledger (capped scrollable height so it never crowds) */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
            <span className="font-display text-[12.5px] font-semibold text-[var(--ink-secondary)]">
              Moves
            </span>
            {moves.length > 0 && (
              <span className="font-mono-tabular text-[10.5px]">
                {Math.ceil(moves.length / 2)} {Math.ceil(moves.length / 2) === 1 ? 'move' : 'moves'}
              </span>
            )}
          </div>

          {pairs.length === 0 ? (
            <div className="cut-sheet px-3.5 py-4 text-[12px] leading-relaxed text-[var(--ink-muted)]">
              Play a move on the board to begin live grading, or{' '}
              <span className="whitespace-nowrap">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="font-medium text-[var(--ink-primary)] underline underline-offset-4 hover:text-[var(--accent)] focus-visible:outline-none"
                >
                  import a game
                </button>
                .
              </span>
            </div>
          ) : (
            <div
              ref={movesListRef}
              className="cut-sheet relative max-h-[250px] overflow-y-auto divide-y divide-[var(--rule)]"
            >
              {pairs.map((pair) => (
                <div
                  key={pair.num}
                  className="grid grid-cols-[36px_1fr_1fr] items-stretch"
                >
                  <span className="flex items-center justify-center border-r border-[var(--rule)] font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                    {pair.num}
                  </span>
                  {[pair.white, pair.black].map((m, sideIdx) => {
                    if (!m) return <span key={`empty-${pair.num}-${sideIdx}`} />;
                    const analyzed = moveGrades[m.ply] ?? review?.moves[m.ply - 1];
                    const active = !isExploring && currentPly === m.ply;
                    return (
                      <button
                        key={m.ply}
                        ref={active ? activeMoveRef : null}
                        type="button"
                        onClick={() => onSelectPly(m.ply)}
                        style={active ? { backgroundColor: '#edeae2', color: '#0c0d0e' } : undefined}
                        className={`flex h-9 items-center justify-between gap-2 px-3 text-[12.5px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)] ${
                          active
                            ? 'bg-[#edeae2] text-[#0c0d0e] font-semibold'
                            : 'text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <span className="font-mono-tabular truncate">{m.san}</span>
                        {analyzed && (
                          <ClassificationBadge type={analyzed.classification} size="xs" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 5. Compact Review Summary (Accuracy, Estimated Elo, Win% Graph, Counts) */}
        {review ? (
          <div className="space-y-3 pt-0.5">
            <div className="flex items-center justify-between">
              <span className="font-display text-[12.5px] font-semibold text-[var(--ink-secondary)]">
                Summary
              </span>
              {!progress.running && (
                <button
                  type="button"
                  onClick={onStartReview}
                  className="font-mono text-[10.5px] text-[var(--ink-muted)] underline-offset-4 hover:text-[var(--ink-primary)] hover:underline focus-visible:outline-none"
                >
                  Re-run
                </button>
              )}
            </div>

            <div className="cut-sheet grid grid-cols-2 divide-x divide-[var(--rule)]">
              <div className="p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                  <span className="inline-block h-2 w-2 bg-[#edeae2]" aria-hidden="true" />
                  <span className="truncate">{review.white.name}</span>
                </div>
                <div className="mt-1 font-display text-[28px] font-bold leading-none tracking-[-0.04em] tabular-nums text-[var(--ink-primary)]">
                  {review.white.accuracy.toFixed(1)}
                  <span className="ml-0.5 text-[12px] font-mono text-[var(--ink-muted)]">%</span>
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 text-[11px]">
                  <span className="text-[var(--ink-muted)]">Est.</span>
                  <span className="font-mono-tabular text-[12.5px] font-semibold text-[var(--accent)]">
                    {review.white.estimatedElo}
                  </span>
                </div>
              </div>
              <div className="p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                  <span className="inline-block h-2 w-2 border border-[var(--ink-muted)] bg-[#191b1e]" aria-hidden="true" />
                  <span className="truncate">{review.black.name}</span>
                </div>
                <div className="mt-1 font-display text-[28px] font-bold leading-none tracking-[-0.04em] tabular-nums text-[var(--ink-primary)]">
                  {review.black.accuracy.toFixed(1)}
                  <span className="ml-0.5 text-[12px] font-mono text-[var(--ink-muted)]">%</span>
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 text-[11px]">
                  <span className="text-[var(--ink-muted)]">Est.</span>
                  <span className="font-mono-tabular text-[12.5px] font-semibold text-[var(--accent)]">
                    {review.black.estimatedElo}
                  </span>
                </div>
              </div>
            </div>

            <EvalGraph
              startScore={review.startScore}
              moves={review.moves}
              currentPly={currentPly}
              onSelectPly={onSelectPly}
            />

            {nonZeroClasses.length > 0 && (
              <div className="cut-sheet px-3 py-2">
                <div className="mb-1 flex items-center justify-between text-[10.5px] font-mono text-[var(--ink-muted)]">
                  <span>Breakdown</span>
                  <span className="flex items-center gap-5">
                    <span>W</span>
                    <span>B</span>
                  </span>
                </div>
                <div className="divide-y divide-[var(--rule)]">
                  {nonZeroClasses.map((cls) => {
                    const wc = review.white.counts[cls];
                    const bc = review.black.counts[cls];
                    const meta = CLASSIFICATION_META[cls];
                    const jumpNext = () => {
                      const match =
                        review.moves.find((m) => m.classification === cls && m.ply > currentPly) ??
                        review.moves.find((m) => m.classification === cls);
                      if (match) onSelectPly(match.ply);
                    };
                    return (
                      <button
                        key={cls}
                        type="button"
                        onClick={jumpNext}
                        className="flex w-full items-center justify-between py-1 text-[11.5px] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                      >
                        <span className="flex items-center gap-2 text-[var(--ink-secondary)]">
                          <ClassificationBadge type={cls} size="xs" />
                          <span>{meta.label}</span>
                        </span>
                        <span className="flex items-center gap-5 font-mono-tabular">
                          <span className="w-4 text-right text-[var(--ink-primary)]">{wc}</span>
                          <span className="w-4 text-right text-[var(--ink-primary)]">{bc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          !progress.running && moves.length > 0 && (
            <button
              type="button"
              onClick={onStartReview}
              className="cut-btn-primary inline-flex h-9 w-full items-center justify-center gap-2 px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
            >
              <Play size={13} fill="currentColor" aria-hidden="true" />
              <span>Review full game</span>
            </button>
          )
        )}
      </div>
    </aside>
  );
}

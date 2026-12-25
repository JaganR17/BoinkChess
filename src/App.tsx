import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { MotionConfig, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FlipVertical2,
  Import,
  Volume2,
  VolumeX,
  ArrowUpRight,
  BookOpen,
  RotateCcw,
} from 'lucide-react';
import {
  REVIEW_DEPTH,
  type AnalyzedMove,
  type GameRecord,
  type GameReviewSummary,
  type PositionEval,
  type ReviewProgress,
  type Score,
} from './types/chess';
import { extractGameMoves, runGameReview, type ReplayMove } from './lib/gameReview';
import { classifyMove } from './lib/classifier';
import { ensureOpeningsLoaded, lookupOpening, onOpeningsLoaded } from './lib/openings';
import { sharedEngine, uciPvToSan } from './lib/stockfish';
import { getReview, loadPrefs, saveGameRecord, savePrefs, saveReview } from './lib/storage';
import { playMoveSound, playReviewCompleteSound, playUiTick, setSoundMuted } from './lib/sound';
import { SPRING_PRESS, TACTILE_TAP } from './lib/motion';
import { ChessBoardStage } from './components/ChessBoardStage';
import { EvalBar } from './components/EvalBar';
import { ReviewPanel } from './components/ReviewPanel';
import { ImportModal } from './components/ImportModal';
import { BrandMark, BoinkWordmark } from './components/BrandMark';

const STARTING_FEN = new Chess().fen();
const SANDBOX_GRADE_DEPTH = 10;

function createSandboxRecord(): GameRecord {
  return {
    id: `sandbox-${Date.now()}`,
    source: 'pgn',
    white: 'White',
    black: 'Black',
    result: '*',
    date: new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date()),
    timestamp: Date.now(),
    pgn: '',
    event: 'Sandbox',
  };
}

function buildSandboxPgn(moves: ReplayMove[]): string {
  const chess = new Chess();
  for (const m of moves) {
    try {
      chess.move({ from: m.from, to: m.to, promotion: m.promotion });
    } catch {
      break;
    }
  }
  return chess.pgn();
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);

  // Starts in live Sandbox mode with a fresh starting board & Stockfish ON
  const [mode, setMode] = useState<'sandbox' | 'game'>('sandbox');
  const [game, setGame] = useState<GameRecord>(() => createSandboxRecord());
  const [sandboxMoves, setSandboxMoves] = useState<ReplayMove[]>([]);
  const [sandboxGrades, setSandboxGrades] = useState<Record<number, AnalyzedMove>>({});
  const [gradingPly, setGradingPly] = useState<number | null>(null);

  const [currentPly, setCurrentPly] = useState(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [importOpen, setImportOpen] = useState(false);

  const [muted, setMuted] = useState<boolean>(initialPrefs.muted);
  const [showArrows, setShowArrows] = useState<boolean>(initialPrefs.showArrows);
  const [chessComUser, setChessComUser] = useState(initialPrefs.lastChessComUser);
  const [lichessUser, setLichessUser] = useState(initialPrefs.lastLichessUser);

  const [review, setReview] = useState<GameReviewSummary | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ReviewProgress>({
    running: false,
    currentPly: 0,
    totalPlies: 0,
    statusText: '',
  });

  // Variation exploration state (when browsing an imported game and dragging off-line)
  const [exploreFen, setExploreFen] = useState<string | null>(null);
  const [exploreLastMove, setExploreLastMove] = useState<[string, string] | undefined>(undefined);

  // Live continuous Stockfish exploration — ON by default in Sandbox!
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [liveEval, setLiveEval] = useState<PositionEval | null>(null);

  const reviewAbortRef = useRef<AbortController | null>(null);
  const autoReviewDismissedKeyRef = useRef<string | null>(null);
  const pendingSelectReviewRef = useRef<string | null>(null);
  const evalCacheRef = useRef<Map<string, PositionEval>>(new Map());
  const gradingTokenRef = useRef(0);
  const isGradingRef = useRef(false);
  const [openingsReadyTick, setOpeningsReadyTick] = useState(0);

  // Load the full 3,865-opening ECO database in the background
  useEffect(() => {
    const unsub = onOpeningsLoaded(() => setOpeningsReadyTick((n) => n + 1));
    void ensureOpeningsLoaded();
    return unsub;
  }, []);

  // Keep sound engine in sync with preference
  useEffect(() => {
    setSoundMuted(muted);
  }, [muted]);

  // Cache live evaluations once they reach decent depth so sandbox grading is near-instant
  useEffect(() => {
    if (liveEval && liveEval.depth >= 8 && liveEval.lines.length > 0) {
      const existing = evalCacheRef.current.get(liveEval.fen);
      if (!existing || liveEval.depth >= existing.depth) {
        evalCacheRef.current.set(liveEval.fen, liveEval);
      }
    }
  }, [liveEval]);

  const gameExtracted = useMemo(() => {
    if (mode === 'sandbox') {
      return { startFen: STARTING_FEN, moves: sandboxMoves };
    }
    return extractGameMoves(game);
  }, [mode, game, sandboxMoves]);

  const { startFen, moves } = gameExtracted;

  // Compute active position FEN & last move
  const isExploring = mode === 'game' && exploreFen !== null;
  const activeFen = useMemo(() => {
    if (isExploring && exploreFen) return exploreFen;
    if (currentPly === 0) return startFen;
    return moves[Math.min(currentPly, moves.length) - 1]?.fenAfter ?? startFen;
  }, [isExploring, exploreFen, currentPly, startFen, moves]);

  const activeLastMove = useMemo<[string, string] | undefined>(() => {
    if (isExploring) return exploreLastMove;
    if (currentPly === 0) return undefined;
    const m = moves[currentPly - 1];
    return m ? [m.from, m.to] : undefined;
  }, [isExploring, exploreLastMove, currentPly, moves]);

  const currentOpening = useMemo(() => {
    if (mode === 'game' && review?.openingName && currentPly === 0) {
      return { eco: review.openingEco, name: review.openingName };
    }
    const sanSlice = moves.slice(0, currentPly).map((m) => m.san);
    const { opening } = lookupOpening(sanSlice, isExploring ? undefined : activeFen);
    if (opening) return { eco: opening.eco, name: opening.name };
    if (mode === 'game' && game.openingName) return { eco: game.openingEco, name: game.openingName };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, moves, currentPly, activeFen, isExploring, review, game.openingName, game.openingEco, openingsReadyTick]);

  // Active evaluation score
  const activeScore: Score = useMemo(() => {
    if (liveEnabled && liveEval && liveEval.fen === activeFen && liveEval.lines[0]) {
      return liveEval.lines[0].score;
    }
    if (mode === 'sandbox' && currentPly > 0 && sandboxGrades[currentPly]) {
      return sandboxGrades[currentPly].scoreAfter;
    }
    if (review && !isExploring) {
      if (currentPly === 0) return review.startScore;
      return review.moves[currentPly - 1]?.scoreAfter ?? review.startScore;
    }
    return { cp: 0 };
  }, [liveEnabled, liveEval, activeFen, mode, currentPly, sandboxGrades, review, isExploring]);

  const activeClassification = useMemo(() => {
    if (isExploring || currentPly === 0) return undefined;
    if (mode === 'sandbox') return sandboxGrades[currentPly]?.classification;
    return review?.moves[currentPly - 1]?.classification;
  }, [isExploring, currentPly, mode, sandboxGrades, review]);

  // Automatic best-move recommendation arrows are disabled in Sandbox mode!
  const effectiveShowArrows = mode === 'game' && showArrows;

  const activeBestMoveUci = useMemo(() => {
    if (mode === 'sandbox') return undefined;
    if (liveEnabled && liveEval && liveEval.fen === activeFen && liveEval.lines[0]?.pv[0]) {
      return liveEval.lines[0].pv[0];
    }
    const graded = review?.moves[currentPly - 1];
    if (!isExploring && currentPly > 0 && graded) {
      if (
        graded.classification === 'inaccuracy' ||
        graded.classification === 'mistake' ||
        graded.classification === 'miss' ||
        graded.classification === 'blunder'
      ) {
        return graded.bestMoveUci;
      }
    }
    return undefined;
  }, [mode, liveEnabled, liveEval, activeFen, review, isExploring, currentPly]);

  // Load cached review when switching to an imported game
  useEffect(() => {
    if (mode === 'sandbox') return;
    let cancelled = false;
    setReviewError(null);
    setExploreFen(null);
    setExploreLastMove(undefined);

    void getReview(game.id).then((cached) => {
      if (cancelled) return;
      setReview(cached);
    });

    if (game.focusedUser) {
      const isBlack = game.black.toLowerCase() === game.focusedUser;
      setOrientation(isBlack ? 'black' : 'white');
    }

    return () => {
      cancelled = true;
    };
  }, [mode, game]);

  const startLiveStream = useCallback(
    (fen: string) => {
      if (!liveEnabled || progress.running || isGradingRef.current) return;
      void sharedEngine
        .startLive(
          fen,
          (ev) => {
            if (!isGradingRef.current) {
              setLiveEval(ev);
            }
          },
          15,
          3
        )
        .catch(() => {
          // Non-fatal: engine may be busy or aborted
        });
    },
    [liveEnabled, progress.running]
  );

  // Continuous live Stockfish analysis when enabled
  useEffect(() => {
    if (!liveEnabled || progress.running || isGradingRef.current) return;
    let cancelled = false;
    void sharedEngine
      .startLive(
        activeFen,
        (ev) => {
          if (!cancelled && !isGradingRef.current) setLiveEval(ev);
        },
        15,
        3
      )
      .catch(() => {
        if (!cancelled) setLiveEnabled(false);
      });
    return () => {
      cancelled = true;
      if (!isGradingRef.current) {
        sharedEngine.stop();
      }
    };
  }, [liveEnabled, activeFen, progress.running]);

  /**
   * Grade a single sandbox move in real-time using Stockfish WASM + ECO book +
   * honest Brilliant/Great/Miss heuristics, then resume live MultiPV=3 analysis.
   */
  const gradeSandboxMove = useCallback(
    async (
      move: ReplayMove,
      historyBeforeMove: ReplayMove[],
      prevGrades: Record<number, AnalyzedMove>
    ) => {
      const token = ++gradingTokenRef.current;
      isGradingRef.current = true;
      setGradingPly(move.ply);

      const sanHistory = [...historyBeforeMove.map((m) => m.san), move.san];

      // Check ECO book immediately (zero latency!)
      await ensureOpeningsLoaded();
      const { isBookMove, opening } = lookupOpening(sanHistory, move.fenAfter);

      try {
        // Reuse cached eval if Stockfish already thought about the position!
        let beforeEval = evalCacheRef.current.get(move.fenBefore);
        if (!beforeEval || beforeEval.depth < SANDBOX_GRADE_DEPTH) {
          beforeEval = await sharedEngine.analyzePosition(move.fenBefore, SANDBOX_GRADE_DEPTH, 2);
          if (token !== gradingTokenRef.current) return;
          evalCacheRef.current.set(move.fenBefore, beforeEval);
        }

        let afterEval = evalCacheRef.current.get(move.fenAfter);
        if (!afterEval || afterEval.depth < SANDBOX_GRADE_DEPTH) {
          afterEval = await sharedEngine.analyzePosition(move.fenAfter, SANDBOX_GRADE_DEPTH, 2);
          if (token !== gradingTokenRef.current) return;
          evalCacheRef.current.set(move.fenAfter, afterEval);
        }

        const bestLine = beforeEval.lines[0];
        const secondLine = beforeEval.lines[1];
        const afterLine = afterEval.lines[0];
        const bestMoveUci = bestLine?.pv[0];
        const bestPvSan = bestLine?.pv?.length ? uciPvToSan(move.fenBefore, bestLine.pv, 5) : undefined;
        const afterPvSan = afterLine?.pv?.length ? uciPvToSan(move.fenAfter, afterLine.pv, 4) : undefined;
        const bestMoveSan = bestPvSan?.[0];
        const prevGraded = prevGrades[move.ply - 1];

        const result = classifyMove({
          fenBefore: move.fenBefore,
          fenAfter: move.fenAfter,
          uci: move.uci,
          san: move.san,
          from: move.from,
          to: move.to,
          piece: move.piece,
          captured: move.captured,
          isCapture: move.isCapture,
          isCheck: move.isCheck,
          color: move.color,
          legalMoveCount: move.legalMoveCount,
          isBookMove,
          openingName: opening?.name,
          scoreBefore: bestLine?.score ?? { cp: 0 },
          scoreAfter: afterLine?.score ?? { cp: 0 },
          bestMoveUci,
          bestMoveSan,
          secondBestScore: secondLine?.score,
          bestPvSan,
          afterPvSan,
          prevOpponentEpLoss: prevGraded?.epLoss,
          prevOpponentScoreBefore: prevGraded?.scoreBefore,
          prevMoveWasCapture: historyBeforeMove[historyBeforeMove.length - 1]?.isCapture,
          prevMoveTo: historyBeforeMove[historyBeforeMove.length - 1]?.to,
        });

        if (token !== gradingTokenRef.current) return;

        const analyzed: AnalyzedMove = {
          ...move,
          scoreBefore: bestLine?.score ?? { cp: 0 },
          scoreAfter: afterLine?.score ?? { cp: 0 },
          winBefore: result.winBefore,
          winAfter: result.winAfter,
          whiteWinAfter: result.whiteWinAfter,
          epLoss: result.epLoss,
          accuracy: result.accuracy,
          bestMoveUci,
          bestMoveSan,
          secondBestScore: secondLine?.score,
          classification: result.classification,
          openingName: opening?.name,
          openingEco: opening?.eco,
          explanation: result.explanation,
          pv: bestLine?.pv ?? [],
          bestPvSan,
          afterPvSan,
        };

        setSandboxGrades((prev) => ({ ...prev, [move.ply]: analyzed }));
        setLiveEval(afterEval);
      } catch (err) {
        if ((err as Error).message !== 'ABORTED') {
          // Still show book classification if Stockfish stumbled
          if (isBookMove) {
            const bookEntry: AnalyzedMove = {
              ...move,
              scoreBefore: { cp: 0 },
              scoreAfter: { cp: 0 },
              winBefore: 50,
              winAfter: 50,
              whiteWinAfter: 50,
              epLoss: 0,
              accuracy: 100,
              classification: 'book',
              openingName: opening?.name,
              openingEco: opening?.eco,
              explanation: opening?.name
                ? `Follows established theory in the ${opening.name}.`
                : 'Follows standard opening theory.',
            };
            setSandboxGrades((prev) => ({ ...prev, [move.ply]: bookEntry }));
          }
        }
      } finally {
        if (token === gradingTokenRef.current) {
          isGradingRef.current = false;
          setGradingPly(null);
          startLiveStream(move.fenAfter);
        }
      }
    },
    [startLiveStream]
  );

  const goToPly = useCallback(
    (ply: number) => {
      const clamped = Math.max(0, Math.min(moves.length, ply));
      setExploreFen(null);
      setExploreLastMove(undefined);
      setCurrentPly((prev) => {
        if (prev !== clamped && clamped > 0) {
          const m = moves[clamped - 1];
          if (m) {
            playMoveSound({ isCapture: m.isCapture, isCheck: m.isCheck, isCastle: m.isCastle });
          }
        } else if (prev !== clamped) {
          playUiTick();
        }
        return clamped;
      });
    },
    [moves]
  );

  const handleResetSandbox = useCallback(() => {
    gradingTokenRef.current++;
    isGradingRef.current = false;
    reviewAbortRef.current?.abort();
    sharedEngine.stop();
    setGradingPly(null);
    setProgress({ running: false, currentPly: 0, totalPlies: 0, statusText: '' });
    setReview(null);
    setReviewError(null);
    setMode('sandbox');
    setGame(createSandboxRecord());
    setSandboxMoves([]);
    setSandboxGrades({});
    setCurrentPly(0);
    setExploreFen(null);
    setExploreLastMove(undefined);
    setLiveEval(null);
    setLiveEnabled(true);
    playUiTick();
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (importOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPly(currentPly - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPly(currentPly + 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToPly(moves.length);
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
        playUiTick();
      } else if (e.key.toLowerCase() === 'i') {
        setImportOpen(true);
        playUiTick();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [importOpen, goToPly, currentPly, moves.length]);

  const handleStartReview = useCallback(
    async (targetGame?: GameRecord) => {
      let toReview = targetGame ?? game;
      if (!targetGame && mode === 'sandbox') {
        if (sandboxMoves.length === 0) return;
        toReview = {
          ...game,
          pgn: buildSandboxPgn(sandboxMoves),
        };
      }

      gradingTokenRef.current++;
      isGradingRef.current = false;
      setGradingPly(null);
      reviewAbortRef.current?.abort();
      const ctrl = new AbortController();
      reviewAbortRef.current = ctrl;

      setReviewError(null);
      autoReviewDismissedKeyRef.current = null;
      setLiveEnabled(false);
      setProgress({
        running: true,
        currentPly: 0,
        totalPlies: 1,
        statusText: 'Starting Stockfish engine…',
      });

      try {
        const summary = await runGameReview({
          game: toReview,
          engine: sharedEngine,
          depth: REVIEW_DEPTH,
          onProgress: (p) => setProgress(p),
          signal: ctrl.signal,
        });

        setReview(summary);
        void saveReview(summary);
        if (mode === 'game' || targetGame) {
          void saveGameRecord(toReview);
        }
        playReviewCompleteSound();
      } catch (err) {
        if ((err as Error).message !== 'ABORTED') {
          setReviewError(err instanceof Error ? err.message : 'Game review failed.');
        }
      } finally {
        setProgress({ running: false, currentPly: 0, totalPlies: 0, statusText: '' });
      }
    },
    [game, mode, sandboxMoves]
  );

  const handleCancelReview = useCallback(() => {
    autoReviewDismissedKeyRef.current = `${game.id}:${moves.length}`;
    reviewAbortRef.current?.abort();
    sharedEngine.stop();
    setProgress({ running: false, currentPly: 0, totalPlies: 0, statusText: '' });
  }, [game.id, moves.length]);

  const handleSelectGame = useCallback(
    (selected: GameRecord, autoReview = false) => {
      gradingTokenRef.current++;
      isGradingRef.current = false;
      setGradingPly(null);
      autoReviewDismissedKeyRef.current = null;
      reviewAbortRef.current?.abort();
      sharedEngine.stop();
      setProgress({ running: false, currentPly: 0, totalPlies: 0, statusText: '' });
      setReview(null);
      setReviewError(null);
      setMode('game');
      setGame(selected);
      setSandboxMoves([]);
      setSandboxGrades({});
      setCurrentPly(0);
      setExploreFen(null);
      setExploreLastMove(undefined);
      setLiveEval(null);
      void saveGameRecord(selected);

      if (autoReview) {
        pendingSelectReviewRef.current = selected.id;
        void getReview(selected.id).then((cached) => {
          if (pendingSelectReviewRef.current === selected.id) {
            pendingSelectReviewRef.current = null;
          }
          if (cached) {
            setReview(cached);
          } else {
            void handleStartReview(selected);
          }
        });
      }
    },
    [handleStartReview]
  );

  const handleUserMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      const chess = new Chess(activeFen);
      const legalMoveCount = chess.moves().length;
      const fenBefore = chess.fen();

      let made;
      try {
        made = chess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return;
      }
      if (!made) return;

      const fenAfter = chess.fen();

      if (mode === 'sandbox') {
        // Branch from currentPly if the user stepped back before playing
        const historyBefore = sandboxMoves.slice(0, currentPly);
        const ply = historyBefore.length + 1;
        const moveObj: ReplayMove = {
          ply,
          moveNumber: Math.floor((ply - 1) / 2) + 1,
          color: made.color,
          san: made.san,
          uci: `${from}${to}${made.promotion ?? ''}`,
          from,
          to,
          piece: made.piece,
          captured: made.captured,
          promotion: made.promotion,
          isCapture: Boolean(made.captured),
          isCheck: chess.isCheck(),
          isCastle: made.isKingsideCastle() || made.isQueensideCastle(),
          isEnPassant: made.isEnPassant(),
          fenBefore,
          fenAfter,
          legalMoveCount,
        };

        const prunedGrades: Record<number, AnalyzedMove> = {};
        for (const [k, v] of Object.entries(sandboxGrades)) {
          const num = Number(k);
          if (num <= currentPly) prunedGrades[num] = v;
        }

        // Instant book check so theory moves show immediately while Stockfish checks eval
        const sanHist = [...historyBefore.map((m) => m.san), moveObj.san];
        const { isBookMove, opening } = lookupOpening(sanHist, fenAfter);
        if (isBookMove) {
          prunedGrades[ply] = {
            ...moveObj,
            scoreBefore: { cp: 0 },
            scoreAfter: { cp: 0 },
            winBefore: 50,
            winAfter: 50,
            whiteWinAfter: 50,
            epLoss: 0,
            accuracy: 100,
            classification: 'book',
            openingName: opening?.name,
            openingEco: opening?.eco,
            explanation: opening?.name
              ? `Follows established theory in the ${opening.name}.`
              : 'Follows standard opening theory.',
          };
        }

        const nextMoves = [...historyBefore, moveObj];
        setSandboxMoves(nextMoves);
        setSandboxGrades(prunedGrades);
        setReview(null); // Clear any outdated full review once user edits the line
        setCurrentPly(ply);
        playMoveSound({
          isCapture: moveObj.isCapture,
          isCheck: moveObj.isCheck,
          isCastle: moveObj.isCastle,
        });

        // Trigger real-time Stockfish grading on this move
        void gradeSandboxMove(moveObj, historyBefore, prunedGrades);
        return;
      }

      // Game mode: advancing along main line vs exploring a variation
      const nextMain = !isExploring ? moves[currentPly] : undefined;
      if (
        nextMain &&
        nextMain.from === from &&
        nextMain.to === to &&
        (nextMain.promotion ?? '') === (made.promotion ?? '')
      ) {
        goToPly(currentPly + 1);
        return;
      }

      setExploreFen(fenAfter);
      setExploreLastMove([from, to]);
      playMoveSound({
        isCapture: Boolean(made.captured),
        isCheck: chess.isCheck(),
        isCastle: made.isKingsideCastle() || made.isQueensideCastle(),
      });
    },
    [activeFen, mode, sandboxMoves, sandboxGrades, currentPly, isExploring, moves, goToPly, gradeSandboxMove]
  );

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    savePrefs({ muted: next });
  };

  const handleToggleArrows = () => {
    const next = !showArrows;
    setShowArrows(next);
    savePrefs({ showArrows: next });
    playUiTick();
  };

  const topPlayer =
    orientation === 'white'
      ? { name: game.black, rating: game.blackRating, side: 'b' as const, accuracy: review?.black.accuracy }
      : { name: game.white, rating: game.whiteRating, side: 'w' as const, accuracy: review?.white.accuracy };

  const bottomPlayer =
    orientation === 'white'
      ? { name: game.white, rating: game.whiteRating, side: 'w' as const, accuracy: review?.white.accuracy }
      : { name: game.black, rating: game.blackRating, side: 'b' as const, accuracy: review?.black.accuracy };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col bg-[var(--bg-deep)] text-[var(--ink-primary)] lg:h-screen lg:overflow-hidden">
        {/* Skip link for keyboard users */}
        <a
          href="#main-board"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-[#ededed] focus:px-3 focus:py-2 focus:text-[13px] focus:font-medium focus:text-[#0f1011]"
        >
          Skip to chessboard
        </a>

        {/* Minimal Edge-to-Edge Paper-Cut Header (52px) */}
        <header className="pane-halftone-header sticky top-0 z-30 h-[52px] border-b-[1.5px] border-[var(--rule-strong)]">
          <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-5">
            {/* Signature Engraved Halftone King Emblem + Chunky Paper-Cut Boink Wordmark */}
            <div className="flex min-w-0 items-center gap-2.5">
              <BrandMark size={30} className="shrink-0 drop-shadow-[2px_2px_0_#050506]" />
              <BoinkWordmark />
              {currentOpening && (
                <>
                  <span className="hidden h-3.5 w-px bg-[var(--rule-strong)] md:block" aria-hidden="true" />
                  <div className="hidden items-center gap-1.5 text-[12px] text-[var(--ink-secondary)] md:flex">
                    <BookOpen size={12} className="text-[var(--ink-muted)]" aria-hidden="true" />
                    <span className="max-w-[300px] truncate font-mono text-[11.5px]">
                      {currentOpening.eco ? `${currentOpening.eco} ` : ''}
                      {currentOpening.name}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Right ghost controls — zero bordered icon squares */}
            <div className="flex items-center gap-1">
              {(mode === 'game' || sandboxMoves.length > 0) && (
                <motion.button
                  type="button"
                  whileTap={TACTILE_TAP}
                  transition={SPRING_PRESS}
                  onClick={handleResetSandbox}
                  aria-label="New blank sandbox board"
                  title="New blank sandbox board"
                  className="mr-1 inline-flex h-8 items-center gap-1.5 rounded-[2px] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
                >
                  <RotateCcw size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span className="hidden sm:inline">{mode === 'game' ? 'Sandbox' : 'Reset'}</span>
                </motion.button>
              )}

              {mode === 'game' && (
                <motion.button
                  type="button"
                  whileTap={TACTILE_TAP}
                  transition={SPRING_PRESS}
                  onClick={handleToggleArrows}
                  aria-label={showArrows ? 'Hide engine arrows' : 'Show engine arrows'}
                  aria-pressed={showArrows}
                  title="Toggle best-move arrows"
                  className={`flex h-8 w-8 items-center justify-center rounded-[2px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                    showArrows
                      ? 'text-[var(--accent)] bg-[var(--accent-dim)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />
                </motion.button>
              )}

              <motion.button
                type="button"
                whileTap={TACTILE_TAP}
                transition={SPRING_PRESS}
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
                aria-pressed={!muted}
                title={muted ? 'Sounds muted' : 'Sounds on'}
                className="flex h-8 w-8 items-center justify-center rounded-[2px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
              >
                {muted ? (
                  <VolumeX size={15} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Volume2 size={15} strokeWidth={1.75} aria-hidden="true" />
                )}
              </motion.button>

              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="cut-btn-primary ml-2 inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
              >
                <Import size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>Import</span>
              </button>
            </div>
          </div>
        </header>

        {/* Edge-to-Edge Docked Split Workspace */}
        <main
          id="main-board"
          className="flex min-h-0 flex-1 flex-col lg:grid lg:h-[calc(100vh-52px)] lg:grid-cols-[1fr_410px] lg:overflow-hidden"
        >
          {/* Left Stage: Tactile Dotted Print-Studio Canvas + Eval Bar + Halftone Board */}
          <section className="stage-canvas flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-3 sm:px-8 lg:h-full lg:overflow-hidden">
            <div className="w-full max-w-[min(580px,calc(100vh-205px))] space-y-2">
              <PlayerBar
                name={topPlayer.name}
                rating={topPlayer.rating}
                side={topPlayer.side}
                accuracy={topPlayer.accuracy}
              />

              <div className="flex w-full items-stretch gap-2.5">
                <div className="self-stretch">
                  <EvalBar score={activeScore} orientation={orientation} />
                </div>
                <div className="min-w-0 flex-1">
                  <ChessBoardStage
                    fen={activeFen}
                    orientation={orientation}
                    lastMove={activeLastMove}
                    bestMoveUci={activeBestMoveUci}
                    playedMoveClassification={activeClassification}
                    showArrows={effectiveShowArrows}
                    boardTheme="press"
                    onUserMove={handleUserMove}
                  />
                </div>
              </div>

              <PlayerBar
                name={bottomPlayer.name}
                rating={bottomPlayer.rating}
                side={bottomPlayer.side}
                accuracy={bottomPlayer.accuracy}
              />

              {/* Die-cut paper transport strip matching the EvalBar & board frame */}
              <div className="cut-sheet flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                <div className="flex items-center gap-0.5">
                  <NavButton
                    label="First move"
                    disabled={currentPly === 0 && !isExploring}
                    onClick={() => goToPly(0)}
                  >
                    <ChevronsLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                  </NavButton>
                  <NavButton
                    label="Previous move"
                    disabled={currentPly === 0 && !isExploring}
                    onClick={() => goToPly(currentPly - 1)}
                  >
                    <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                  </NavButton>
                  <span className="min-w-[62px] text-center font-mono-tabular text-[12px] text-[var(--ink-muted)]">
                    {currentPly} / {moves.length}
                  </span>
                  <NavButton
                    label="Next move"
                    disabled={currentPly >= moves.length && !isExploring}
                    onClick={() => goToPly(currentPly + 1)}
                  >
                    <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                  </NavButton>
                  <NavButton
                    label="Last move"
                    disabled={currentPly >= moves.length && !isExploring}
                    onClick={() => goToPly(moves.length)}
                  >
                    <ChevronsRight size={16} strokeWidth={1.75} aria-hidden="true" />
                  </NavButton>
                  <div className="mx-1.5 h-3.5 w-px bg-[var(--rule)]" aria-hidden="true" />
                  <NavButton
                    label="Flip board"
                    onClick={() => {
                      setOrientation((o) => (o === 'white' ? 'black' : 'white'));
                      playUiTick();
                    }}
                  >
                    <FlipVertical2 size={14} strokeWidth={1.75} aria-hidden="true" />
                  </NavButton>
                </div>

                <div className="hidden items-center gap-2.5 text-[11px] text-[var(--ink-muted)] sm:flex">
                  <span className="flex items-center gap-1">
                    <kbd className="keycap">←</kbd>
                    <kbd className="keycap">→</kbd>
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="keycap">F</kbd>
                    <span>Flip</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="keycap">I</kbd>
                    <span>Import</span>
                  </span>
                </div>
              </div>

              {reviewError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="border-l-2 border-[#e5484d] bg-[rgba(229,72,77,0.08)] px-3 py-2 text-[12px] text-[#f59c9f]"
                >
                  {reviewError}
                </div>
              )}
            </div>
          </section>

          {/* Full-Height Docked Right Inspector */}
          <div className="w-full lg:h-full lg:min-h-0 lg:overflow-hidden">
            <ReviewPanel
              mode={mode}
              moves={moves}
              review={review}
              moveGrades={mode === 'sandbox' ? sandboxGrades : {}}
              gradingPly={gradingPly}
              progress={progress}
              currentPly={currentPly}
              activeScore={activeScore}
              isExploring={isExploring}
              onReturnToGame={() => {
                setExploreFen(null);
                setExploreLastMove(undefined);
                playUiTick();
              }}
              onSelectPly={goToPly}
              onStartReview={() => void handleStartReview()}
              onCancelReview={handleCancelReview}
              onOpenImport={() => setImportOpen(true)}
              liveEval={liveEval}
              liveEnabled={liveEnabled}
              onToggleLive={() => {
                setLiveEnabled((v) => !v);
                playUiTick();
              }}
            />
          </div>
        </main>

        {/* Import Modal (Chess.com, Lichess, PGN/FEN, Classics) */}
        <ImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onSelectGame={handleSelectGame}
          defaultChessComUser={chessComUser}
          defaultLichessUser={lichessUser}
          onSaveUser={(source, username) => {
            if (source === 'chesscom') {
              setChessComUser(username);
              savePrefs({ lastChessComUser: username });
            } else {
              setLichessUser(username);
              savePrefs({ lastLichessUser: username });
            }
          }}
        />
      </div>
    </MotionConfig>
  );
}

function PlayerBar({
  name,
  rating,
  side,
  accuracy,
}: {
  name: string;
  rating?: number;
  side: 'w' | 'b';
  accuracy?: number;
}) {
  return (
    <div className="flex items-center justify-between gap-3 pl-8 sm:pl-9">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`inline-block h-2 w-2 shrink-0 ${
            side === 'w'
              ? 'bg-[#e2e4e7]'
              : 'border border-[var(--ink-muted)] bg-[#191b1e]'
          }`}
          aria-hidden="true"
        />
        <span className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
          {name}
        </span>
        {rating !== undefined && (
          <span className="font-mono-tabular text-[12px] text-[var(--ink-muted)]">
            {rating}
          </span>
        )}
      </div>
      {accuracy !== undefined && (
        <span className="shrink-0 font-mono-tabular text-[12px] text-[var(--ink-secondary)]">
          {accuracy.toFixed(1)}%
        </span>
      )}
    </div>
  );
}

function NavButton({
  children,
  label,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : TACTILE_TAP}
      transition={SPRING_PRESS}
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 items-center justify-center rounded-[2px] text-[var(--ink-secondary)] transition-colors enabled:hover:bg-[var(--bg-hover)] enabled:hover:text-[var(--ink-primary)] disabled:opacity-30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
    >
      {children}
    </motion.button>
  );
}

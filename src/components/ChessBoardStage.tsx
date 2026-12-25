import { useEffect, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { Chess, type Square } from 'chess.js';
import { AnimatePresence, motion } from 'framer-motion';
import type { MoveClassification } from '../types/chess';
import { SquareStamp } from './ClassificationBadge';
import { SPRING_PRESS } from '../lib/motion';

interface ChessBoardStageProps {
  fen: string;
  orientation: 'white' | 'black';
  lastMove?: [string, string];
  bestMoveUci?: string;
  playedMoveClassification?: MoveClassification;
  showArrows: boolean;
  boardTheme: 'press' | 'slate' | 'walnut' | 'olive';
  interactive?: boolean;
  onUserMove?: (from: string, to: string, promotion?: string) => void;
}

interface KnightArrowSpec {
  key: string;
  orig: string;
  dest: string;
  color: string;
  opacity: number;
}

// Single source of truth matching Chessground's native arrow brushes 1:1
const BRUSH_SPECS: Record<string, { color: string; opacity: number }> = {
  green: { color: '#3fb984', opacity: 0.85 },
  red: { color: '#e5484d', opacity: 0.85 },
  blue: { color: '#60a5fa', opacity: 0.85 },
  yellow: { color: '#eab308', opacity: 0.85 },
};

// Exact Chessground arrow proportions (lineWidth = 9/64, marker = 3x2 * lineWidth)
const ARROW_LINE_WIDTH = 9 / 64; // 0.140625
const ARROW_HEAD_LEN = ARROW_LINE_WIDTH * 3.0; // 0.421875
const ARROW_HEAD_HALF_W = ARROW_LINE_WIDTH * 2.0; // 0.28125
const ARROW_MARGIN = 10 / 64; // 0.15625

function isKnightMove(orig?: string, dest?: string): boolean {
  if (!orig || !dest || orig.length < 2 || dest.length < 2) return false;
  const df = Math.abs(orig.charCodeAt(0) - dest.charCodeAt(0));
  const dr = Math.abs(parseInt(orig[1], 10) - parseInt(dest[1], 10));
  return (df === 1 && dr === 2) || (df === 2 && dr === 1);
}

function squareToGrid(sq: string, orientation: 'white' | 'black'): [number, number] {
  const fileIdx = sq.charCodeAt(0) - 97;
  const rankIdx = parseInt(sq[1], 10) - 1;
  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? 7 - rankIdx : rankIdx;
  return [col + 0.5, row + 0.5];
}

/**
 * Chess.com-style L-shaped knight arrow matched identically to Chessground's
 * native arrow color, opacity, stroke width, and arrowhead geometry.
 */
function buildKnightArrowGeometry(
  orig: string,
  dest: string,
  orientation: 'white' | 'black'
): { pathD: string; headPoints: string } {
  const [x1, y1] = squareToGrid(orig, orientation);
  const [x2, y2] = squareToGrid(dest, orientation);
  const dx = x2 - x1;
  const dy = y2 - y1;

  // Travel along the long leg (2 squares) first, then bend 90° along the short leg
  const goVerticalFirst = Math.abs(dy) > Math.abs(dx);
  const mx = goVerticalFirst ? x1 : x2;
  const my = goVerticalFirst ? y2 : y1;

  const endDirX = goVerticalFirst ? Math.sign(dx) : 0;
  const endDirY = goVerticalFirst ? 0 : Math.sign(dy);

  const tipX = x2 - endDirX * ARROW_MARGIN * 0.45;
  const tipY = y2 - endDirY * ARROW_MARGIN * 0.45;
  const shaftEndX = tipX - endDirX * ARROW_HEAD_LEN;
  const shaftEndY = tipY - endDirY * ARROW_HEAD_LEN;

  const startDirX = goVerticalFirst ? 0 : Math.sign(dx);
  const startDirY = goVerticalFirst ? Math.sign(dy) : 0;
  const sx = x1 + startDirX * 0.0;
  const sy = y1 + startDirY * 0.0;

  const cornerR = 0.08;
  const b1x = mx - startDirX * cornerR;
  const b1y = my - startDirY * cornerR;
  const b2x = mx + endDirX * cornerR;
  const b2y = my + endDirY * cornerR;

  const pathD = `M ${sx} ${sy} L ${b1x} ${b1y} Q ${mx} ${my} ${b2x} ${b2y} L ${shaftEndX} ${shaftEndY}`;

  const px = -endDirY;
  const py = endDirX;
  const w1x = shaftEndX + px * ARROW_HEAD_HALF_W;
  const w1y = shaftEndY + py * ARROW_HEAD_HALF_W;
  const w2x = shaftEndX - px * ARROW_HEAD_HALF_W;
  const w2y = shaftEndY - py * ARROW_HEAD_HALF_W;

  const headPoints = `${tipX},${tipY} ${w1x},${w1y} ${w2x},${w2y}`;
  return { pathD, headPoints };
}

function getLegalDests(fen: string): Map<Key, Key[]> {
  const chess = new Chess(fen);
  const dests = new Map<Key, Key[]>();
  const moves = chess.moves({ verbose: true });
  for (const m of moves) {
    const list = dests.get(m.from as Key) ?? [];
    list.push(m.to as Key);
    dests.set(m.from as Key, list);
  }
  return dests;
}

function isPromotionMove(fen: string, from: string, to: string): boolean {
  const chess = new Chess(fen);
  const piece = chess.get(from as Square);
  if (!piece || piece.type !== 'p') return false;
  return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
}

function baseBrushName(brush?: string): string {
  if (!brush) return 'green';
  if (brush.startsWith('hidden-')) return brush.slice(7);
  return brush;
}

export function ChessBoardStage({
  fen,
  orientation,
  lastMove,
  bestMoveUci,
  playedMoveClassification,
  showArrows,
  boardTheme,
  interactive = true,
  onUserMove,
}: ChessBoardStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const fenRef = useRef(fen);
  const onUserMoveRef = useRef(onUserMove);
  const syncingShapesRef = useRef(false);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: 'w' | 'b' } | null>(null);
  const [userKnightArrows, setUserKnightArrows] = useState<KnightArrowSpec[]>([]);

  fenRef.current = fen;
  onUserMoveRef.current = onUserMove;

  useEffect(() => {
    if (!containerRef.current) return;

    const api = Chessground(containerRef.current, {
      fen,
      orientation,
      coordinates: true,
      animation: { enabled: true, duration: 160 },
      draggable: {
        enabled: true,
        showGhost: false,
      },
      highlight: {
        lastMove: true,
        check: true,
      },
      drawable: {
        enabled: true,
        visible: true,
        eraseOnClick: true,
        brushes: {
          green: { key: 'g', color: BRUSH_SPECS.green.color, opacity: BRUSH_SPECS.green.opacity, lineWidth: 9 },
          red: { key: 'r', color: BRUSH_SPECS.red.color, opacity: BRUSH_SPECS.red.opacity, lineWidth: 9 },
          blue: { key: 'b', color: BRUSH_SPECS.blue.color, opacity: BRUSH_SPECS.blue.opacity, lineWidth: 9 },
          yellow: { key: 'y', color: BRUSH_SPECS.yellow.color, opacity: BRUSH_SPECS.yellow.opacity, lineWidth: 9 },
          // Hidden native brushes keep knight arrows & red-highlighted squares
          // toggleable natively inside Chessground with zero duplicate graphics.
          'hidden-green': { key: 'hg', color: 'transparent', opacity: 0.001, lineWidth: 0 },
          'hidden-red': { key: 'hr', color: 'transparent', opacity: 0.001, lineWidth: 0 },
          'hidden-blue': { key: 'hb', color: 'transparent', opacity: 0.001, lineWidth: 0 },
          'hidden-yellow': { key: 'hy', color: 'transparent', opacity: 0.001, lineWidth: 0 },
        },
        onChange: (shapes) => {
          if (syncingShapesRef.current) return;

          let needsRewrite = false;
          const nextShapes: DrawShape[] = [];
          const knights: KnightArrowSpec[] = [];
          const redSquares = new Map<Key, string>();

          for (const s of shapes) {
            // 1. Right-click single square → full red square highlight underneath pieces (no circle!)
            if (!s.dest) {
              const colorKey = baseBrushName(s.brush);
              const hiddenKey = `hidden-${colorKey}`;
              if (s.brush !== hiddenKey) {
                needsRewrite = true;
                nextShapes.push({ ...s, brush: hiddenKey });
              } else {
                nextShapes.push(s);
              }
              redSquares.set(s.orig as Key, 'right-click-red');
              continue;
            }

            // 2. Knight L-shape arrow → hide native straight diagonal line & draw L-arrow
            if (isKnightMove(s.orig, s.dest)) {
              const colorKey = baseBrushName(s.brush);
              const hiddenKey = `hidden-${colorKey}`;
              const spec = BRUSH_SPECS[colorKey] ?? BRUSH_SPECS.green;
              if (s.brush !== hiddenKey) {
                needsRewrite = true;
                nextShapes.push({ ...s, brush: hiddenKey });
              } else {
                nextShapes.push(s);
              }
              knights.push({
                key: `${s.orig}-${s.dest}-${colorKey}`,
                orig: s.orig,
                dest: s.dest,
                color: spec.color,
                opacity: spec.opacity,
              });
              continue;
            }

            nextShapes.push(s);
          }

          setUserKnightArrows(knights);

          if (apiRef.current) {
            apiRef.current.set({
              highlight: {
                lastMove: true,
                check: true,
                custom: redSquares,
              },
            });
          }

          if (needsRewrite && apiRef.current) {
            queueMicrotask(() => {
              if (!apiRef.current) return;
              syncingShapesRef.current = true;
              apiRef.current.setShapes(nextShapes);
              syncingShapesRef.current = false;
            });
          }
        },
      },
      movable: {
        free: false,
        color: interactive ? 'both' : undefined,
        dests: getLegalDests(fen),
        showDests: true,
        events: {
          after: (orig, dest) => {
            if (!onUserMoveRef.current) return;
            if (isPromotionMove(fenRef.current, orig, dest)) {
              const chess = new Chess(fenRef.current);
              const color = chess.turn();
              setPendingPromo({ from: orig, to: dest, color });
              return;
            }
            onUserMoveRef.current(orig, dest);
          },
        },
      },
    });

    apiRef.current = api;
    return () => {
      api.destroy();
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let autoKnightArrow: KnightArrowSpec | null = null;
  if (showArrows && bestMoveUci && bestMoveUci.length >= 4) {
    const orig = bestMoveUci.slice(0, 2);
    const dest = bestMoveUci.slice(2, 4);
    const playedSame = lastMove && lastMove[0] === orig && lastMove[1] === dest;
    if (!playedSame && isKnightMove(orig, dest)) {
      const brushKey =
        playedMoveClassification === 'blunder' ||
        playedMoveClassification === 'mistake' ||
        playedMoveClassification === 'miss'
          ? 'green'
          : 'blue';
      const spec = BRUSH_SPECS[brushKey];
      autoKnightArrow = {
        key: `auto-${orig}-${dest}-${brushKey}`,
        orig,
        dest,
        color: spec.color,
        opacity: spec.opacity,
      };
    }
  }

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;

    const chess = new Chess(fen);
    const turnColor = chess.turn() === 'w' ? 'white' : 'black';

    const autoShapes: DrawShape[] = [];
    if (showArrows && bestMoveUci && bestMoveUci.length >= 4 && !autoKnightArrow) {
      const orig = bestMoveUci.slice(0, 2) as Key;
      const dest = bestMoveUci.slice(2, 4) as Key;
      const playedSame = lastMove && lastMove[0] === orig && lastMove[1] === dest;
      if (!playedSame) {
        autoShapes.push({
          orig,
          dest,
          brush:
            playedMoveClassification === 'blunder' ||
            playedMoveClassification === 'mistake' ||
            playedMoveClassification === 'miss'
              ? 'green'
              : 'blue',
        });
      }
    }

    api.set({
      fen,
      orientation,
      turnColor,
      check: chess.isCheck() ? turnColor : false,
      lastMove: lastMove ? [lastMove[0] as Key, lastMove[1] as Key] : undefined,
      movable: {
        free: false,
        color: interactive ? turnColor : undefined,
        dests: interactive ? getLegalDests(fen) : new Map(),
      },
      drawable: {
        autoShapes,
      },
    });
  }, [fen, orientation, lastMove, bestMoveUci, playedMoveClassification, showArrows, interactive, autoKnightArrow]);

  const handlePromoPick = (piece: string) => {
    if (!pendingPromo || !onUserMove) return;
    onUserMove(pendingPromo.from, pendingPromo.to, piece);
    setPendingPromo(null);
  };

  const handlePromoCancel = () => {
    setPendingPromo(null);
    const api = apiRef.current;
    if (api) {
      api.set({ fen: fenRef.current });
    }
  };

  const allKnightArrows = autoKnightArrow
    ? [autoKnightArrow, ...userKnightArrows]
    : userKnightArrows;

  return (
    <div className={`board-frame-ticks relative aspect-square w-full select-none board-theme-${boardTheme}`}>
      <div
        ref={containerRef}
        className="board-paper-frame h-full w-full"
      />

      {/* Chess.com-style L-shaped knight arrows (exact opacity: 0.6 wrapper matches .cg-shapes) */}
      {allKnightArrows.length > 0 && (
        <svg
          viewBox="0 0 8 8"
          className="pointer-events-none absolute inset-0 z-[2] h-full w-full"
          style={{ opacity: 0.6 }}
          aria-hidden="true"
        >
          {allKnightArrows.map((arrow) => {
            const { pathD, headPoints } = buildKnightArrowGeometry(
              arrow.orig,
              arrow.dest,
              orientation
            );
            return (
              <g key={arrow.key} opacity={arrow.opacity}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={arrow.color}
                  strokeWidth={ARROW_LINE_WIDTH}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polygon points={headPoints} fill={arrow.color} />
              </g>
            );
          })}
        </svg>
      )}

      <AnimatePresence>
        {lastMove && playedMoveClassification && (
          <SquareStamp
            square={lastMove[1]}
            orientation={orientation}
            type={playedMoveClassification}
          />
        )}
      </AnimatePresence>

      {/* Sharp promotion picker */}
      <AnimatePresence>
        {pendingPromo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) handlePromoCancel();
            }}
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={SPRING_PRESS}
              className="flex items-center border border-[var(--rule-strong)] bg-[var(--bg-pane)] shadow-2xl"
              role="dialog"
              aria-label="Choose promotion piece"
            >
              {(['q', 'r', 'b', 'n'] as const).map((p) => {
                const labels = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
                const glyphs =
                  pendingPromo.color === 'w'
                    ? { q: '♕', r: '♖', b: '♗', n: '♘' }
                    : { q: '♛', r: '♜', b: '♝', n: '♞' };
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePromoPick(p)}
                    aria-label={`Promote to ${labels[p]}`}
                    className="flex h-13 w-13 items-center justify-center border-r border-[var(--rule)] last:border-r-0 text-2xl transition-colors hover:bg-[var(--bg-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                  >
                    {glyphs[p]}
                  </button>
                );
              })}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CLASSIFICATION_META, type AnalyzedMove, type Score } from '../types/chess';
import { formatScore, scoreToWinPercent } from '../lib/math';
import { SPRING_LAYOUT } from '../lib/motion';

interface EvalGraphProps {
  startScore: Score;
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

const WIDTH = 380;
const HEIGHT = 104;
const PAD_X = 2;
const PAD_Y = 8;

const NOTABLE_CLASSES = new Set([
  'brilliant',
  'great',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

export function EvalGraph({ startScore, moves, currentPly, onSelectPly }: EvalGraphProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points = useMemo(() => {
    const startWin = scoreToWinPercent(startScore, 'w');
    const arr: Array<{ ply: number; win: number; san: string; score: Score; cls?: AnalyzedMove['classification'] }> = [
      { ply: 0, win: startWin, san: 'Start', score: startScore },
    ];
    for (const m of moves) {
      arr.push({
        ply: m.ply,
        win: m.whiteWinAfter,
        san: `${m.moveNumber}${m.color === 'w' ? '.' : '…'} ${m.san}`,
        score: m.scoreAfter,
        cls: m.classification,
      });
    }
    return arr;
  }, [startScore, moves]);

  const toX = (idx: number) => {
    if (points.length <= 1) return PAD_X;
    return PAD_X + (idx / (points.length - 1)) * (WIDTH - PAD_X * 2);
  };
  const toY = (win: number) => {
    return PAD_Y + ((100 - win) / 100) * (HEIGHT - PAD_Y * 2);
  };

  const midY = toY(50);

  const linePath = useMemo(() => {
    if (points.length === 0) return '';
    return points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(idx).toFixed(1)},${toY(p.win).toFixed(1)}`)
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  const whiteAreaPath = useMemo(() => {
    if (points.length < 2) return '';
    const lastX = toX(points.length - 1).toFixed(1);
    const firstX = toX(0).toFixed(1);
    return `${linePath} L${lastX},${midY.toFixed(1)} L${firstX},${midY.toFixed(1)} Z`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, linePath, midY]);

  const activePoint = points[Math.min(currentPly, points.length - 1)] ?? points[0];
  const activeX = toX(Math.min(currentPly, points.length - 1));
  const activeY = toY(activePoint.win);
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  const handleSvgPointer = (e: React.MouseEvent<SVGSVGElement>, commit: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(
      0,
      Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
    );
    const idx = Math.round(relX * (points.length - 1));
    setHoverIdx(idx);
    if (commit) onSelectPly(idx);
  };

  return (
    <div className="cut-sheet px-3 py-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="text-[var(--ink-muted)]">Win probability</span>
        <span className="font-mono-tabular text-[var(--ink-primary)]">
          {hovered
            ? `${hovered.san}  ${formatScore(hovered.score, 'w')}`
            : `${activePoint.san}  ${formatScore(activePoint.score, 'w')}`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block h-[96px] w-full cursor-pointer overflow-visible focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
        role="slider"
        tabIndex={0}
        aria-label="Game win probability graph. Click or use arrow keys to jump to any move."
        aria-valuemin={0}
        aria-valuemax={Math.max(0, points.length - 1)}
        aria-valuenow={currentPly}
        onMouseMove={(e) => handleSvgPointer(e, false)}
        onMouseLeave={() => setHoverIdx(null)}
        onClick={(e) => handleSvgPointer(e, true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSelectPly(Math.max(0, currentPly - 1));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSelectPly(Math.min(points.length - 1, currentPly + 1));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onSelectPly(0);
          } else if (e.key === 'End') {
            e.preventDefault();
            onSelectPly(points.length - 1);
          }
        }}
      >
        <defs>
          <clipPath id="clip-white-half">
            <rect x="0" y="0" width={WIDTH} height={midY} />
          </clipPath>
          <clipPath id="clip-black-half">
            <rect x="0" y={midY} width={WIDTH} height={HEIGHT - midY} />
          </clipPath>
        </defs>

        <line x1={PAD_X} y1={toY(75)} x2={WIDTH - PAD_X} y2={toY(75)} stroke="rgba(244,245,246,0.05)" />
        <line x1={PAD_X} y1={midY} x2={WIDTH - PAD_X} y2={midY} stroke="rgba(244,245,246,0.18)" strokeWidth="1" />
        <line x1={PAD_X} y1={toY(25)} x2={WIDTH - PAD_X} y2={toY(25)} stroke="rgba(244,245,246,0.05)" />

        <path d={whiteAreaPath} fill="rgba(226,228,231,0.22)" clipPath="url(#clip-white-half)" />
        <path d={whiteAreaPath} fill="rgba(74,84,97,0.42)" clipPath="url(#clip-black-half)" />

        <path d={linePath} fill="none" stroke="rgba(242,243,245,0.8)" strokeWidth="1.5" strokeLinejoin="round" />

        {points.map((p, idx) => {
          if (!p.cls || !NOTABLE_CLASSES.has(p.cls)) return null;
          const color = CLASSIFICATION_META[p.cls].color;
          return (
            <circle
              key={p.ply}
              cx={toX(idx)}
              cy={toY(p.win)}
              r={p.cls === 'blunder' || p.cls === 'brilliant' ? 3 : 2.2}
              fill={color}
              stroke="#0b0c0d"
              strokeWidth="1"
            />
          );
        })}

        {hoverIdx !== null && (
          <line
            x1={toX(hoverIdx)}
            y1={PAD_Y}
            x2={toX(hoverIdx)}
            y2={HEIGHT - PAD_Y}
            stroke="rgba(244,245,246,0.22)"
            strokeWidth="1"
          />
        )}

        <motion.line
          initial={false}
          animate={{ x1: activeX, x2: activeX }}
          transition={SPRING_LAYOUT}
          y1={PAD_Y}
          y2={HEIGHT - PAD_Y}
          stroke="#3fb984"
          strokeWidth="1.25"
        />
        <motion.circle
          initial={false}
          animate={{ cx: activeX, cy: activeY }}
          transition={SPRING_LAYOUT}
          r={3.5}
          fill="#3fb984"
          stroke="#0b0c0d"
          strokeWidth="1.25"
        />
      </svg>
    </div>
  );
}

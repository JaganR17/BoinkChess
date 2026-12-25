import { motion } from 'framer-motion';
import type { Score } from '../types/chess';
import { formatScore, scoreToBarPercent } from '../lib/math';
import { SPRING_EVAL } from '../lib/motion';

interface EvalBarProps {
  score: Score;
  orientation: 'white' | 'black';
}

export function EvalBar({ score, orientation }: EvalBarProps) {
  const whitePct = scoreToBarPercent(score);
  const label = formatScore(score, 'w');
  const whiteAhead = score.mate !== undefined ? score.mate > 0 : (score.cp ?? 0) >= 0;

  const whiteStyle =
    orientation === 'white'
      ? { height: `${whitePct}%`, bottom: 0, top: 'auto' as const }
      : { height: `${whitePct}%`, top: 0, bottom: 'auto' as const };

  const labelOnTop =
    (orientation === 'white' && !whiteAhead) || (orientation === 'black' && whiteAhead);

  const numericVal =
    score.mate !== undefined
      ? score.mate > 0
        ? 10
        : -10
      : Math.max(-10, Math.min(10, (score.cp ?? 0) / 100));

  return (
    <div
      className="relative h-full w-6 sm:w-7 shrink-0 overflow-hidden rounded-[2px] border-[1.5px] border-[var(--ink-primary)] bg-[#1f2125] shadow-[3px_3px_0_#060607] select-none"
      role="meter"
      aria-label={`Engine evaluation ${label}`}
      aria-valuemin={-10}
      aria-valuemax={10}
      aria-valuenow={numericVal}
    >
      <motion.div
        className="absolute inset-x-0 bg-[#edeae2]"
        initial={false}
        animate={{ height: whiteStyle.height }}
        transition={SPRING_EVAL}
        style={{
          top: whiteStyle.top,
          bottom: whiteStyle.bottom,
        }}
      />

      <span
        className={`pointer-events-none absolute inset-x-0 flex justify-center font-mono-tabular text-[10px] font-medium leading-none tracking-tight ${
          labelOnTop ? 'top-1.5' : 'bottom-1.5'
        } ${whiteAhead ? 'text-[#0f1012]' : 'text-[#f2f3f5]'}`}
      >
        {label.replace('+', '')}
      </span>
    </div>
  );
}

import { useId } from 'react';
import { motion } from 'framer-motion';
import { CLASSIFICATION_META, type MoveClassification } from '../types/chess';

interface BadgeProps {
  type: MoveClassification;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
}

/**
 * Hand-inked zine/comic paper-cutout sticker SVG stamps inspired directly by
 * the user's uploaded `!!` reference:
 *  - Organic faceted cream/tinted paper cutout backing (subtle tilt)
 *  - Heavy hand-brushed dark ink glyph inside
 *  - Scratched white specular ink ticks for tactile comic print energy
 */
function ZineStampSvg({ type, px }: { type: MoveClassification; px: number }) {
  const meta = CLASSIFICATION_META[type];
  const uid = useId().replace(/:/g, '');
  const ink = '#140c0c';
  const paper = meta.id === 'brilliant'
    ? '#2dd4bf'
    : meta.id === 'great'
    ? '#60a5fa'
    : meta.id === 'best'
    ? '#4cc38a'
    : meta.id === 'excellent'
    ? '#7ad3a8'
    : meta.id === 'good'
    ? '#c9c6bc'
    : meta.id === 'book'
    ? '#e2ba89'
    : meta.id === 'forced'
    ? '#b5b4ae'
    : meta.id === 'inaccuracy'
    ? '#f0c43c'
    : meta.id === 'mistake'
    ? '#f58438'
    : meta.id === 'miss'
    ? '#fb7185'
    : '#ee5257';

  // Organic faceted paper-cutout polygon hugging each symbol shape
  const cutoutPolygon =
    type === 'brilliant' || type === 'blunder' || type === 'inaccuracy'
      ? 'M11,22 L29,12 L42,20 L55,7 L78,12 L84,48 L91,63 L79,84 L57,91 L43,80 L28,93 L14,72 L24,58 Z'
      : 'M18,16 L54,8 L84,18 L79,52 L89,68 L74,90 L38,92 L16,78 L22,52 Z';

  // Slight comic tilt per badge class for lively zine rhythm
  const tilt =
    type === 'brilliant' ? -9
    : type === 'great' ? -6
    : type === 'blunder' ? 7
    : type === 'mistake' ? 5
    : type === 'inaccuracy' ? -4
    : type === 'miss' ? -5
    : type === 'book' ? -3
    : 0;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="block shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <g transform={`rotate(${tilt} 50 50)`} id={`st-${uid}`}>
        {/* Thick ink shadow lip under the cutout sticker */}
        <path
          d={cutoutPolygon}
          fill="#0b0c0d"
          transform="translate(2.5 3)"
        />
        {/* Crisp organic paper-cutout sticker shape */}
        <path
          d={cutoutPolygon}
          fill={paper}
          stroke="#0b0c0d"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />

        {/* Hand-brushed ink symbols + comic scratch highlight lines */}
        {type === 'brilliant' && (
          <>
            {/* Left ! */}
            <path d="M23 30 L39 24 L43 58 L31 61 Z" fill={ink} />
            <circle cx="38" cy="73" r="7.5" fill={ink} />
            {/* Right ! */}
            <path d="M51 20 L69 15 L71 54 L56 57 Z" fill={ink} />
            <ellipse cx="64" cy="71" rx="8.8" ry="8.2" fill={ink} />
            {/* Scratched white ink highlight ticks */}
            <path d="M29 36 L31 46 M34 50 L36 55" stroke={paper} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M57 26 L58 38 M63 40 L64 48 M60 66 L64 68" stroke={paper} strokeWidth="2.4" strokeLinecap="round" />
          </>
        )}

        {type === 'great' && (
          <>
            <path d="M40 19 L62 17 L57 59 L43 59 Z" fill={ink} />
            <ellipse cx="50" cy="75" rx="9.5" ry="9" fill={ink} />
            <path d="M47 26 L46 40 M53 43 L52 51 M46 71 L50 73" stroke={paper} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {type === 'best' && (
          <>
            <path
              d="M50 18 L59 38 L81 40 L64 55 L69 77 L50 65 L31 77 L36 55 L19 40 L41 38 Z"
              fill={ink}
              stroke={ink}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M46 31 L50 24 M34 45 L42 44 M62 63 L64 69" stroke={paper} strokeWidth="2.4" strokeLinecap="round" />
          </>
        )}

        {type === 'excellent' && (
          <>
            <path
              d="M24 53 L41 72 L77 27"
              stroke={ink}
              strokeWidth="15"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M31 54 L36 59 M56 44 L66 32" stroke={paper} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {type === 'good' && (
          <>
            <path
              d="M26 53 L42 70 L74 30"
              stroke={ink}
              strokeWidth="13"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M58 43 L66 34" stroke={paper} strokeWidth="2.4" strokeLinecap="round" />
          </>
        )}

        {type === 'book' && (
          <>
            <path
              d="M22 28 C32 23 44 25 50 32 C56 25 68 23 78 28 L78 72 C68 67 56 69 50 75 C44 69 32 67 22 72 Z"
              fill={ink}
              stroke={ink}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M50 33 L50 73" stroke={paper} strokeWidth="3.2" strokeLinecap="round" />
            <path d="M30 39 L42 40 M30 50 L42 51 M58 40 L70 39 M58 51 L70 50" stroke={paper} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {type === 'forced' && (
          <>
            <path
              d="M20 50 L68 50 M52 30 L74 50 L52 70"
              stroke={ink}
              strokeWidth="13"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M30 46 L46 46" stroke={paper} strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}

        {type === 'inaccuracy' && (
          <>
            {/* ? */}
            <path
              d="M22 33 C23 21 38 19 42 29 C45 38 35 43 34 53"
              stroke={ink}
              strokeWidth="10.5"
              strokeLinecap="round"
            />
            <circle cx="35" cy="70" r="6.8" fill={ink} />
            {/* ! */}
            <path d="M57 20 L74 17 L71 54 L59 56 Z" fill={ink} />
            <circle cx="65" cy="70" r="7.2" fill={ink} />
            <path d="M27 28 L32 27 M63 26 L63 38" stroke={paper} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}

        {type === 'mistake' && (
          <>
            <path
              d="M32 32 C34 19 64 17 67 31 C70 43 52 46 51 58"
              stroke={ink}
              strokeWidth="13.5"
              strokeLinecap="round"
            />
            <ellipse cx="50" cy="76" rx="9" ry="8.5" fill={ink} />
            <path d="M41 26 C46 23 54 24 58 28 M47 72 L51 74" stroke={paper} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {type === 'miss' && (
          <>
            <path
              d="M26 26 L74 74 M74 26 L26 74"
              stroke={ink}
              strokeWidth="15"
              strokeLinecap="round"
            />
            <path d="M33 36 L40 43 M66 36 L60 42" stroke={paper} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {type === 'blunder' && (
          <>
            {/* Left ? */}
            <path
              d="M17 34 C19 21 39 20 41 32 C43 42 30 45 30 56"
              stroke={ink}
              strokeWidth="10.5"
              strokeLinecap="round"
            />
            <circle cx="31" cy="72" r="6.8" fill={ink} />
            {/* Right ? */}
            <path
              d="M52 29 C54 16 74 15 76 27 C78 37 65 40 65 51"
              stroke={ink}
              strokeWidth="10.5"
              strokeLinecap="round"
            />
            <circle cx="66" cy="68" r="6.8" fill={ink} />
            <path d="M24 28 L31 27 M59 23 L66 22" stroke={paper} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
      </g>
    </svg>
  );
}

export function ClassificationBadge({ type, size = 'sm', showLabel = false }: BadgeProps) {
  const meta = CLASSIFICATION_META[type];
  const px = size === 'xs' ? 18 : size === 'sm' ? 22 : 26;

  return (
    <span
      className="inline-flex shrink-0 items-center justify-center gap-1.5 select-none leading-none"
      title={meta.label}
    >
      <ZineStampSvg type={type} px={px} />
      {showLabel && (
        <span className="font-sans text-[12px] font-medium" style={{ color: meta.color }}>
          {meta.label}
        </span>
      )}
    </span>
  );
}

/**
 * Zine-cutout classification sticker anchored strictly inside the top-right
 * corner of the destination square (12.5%×12.5% cell wrapper, opacity-only
 * entrance so icons never jitter or overflow onto adjacent squares).
 */
export function SquareStamp({
  square,
  orientation,
  type,
}: {
  square: string;
  orientation: 'white' | 'black';
  type: MoveClassification;
}) {
  if (square.length < 2) return null;

  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = parseInt(square[1], 10) - 1;

  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? 7 - rankIdx : rankIdx;

  return (
    <div
      className="pointer-events-none absolute z-20"
      style={{
        left: `${col * 12.5}%`,
        top: `${row * 12.5}%`,
        width: '12.5%',
        height: '12.5%',
      }}
      aria-hidden="true"
    >
      <motion.div
        key={square}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className="absolute right-[1px] top-[1px]"
      >
        <ZineStampSvg type={type} px={25} />
      </motion.div>
    </div>
  );
}

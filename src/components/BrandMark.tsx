/**
 * Custom engraved King emblem designed specifically for crisp UI & Retina display,
 * inspired by the uploaded halftone cutout King sticker silhouette (subtle tilt,
 * warm newsprint ink, halftone-style negative-space shadow dots on the left side).
 */
export function BrandMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="king-clip">
          <path d="M29 6h6v5h5v5h-5v3c6 0 11 2 11 5.5 0 3-3 8-4.8 11.5 2.4 1.3 3.8 3 3.8 4.8 0 2.2-1.8 3.6-4.2 4.1 1.4 3.6 3.8 8.3 5.7 10.6H17.5c1.9-2.3 4.3-7 5.7-10.6-2.4-.5-4.2-1.9-4.2-4.1 0-1.8 1.4-3.5 3.8-4.8C21 32.5 18 27.5 18 24.5 18 21 23 19 29 19v-3h-5v-5h5V6Z" />
        </clipPath>
        <pattern
          id="king-halftone"
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx="1.2" cy="1.2" r="0.95" fill="#0b0c0d" />
        </pattern>
      </defs>

      <g>
        {/* Crisp outer King silhouette in warm newsprint bone */}
        <path
          d="M29 6h6v5h5v5h-5v3c6 0 11 2 11 5.5 0 3-3 8-4.8 11.5 2.4 1.3 3.8 3 3.8 4.8 0 2.2-1.8 3.6-4.2 4.1 1.4 3.6 3.8 8.3 5.7 10.6H17.5c1.9-2.3 4.3-7 5.7-10.6-2.4-.5-4.2-1.9-4.2-4.1 0-1.8 1.4-3.5 3.8-4.8C21 32.5 18 27.5 18 24.5 18 21 23 19 29 19v-3h-5v-5h5V6Z"
          fill="#edeae2"
        />

        {/* Bold base plinth */}
        <path
          d="M15 54c0-2.8 3.2-4.5 8-4.5h18c4.8 0 8 1.7 8 4.5 0 2.2-2.2 3.8-6 4.4H21c-3.8-.6-6-2.2-6-4.4Z"
          fill="#edeae2"
        />

        {/* Clean halftone-engraved shadow half on left side */}
        <g clipPath="url(#king-clip)">
          <rect x="14" y="5" width="18" height="54" fill="url(#king-halftone)" opacity="0.62" />
          {/* Crisp engraved collar & crown separation lines */}
          <path d="M18 33.5c4.5 1.8 23.5 1.8 28 0" stroke="#0b0c0d" strokeWidth="1.9" fill="none" />
          <path d="M20.5 39.2c4 1.5 19 1.5 23 0" stroke="#0b0c0d" strokeWidth="1.9" fill="none" />
        </g>

        {/* Subtle engraved separation line on plinth */}
        <path d="M17.5 52.8c4.5 1.4 24.5 1.4 29 0" stroke="#0b0c0d" strokeWidth="1.7" fill="none" />
        <path d="M16 56.2c5 1.2 27 1.2 32 0" stroke="#0b0c0d" strokeWidth="1.2" opacity="0.55" fill="none" />
      </g>
    </svg>
  );
}

const WORDMARK_LETTERS: Array<{ char: string; rotate: number; dy: number; ink?: boolean }> = [
  { char: 'B', rotate: -2.4, dy: -0.5 },
  { char: 'O', rotate: 1.9, dy: 0.8, ink: true },
  { char: 'I', rotate: -1.6, dy: -0.8 },
  { char: 'N', rotate: 2.1, dy: 0.6 },
  { char: 'K', rotate: -1.8, dy: -0.4, ink: true },
];

/**
 * Zine-style paper-cut halftone wordmark rendered with Bungee cutout letter tiles,
 * subtle alternating rotations, and screen-printed dot textures matching the pieces.
 */
export function BoinkWordmark({ className = '' }: { className?: string }) {
  return (
    <span
      translate="no"
      aria-label="Boink"
      className={`boink-wordmark ${className}`}
    >
      {WORDMARK_LETTERS.map(({ char, rotate, dy, ink }) => (
        <span
          key={char}
          aria-hidden="true"
          className={ink ? 'boink-tile boink-tile-ink' : 'boink-tile'}
          style={{ transform: `translateY(${dy}px) rotate(${rotate}deg)` }}
        >
          {char}
        </span>
      ))}
    </span>
  );
}

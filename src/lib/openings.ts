export interface OpeningEntry {
  eco: string;
  name: string;
  moves: string; // space-separated SAN moves
}

type RawOpeningTuple = [string, string, string];

/**
 * Tiny instant-load fallback used only for the first milliseconds before
 * `/openings.json` (3,865 Lichess CC0 ECO openings, up to 36 plies deep) loads.
 */
const FALLBACK_OPENINGS: OpeningEntry[] = [
  { eco: 'A00', name: "King's Pawn / Irregular", moves: 'e4' },
  { eco: 'A40', name: "Queen's Pawn Game", moves: 'd4' },
  { eco: 'A10', name: 'English Opening', moves: 'c4' },
  { eco: 'A04', name: 'Réti Opening', moves: 'Nf3' },
  { eco: 'B01', name: 'Scandinavian Defense', moves: 'e4 d5' },
  { eco: 'B10', name: 'Caro-Kann Defense', moves: 'e4 c6' },
  { eco: 'B20', name: 'Sicilian Defense', moves: 'e4 c5' },
  { eco: 'C00', name: 'French Defense', moves: 'e4 e6' },
  { eco: 'C20', name: "King's Pawn Game", moves: 'e4 e5' },
  { eco: 'C41', name: 'Philidor Defense', moves: 'e4 e5 Nf3 d6' },
  { eco: 'C50', name: 'Italian Game', moves: 'e4 e5 Nf3 Nc6 Bc4' },
  { eco: 'C60', name: 'Ruy Lopez', moves: 'e4 e5 Nf3 Nc6 Bb5' },
  { eco: 'D00', name: "Queen's Pawn Game", moves: 'd4 d5' },
  { eco: 'D06', name: "Queen's Gambit", moves: 'd4 d5 c4' },
  { eco: 'E60', name: "King's Indian Defense", moves: 'd4 Nf6 c4 g6' },
];

const OPENING_MAP = new Map<string, OpeningEntry>();
const BOOK_PREFIXES = new Set<string>();
const EPD_MAP = new Map<string, OpeningEntry>();

let loadedFull = false;
let loadPromise: Promise<void> | null = null;
const readyListeners = new Set<() => void>();

function indexEntry(entry: OpeningEntry) {
  const clean = entry.moves.trim();
  OPENING_MAP.set(clean, entry);

  // Register every intermediate prefix so every move leading into a theory line
  // counts as a Book move (up to 36 plies deep!).
  const tokens = clean.split(' ');
  let prefix = '';
  for (let i = 0; i < tokens.length; i++) {
    prefix = i === 0 ? tokens[i] : `${prefix} ${tokens[i]}`;
    BOOK_PREFIXES.add(prefix);
  }
}

for (const e of FALLBACK_OPENINGS) {
  indexEntry(e);
}

/**
 * Subscribe to be notified once the full 3,865-opening database finishes loading.
 */
export function onOpeningsLoaded(cb: () => void): () => void {
  if (loadedFull) {
    cb();
    return () => {};
  }
  readyListeners.add(cb);
  return () => readyListeners.delete(cb);
}

export function getOpeningCount(): number {
  return OPENING_MAP.size;
}

/**
 * Lazily load the full Lichess CC0 ECO opening database (3,865 lines + EPD
 * transposition index). Safe to call repeatedly; returns the cached promise.
 */
export async function ensureOpeningsLoaded(): Promise<void> {
  if (loadedFull) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const [openingsRes, epdRes] = await Promise.all([
        fetch('/openings.json'),
        fetch('/openings-epd.json'),
      ]);

      if (!openingsRes.ok) {
        throw new Error(`HTTP ${openingsRes.status}`);
      }

      const raw = (await openingsRes.json()) as RawOpeningTuple[];
      const entries: OpeningEntry[] = [];

      OPENING_MAP.clear();
      BOOK_PREFIXES.clear();

      for (const [eco, name, moves] of raw) {
        const entry: OpeningEntry = { eco, name, moves };
        entries.push(entry);
        indexEntry(entry);
      }

      if (epdRes.ok) {
        const epdRaw = (await epdRes.json()) as Record<string, number>;
        EPD_MAP.clear();
        for (const [epd, idx] of Object.entries(epdRaw)) {
          const entry = entries[idx];
          if (entry) EPD_MAP.set(epd, entry);
        }
      }

      loadedFull = true;
      for (const cb of readyListeners) cb();
      readyListeners.clear();
    } catch {
      // Keep fallback openings if fetch fails offline
      loadPromise = null;
    }
  })();

  return loadPromise;
}

/**
 * Extract the position key (placement, turn, castling) used for transposition lookups.
 */
export function fenToEpd(fen: string): string {
  const parts = fen.split(' ');
  return parts.length >= 3 ? `${parts[0]} ${parts[1]} ${parts[2]}` : fen;
}

/**
 * Look up the deepest recognized ECO opening and whether the current move is
 * still inside known opening theory (exact line OR transposition).
 */
export function lookupOpening(
  sanHistory: string[],
  currentFen?: string
): {
  isBookMove: boolean;
  opening?: OpeningEntry;
} {
  let matched: OpeningEntry | undefined;
  let currentIsBook = false;

  const limit = Math.min(sanHistory.length, 36);
  let prefix = '';
  for (let i = 0; i < limit; i++) {
    prefix = i === 0 ? sanHistory[i] : `${prefix} ${sanHistory[i]}`;
    const exact = OPENING_MAP.get(prefix);
    if (exact) {
      matched = exact;
    }
    if (i === sanHistory.length - 1 && BOOK_PREFIXES.has(prefix)) {
      currentIsBook = true;
    }
  }

  // Transposition check against all 3,864 named opening positions
  if (currentFen && EPD_MAP.size > 0) {
    const epd = fenToEpd(currentFen);
    const transpo = EPD_MAP.get(epd);
    if (transpo) {
      matched = transpo;
      currentIsBook = true;
    }
  }

  return { isBookMove: currentIsBook, opening: matched };
}

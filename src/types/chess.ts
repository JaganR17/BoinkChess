export type Side = 'w' | 'b';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export const REVIEW_DEPTH = 14;
export const REVIEW_VERSION = 4;

export interface Score {
  /** Centipawns from White's perspective */
  cp?: number;
  /** Mate in N moves from White's perspective (positive = White mates, negative = Black mates) */
  mate?: number;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  score: Score;
  pv: string[]; // UCI moves
  sanPv?: string[];
  nps?: number;
}

export interface PositionEval {
  fen: string;
  depth: number;
  lines: EngineLine[];
}

export interface AnalyzedMove {
  ply: number; // 1-indexed half-move
  moveNumber: number;
  color: Side;
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  promotion?: string;
  isCapture: boolean;
  isCheck: boolean;
  isCastle: boolean;
  isEnPassant: boolean;
  fenBefore: string;
  fenAfter: string;
  /** Score BEFORE move, from White's perspective */
  scoreBefore: Score;
  /** Score AFTER move, from White's perspective */
  scoreAfter: Score;
  /** Win% BEFORE move, from side-to-move's perspective (0–100) */
  winBefore: number;
  /** Win% AFTER move, from side-to-move's perspective (0–100) */
  winAfter: number;
  /** Win% from White's perspective AFTER move (for eval graph) */
  whiteWinAfter: number;
  /** Expected points lost (0–1) */
  epLoss: number;
  /** Per-move accuracy (0–100) */
  accuracy: number;
  bestMoveUci?: string;
  bestMoveSan?: string;
  secondBestScore?: Score;
  classification: MoveClassification;
  openingName?: string;
  openingEco?: string;
  explanation: string;
  pv?: string[];
  /** Short SAN continuation after the engine's best move (what could have happened) */
  bestPvSan?: string[];
  /** Short SAN continuation showing the opponent's best punishment after the played move */
  afterPvSan?: string[];
}

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  bg: string;
  border: string;
  order: number;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    color: '#2dd4bf',
    bg: 'rgba(45, 212, 191, 0.14)',
    border: 'rgba(45, 212, 191, 0.34)',
    order: 0,
  },
  great: {
    id: 'great',
    label: 'Great',
    symbol: '!',
    color: '#60a5fa',
    bg: 'rgba(96, 165, 250, 0.14)',
    border: 'rgba(96, 165, 250, 0.34)',
    order: 1,
  },
  best: {
    id: 'best',
    label: 'Best',
    symbol: '★',
    color: '#4cc38a',
    bg: 'rgba(76, 195, 138, 0.14)',
    border: 'rgba(76, 195, 138, 0.32)',
    order: 2,
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    symbol: '●',
    color: '#6ec89c',
    bg: 'rgba(110, 200, 156, 0.10)',
    border: 'rgba(110, 200, 156, 0.24)',
    order: 3,
  },
  good: {
    id: 'good',
    label: 'Good',
    symbol: '✓',
    color: '#9fb0a8',
    bg: 'rgba(159, 176, 168, 0.12)',
    border: 'rgba(159, 176, 168, 0.24)',
    order: 4,
  },
  book: {
    id: 'book',
    label: 'Book',
    symbol: '📖',
    color: '#d4a373',
    bg: 'rgba(212, 163, 115, 0.12)',
    border: 'rgba(212, 163, 115, 0.28)',
    order: 5,
  },
  forced: {
    id: 'forced',
    label: 'Forced',
    symbol: '→',
    color: '#9ca3af',
    bg: 'rgba(156, 163, 175, 0.10)',
    border: 'rgba(156, 163, 175, 0.22)',
    order: 6,
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#eab308',
    bg: 'rgba(234, 179, 8, 0.14)',
    border: 'rgba(234, 179, 8, 0.32)',
    order: 7,
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    symbol: '?',
    color: '#f97316',
    bg: 'rgba(249, 115, 22, 0.14)',
    border: 'rgba(249, 115, 22, 0.32)',
    order: 8,
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    symbol: '×',
    color: '#fb7185',
    bg: 'rgba(251, 113, 133, 0.14)',
    border: 'rgba(251, 113, 133, 0.32)',
    order: 9,
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    symbol: '??',
    color: '#e5484d',
    bg: 'rgba(229, 72, 77, 0.16)',
    border: 'rgba(229, 72, 77, 0.36)',
    order: 10,
  },
};

export interface PlayerSummary {
  name: string;
  rating?: number;
  accuracy: number;
  estimatedElo: number;
  counts: Record<MoveClassification, number>;
}

export interface GameReviewSummary {
  gameId: string;
  version?: number;
  depth: number;
  analyzedAt: number;
  white: PlayerSummary;
  black: PlayerSummary;
  moves: AnalyzedMove[];
  startScore: Score;
  openingName?: string;
  openingEco?: string;
}

export type ImportSource = 'chesscom' | 'lichess' | 'pgn' | 'sample';

export interface GameRecord {
  id: string;
  source: ImportSource;
  url?: string;
  white: string;
  black: string;
  whiteRating?: number;
  blackRating?: number;
  result: string; // '1-0' | '0-1' | '1/2-1/2' | '*'
  date: string; // ISO or YYYY.MM.DD
  timestamp: number;
  timeControl?: string;
  timeClass?: string;
  openingName?: string;
  openingEco?: string;
  pgn: string;
  initialFen?: string;
  focusedUser?: string; // If imported for a specific player
  event?: string;
}

export interface ReviewProgress {
  running: boolean;
  currentPly: number;
  totalPlies: number;
  statusText: string;
}

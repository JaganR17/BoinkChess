import { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Search, Loader2, ExternalLink, FileText, BookOpen, Trophy, AlertCircle } from 'lucide-react';
import type { GameRecord } from '../types/chess';
import { fetchChessComGames, fetchLichessGames, parseManualInput } from '../lib/importApi';
import { SAMPLE_GAMES } from '../data/sampleGames';
import { EASE_OUT, SPRING_LAYOUT, SPRING_PANEL, SPRING_PRESS, TACTILE_TAP } from '../lib/motion';
import { BrandMark } from './BrandMark';

type ImportTab = 'chesscom' | 'lichess' | 'pgn' | 'classics';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onSelectGame: (game: GameRecord, autoReview?: boolean) => void;
  defaultChessComUser: string;
  defaultLichessUser: string;
  onSaveUser: (source: 'chesscom' | 'lichess', username: string) => void;
}

const TABS: Array<{ id: ImportTab; label: string }> = [
  { id: 'chesscom', label: 'Chess.com' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'pgn', label: 'PGN / FEN' },
  { id: 'classics', label: 'Classics' },
];

function resultPill(game: GameRecord) {
  if (game.focusedUser) {
    const userIsWhite = game.white.toLowerCase() === game.focusedUser;
    const won = (userIsWhite && game.result === '1-0') || (!userIsWhite && game.result === '0-1');
    const lost = (userIsWhite && game.result === '0-1') || (!userIsWhite && game.result === '1-0');
    if (won) return { label: 'WIN', color: '#3fb984' };
    if (lost) return { label: 'LOSS', color: '#e5484d' };
    return { label: 'DRAW', color: '#a8adb5' };
  }
  return { label: game.result, color: '#a8adb5' };
}

export function ImportModal({
  open,
  onClose,
  onSelectGame,
  defaultChessComUser,
  defaultLichessUser,
  onSaveUser,
}: ImportModalProps) {
  const [tab, setTab] = useState<ImportTab>('chesscom');
  const [ccUser, setCcUser] = useState(defaultChessComUser);
  const [lcUser, setLcUser] = useState(defaultLichessUser);
  const [pgnText, setPgnText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [games, setGames] = useState<GameRecord[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    setError(null);
    setGames([]);
    abortRef.current?.abort();
  }, [tab]);

  const handleFetchChessCom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const result = await fetchChessComGames(ccUser, 30, ctrl.signal);
      setGames(result);
      onSaveUser('chesscom', ccUser.trim());
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Failed to fetch Chess.com games.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFetchLichess = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const result = await fetchLichessGames(lcUser, 25, ctrl.signal);
      setGames(result);
      onSaveUser('lichess', lcUser.trim());
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Failed to fetch Lichess games.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLoadManual = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const g = parseManualInput(pgnText);
      onSelectGame(g, !g.initialFen);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PGN or FEN.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setPgnText(content);
    setError(null);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={SPRING_PANEL}
            className="pane-halftone-dots flex max-h-[85vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[2px] border-[2px] border-[var(--ink-primary)] shadow-[8px_8px_0_#050506]"
            style={{ overscrollBehavior: 'contain' }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-dialog-title"
          >
            {/* Header */}
            <div className="pane-halftone-header flex items-center justify-between px-5 pt-4 pb-3 border-b border-[var(--rule)]">
              <div className="flex items-center gap-2.5">
                <BrandMark size={26} className="shrink-0" />
                <div>
                  <h2 id="import-dialog-title" className="font-display text-[21px] font-bold leading-tight tracking-[-0.03em] text-[var(--ink-primary)] [text-shadow:1.5px_1.5px_0_#050506]">
                    Import game
                  </h2>
                  <p className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                    Fetch recent games or load a classic into full review mode
                  </p>
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={TACTILE_TAP}
                transition={SPRING_PRESS}
                onClick={onClose}
                aria-label="Close import dialog"
                className="flex h-8 w-8 items-center justify-center rounded-[2px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </motion.button>
            </div>

            {/* Flush underline tabs */}
            <div
              role="tablist"
              aria-label="Import source"
              className="flex border-b border-[var(--rule)] px-5"
            >
              {TABS.map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.id)}
                    className={`relative mr-5 py-2.5 font-display text-[14px] font-semibold tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                      active ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
                    }`}
                  >
                    <span>{t.label}</span>
                    {active && (
                      <motion.span
                        layoutId="import-tab-underline"
                        transition={SPRING_LAYOUT}
                        className="absolute inset-x-0 -bottom-px h-[3px] bg-[var(--ink-primary)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {tab === 'chesscom' && (
                <div className="space-y-4">
                  <form onSubmit={handleFetchChessCom} className="flex gap-2">
                    <div className="relative flex-1">
                      <label htmlFor="chesscom-username" className="sr-only">
                        Chess.com username
                      </label>
                      <Search
                        size={14}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="chesscom-username"
                        name="chesscom-username"
                        type="text"
                        value={ccUser}
                        onChange={(e) => setCcUser(e.target.value)}
                        placeholder="Username, e.g. Hikaru…"
                        spellCheck={false}
                        autoComplete="off"
                        className="h-9 w-full rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg-deep)] pl-9 pr-3 font-mono text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)] focus-visible:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="cut-btn-primary inline-flex h-9 items-center gap-1.5 px-4 text-[13px] font-medium disabled:opacity-60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
                    >
                      {loading ? (
                        <>
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          <span>Fetching…</span>
                        </>
                      ) : (
                        <span>Load games</span>
                      )}
                    </button>
                  </form>

                  {error && (
                    <div
                      role="alert"
                      aria-live="polite"
                      className="flex items-start gap-2 border-l-2 border-[#e5484d] bg-[rgba(229,72,77,0.08)] px-3 py-2 text-[12px] text-[#f59c9f]"
                    >
                      <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <GameResultList
                    games={games}
                    emptyHint="Enter any public Chess.com username to fetch their latest games directly from api.chess.com."
                    onPick={(g) => {
                      onSelectGame(g, true);
                      onClose();
                    }}
                  />
                </div>
              )}

              {tab === 'lichess' && (
                <div className="space-y-4">
                  <form onSubmit={handleFetchLichess} className="flex gap-2">
                    <div className="relative flex-1">
                      <label htmlFor="lichess-username" className="sr-only">
                        Lichess username
                      </label>
                      <Search
                        size={14}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="lichess-username"
                        name="lichess-username"
                        type="text"
                        value={lcUser}
                        onChange={(e) => setLcUser(e.target.value)}
                        placeholder="Username, e.g. DrNykterstein…"
                        spellCheck={false}
                        autoComplete="off"
                        className="h-9 w-full rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg-deep)] pl-9 pr-3 font-mono text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)] focus-visible:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="cut-btn-primary inline-flex h-9 items-center gap-1.5 px-4 text-[13px] font-medium disabled:opacity-60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
                    >
                      {loading ? (
                        <>
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          <span>Fetching…</span>
                        </>
                      ) : (
                        <span>Load games</span>
                      )}
                    </button>
                  </form>

                  {error && (
                    <div
                      role="alert"
                      aria-live="polite"
                      className="flex items-start gap-2 border-l-2 border-[#e5484d] bg-[rgba(229,72,77,0.08)] px-3 py-2 text-[12px] text-[#f59c9f]"
                    >
                      <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <GameResultList
                    games={games}
                    emptyHint="Enter any public Lichess username. If your network blocks streaming, paste the PGN in the PGN / FEN tab."
                    onPick={(g) => {
                      onSelectGame(g, true);
                      onClose();
                    }}
                  />
                </div>
              )}

              {tab === 'pgn' && (
                <form onSubmit={handleLoadManual} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label htmlFor="pgn-input" className="text-[12px] text-[var(--ink-secondary)]">
                      Paste PGN game or FEN position
                    </label>
                    <label className="cursor-pointer font-mono text-[11px] text-[var(--ink-secondary)] underline-offset-4 hover:text-[var(--ink-primary)] hover:underline">
                      Upload .pgn
                      <input
                        type="file"
                        accept=".pgn,.txt"
                        onChange={handleFileUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  <textarea
                    id="pgn-input"
                    name="pgn-input"
                    value={pgnText}
                    onChange={(e) => setPgnText(e.target.value)}
                    rows={8}
                    spellCheck={false}
                    placeholder={'1. e4 e5 2. Nf3 Nc6 3. Bb5 a6…\n\nor a FEN string.'}
                    className="w-full resize-none rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg-deep)] p-3 font-mono text-[12px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus-visible:outline-none"
                  />

                  {error && (
                    <div
                      role="alert"
                      aria-live="polite"
                      className="flex items-start gap-2 border-l-2 border-[#e5484d] bg-[rgba(229,72,77,0.08)] px-3 py-2 text-[12px] text-[#f59c9f]"
                    >
                      <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="cut-btn-primary inline-flex h-9 items-center gap-1.5 px-4 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
                    >
                      <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>Analyze game</span>
                    </button>
                  </div>
                </form>
              )}

              {tab === 'classics' && (
                <div className="divide-y divide-[var(--rule)]">
                  {SAMPLE_GAMES.map((g, idx) => (
                    <motion.button
                      key={g.id}
                      type="button"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: idx * 0.04, ease: EASE_OUT }}
                      whileTap={TACTILE_TAP}
                      onClick={() => {
                        onSelectGame(g, true);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between px-1 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                    >
                      <div className="min-w-0 pr-3">
                        <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
                          <Trophy size={13} className="shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
                          <span className="truncate">{g.white} vs {g.black}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[12px] text-[var(--ink-muted)]">
                          <span>{g.event}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">{g.date}</span>
                        </div>
                        {g.openingName && (
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
                            <BookOpen size={11} aria-hidden="true" />
                            <span>{g.openingEco} {g.openingName}</span>
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 font-mono-tabular text-[12px] text-[var(--ink-secondary)]">
                        {g.result}
                      </span>
                    </motion.button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function GameResultList({
  games,
  emptyHint,
  onPick,
}: {
  games: GameRecord[];
  emptyHint: string;
  onPick: (g: GameRecord) => void;
}) {
  if (games.length === 0) {
    return (
      <div className="border-t border-[var(--rule)] py-8 text-center text-[12px] text-[var(--ink-muted)]">
        {emptyHint}
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2 text-[11px] text-[var(--ink-muted)]">
        <span>Recent games</span>
        <span className="font-mono-tabular">{games.length} loaded</span>
      </div>
      <div className="max-h-[320px] divide-y divide-[var(--rule)] overflow-y-auto">
        {games.map((g) => {
          const badge = resultPill(g);
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => onPick(g)}
              className="group flex w-full items-center justify-between gap-3 px-1 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[13px] text-[var(--ink-primary)]">
                  <span className="truncate font-medium">{g.white}</span>
                  {g.whiteRating && (
                    <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                      {g.whiteRating}
                    </span>
                  )}
                  <span className="text-[11px] text-[var(--ink-muted)]">vs</span>
                  <span className="truncate font-medium">{g.black}</span>
                  {g.blackRating && (
                    <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                      {g.blackRating}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                  {g.timeClass && <span className="capitalize">{g.timeClass}</span>}
                  <span>·</span>
                  <span>{g.date}</span>
                  {g.openingName && (
                    <>
                      <span>·</span>
                      <span className="truncate text-[var(--ink-secondary)]">{g.openingName}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className="font-mono-tabular text-[11px] font-medium"
                  style={{ color: badge.color }}
                >
                  {badge.label}
                </span>
                {g.url && (
                  <ExternalLink
                    size={12}
                    className="text-[var(--ink-muted)] opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden="true"
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

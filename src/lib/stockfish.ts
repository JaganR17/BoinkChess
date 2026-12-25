import { Chess } from 'chess.js';
import type { EngineLine, PositionEval, Score, Side } from '../types/chess';
import { normalizeScoreToWhite } from './math';

type EngineListener = (evalState: PositionEval) => void;

function parseUciInfo(line: string, sideToMove: Side): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  if (line.includes(' lowerbound') || line.includes(' upperbound')) return null;

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  const npsMatch = line.match(/\bnps\s+(\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!depthMatch || !pvMatch || (!cpMatch && !mateMatch)) return null;

  const rawScore: Score = mateMatch
    ? { mate: parseInt(mateMatch[1], 10) }
    : { cp: parseInt(cpMatch![1], 10) };

  const normalized = normalizeScoreToWhite(rawScore, sideToMove);
  const pv = pvMatch[1].trim().split(/\s+/).filter(Boolean);

  return {
    multipv: multipvMatch ? parseInt(multipvMatch[1], 10) : 1,
    depth: parseInt(depthMatch[1], 10),
    score: normalized,
    pv,
    nps: npsMatch ? parseInt(npsMatch[1], 10) : undefined,
  };
}

/**
 * Convert a sequence of UCI moves (e.g. ['e2e4', 'e7e5']) into SAN moves
 * starting from the given FEN.
 */
export function uciPvToSan(fen: string, pv: string[], maxPlies = 8): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (let i = 0; i < Math.min(pv.length, maxPlies); i++) {
    const uci = pv[i];
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const m = chess.move({ from, to, promotion });
      if (!m) break;
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

/**
 * Manages a single lite single-threaded Stockfish WASM Web Worker.
 * Works without COOP/COEP headers on any static host.
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private currentMultiPv = 1;

  private activeResolve: ((result: PositionEval) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private activeFen = '';
  private activeSide: Side = 'w';
  private activeLines = new Map<number, EngineLine>();
  private activeMaxDepth = 0;
  private liveListener: EngineListener | null = null;
  private isLive = false;
  private commandChain: Promise<void> = Promise.resolve();
  private generation = 0;

  async init(): Promise<void> {
    if (this.ready && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker('/stockfish/stockfish-18-lite-single.js');
        this.worker = worker;

        let gotUciOk = false;
        const timeout = window.setTimeout(() => {
          if (!this.ready) {
            reject(new Error('Stockfish engine timed out while initializing.'));
          }
        }, 25000);

        worker.onerror = (event) => {
          window.clearTimeout(timeout);
          this.worker?.terminate();
          this.worker = null;
          this.initPromise = null;
          this.ready = false;
          if (this.activeReject) {
            const rej = this.activeReject;
            this.activeResolve = null;
            this.activeReject = null;
            rej(new Error('ABORTED'));
          }
          if (!gotUciOk) {
            reject(new Error(event.message || 'Failed to load Stockfish WASM worker.'));
          }
        };

        worker.onmessage = (event) => {
          const msg = typeof event.data === 'string' ? event.data.trim() : '';
          if (!msg) return;

          if (msg === 'uciok' && !gotUciOk) {
            gotUciOk = true;
            worker.postMessage('setoption name Threads value 1');
            worker.postMessage('setoption name Hash value 16');
            worker.postMessage('setoption name MultiPV value 3');
            this.currentMultiPv = 3;
            worker.postMessage('isready');
            return;
          }

          if (msg === 'readyok' && !this.ready) {
            window.clearTimeout(timeout);
            this.ready = true;
            resolve();
            return;
          }

          if (msg.startsWith('info ')) {
            const parsed = parseUciInfo(msg, this.activeSide);
            if (!parsed) return;
            this.activeLines.set(parsed.multipv, parsed);
            if (parsed.depth > this.activeMaxDepth) {
              this.activeMaxDepth = parsed.depth;
            }
            if (this.isLive && this.liveListener) {
              const sorted = Array.from(this.activeLines.values())
                .sort((a, b) => a.multipv - b.multipv)
                .map((l) => ({ ...l, sanPv: uciPvToSan(this.activeFen, l.pv, 7) }));
              this.liveListener({
                fen: this.activeFen,
                depth: this.activeMaxDepth,
                lines: sorted,
              });
            }
            return;
          }

          if (msg.startsWith('bestmove')) {
            if (!this.isLive && this.activeResolve) {
              const sorted = Array.from(this.activeLines.values())
                .sort((a, b) => a.multipv - b.multipv)
                .map((l) => ({ ...l, sanPv: uciPvToSan(this.activeFen, l.pv, 7) }));
              const done = this.activeResolve;
              this.activeResolve = null;
              this.activeReject = null;
              done({
                fen: this.activeFen,
                depth: this.activeMaxDepth,
                lines: sorted,
              });
            }
          }
        };

        worker.postMessage('uci');
      } catch (err) {
        this.initPromise = null;
        reject(err instanceof Error ? err : new Error('Could not start Stockfish worker.'));
      }
    });

    return this.initPromise;
  }

  private setMultiPv(multipv: number) {
    if (!this.worker || !this.ready || this.currentMultiPv === multipv) return;
    this.worker.postMessage(`setoption name MultiPV value ${multipv}`);
    this.currentMultiPv = multipv;
  }

  stop() {
    this.generation++;
    if (!this.worker || !this.ready) return;
    this.worker.postMessage('stop');
    this.isLive = false;
    this.liveListener = null;
    if (this.activeReject) {
      const rej = this.activeReject;
      this.activeResolve = null;
      this.activeReject = null;
      rej(new Error('ABORTED'));
    }
  }

  /**
   * Run a fixed-depth analysis for a single FEN (used by batch Game Review & Sandbox grading).
   * Serialized cleanly so overlapping calls never crash the single-threaded WASM worker.
   */
  async analyzePosition(fen: string, depth: number, multipv = 2): Promise<PositionEval> {
    const myGen = ++this.generation;
    await this.init();
    if (myGen !== this.generation) throw new Error('ABORTED');
    if (!this.worker) throw new Error('Engine not available.');

    if (this.isLive) {
      this.worker.postMessage('stop');
      this.isLive = false;
      this.liveListener = null;
    } else if (this.activeReject) {
      const prevReject = this.activeReject;
      this.activeResolve = null;
      this.activeReject = null;
      this.worker.postMessage('stop');
      prevReject(new Error('ABORTED'));
    }

    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const score: Score = chess.isCheckmate()
        ? { mate: chess.turn() === 'w' ? -1 : 1 }
        : { cp: 0 };
      return {
        fen,
        depth,
        lines: [{ multipv: 1, depth, score, pv: [] }],
      };
    }

    this.activeFen = fen;
    this.activeSide = chess.turn();
    this.activeLines.clear();
    this.activeMaxDepth = 0;

    return new Promise<PositionEval>((resolve, reject) => {
      this.activeResolve = resolve;
      this.activeReject = reject;
      this.commandChain = this.commandChain.then(() => {
        if (myGen !== this.generation || !this.worker) return;
        this.setMultiPv(multipv);
        this.worker?.postMessage(`position fen ${fen}`);
        this.worker?.postMessage(`go depth ${depth}`);
      });
    });
  }

  /**
   * Stream continuous MultiPV analysis for live exploration.
   */
  async startLive(fen: string, onUpdate: EngineListener, maxDepth = 15, multipv = 3): Promise<void> {
    const myGen = ++this.generation;
    await this.init();
    if (myGen !== this.generation || !this.worker) return;

    this.worker.postMessage('stop');
    this.activeResolve = null;
    this.activeReject = null;

    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const score: Score = chess.isCheckmate()
        ? { mate: chess.turn() === 'w' ? -1 : 1 }
        : { cp: 0 };
      onUpdate({
        fen,
        depth: 0,
        lines: [{ multipv: 1, depth: 0, score, pv: [] }],
      });
      return;
    }

    this.isLive = true;
    this.liveListener = onUpdate;
    this.activeFen = fen;
    this.activeSide = chess.turn();
    this.activeLines.clear();
    this.activeMaxDepth = 0;

    // Brief yield after `stop` so Stockfish 18 lite WASM resets cleanly
    this.commandChain = this.commandChain
      .then(() => new Promise((r) => setTimeout(r, 35)))
      .then(() => {
        if (myGen !== this.generation || !this.worker || !this.isLive) return;
        this.setMultiPv(multipv);
        this.worker.postMessage(`position fen ${fen}`);
        this.worker.postMessage(`go depth ${maxDepth}`);
      });
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    this.initPromise = null;
    this.isLive = false;
    this.liveListener = null;
    this.activeResolve = null;
    this.activeReject = null;
  }
}

export const sharedEngine = new StockfishEngine();

import { REVIEW_VERSION, type GameRecord, type GameReviewSummary } from '../types/chess';

const DB_NAME = 'chaturangam-db';
const DB_VERSION = 1;
const STORE_REVIEWS = 'reviews';
const STORE_GAMES = 'games';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_REVIEWS)) {
        db.createObjectStore(STORE_REVIEWS, { keyPath: 'gameId' });
      }
      if (!db.objectStoreNames.contains(STORE_GAMES)) {
        db.createObjectStore(STORE_GAMES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
  return dbPromise;
}

export async function saveReview(summary: GameReviewSummary): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_REVIEWS, 'readwrite');
      tx.objectStore(STORE_REVIEWS).put(summary);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal: continue running without persistence
  }
}

export async function getReview(gameId: string): Promise<GameReviewSummary | null> {
  try {
    const db = await openDb();
    return await new Promise<GameReviewSummary | null>((resolve) => {
      const tx = db.transaction(STORE_REVIEWS, 'readonly');
      const req = tx.objectStore(STORE_REVIEWS).get(gameId);
      req.onsuccess = () => {
        const res = (req.result as GameReviewSummary) ?? null;
        // Ignore outdated cached reviews so upgrades re-run automatically
        if (res && res.version !== REVIEW_VERSION) {
          resolve(null);
          return;
        }
        resolve(res);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveGameRecord(game: GameRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GAMES, 'readwrite');
      tx.objectStore(STORE_GAMES).put(game);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export async function getSavedGames(): Promise<GameRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<GameRecord[]>((resolve) => {
      const tx = db.transaction(STORE_GAMES, 'readonly');
      const req = tx.objectStore(STORE_GAMES).getAll();
      req.onsuccess = () => {
        const list = (req.result as GameRecord[]) ?? [];
        list.sort((a, b) => b.timestamp - a.timestamp);
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteReview(gameId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_REVIEWS, 'readwrite');
      tx.objectStore(STORE_REVIEWS).delete(gameId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export interface UserPrefs {
  lastChessComUser: string;
  lastLichessUser: string;
  muted: boolean;
  showArrows: boolean;
  boardTheme: 'press' | 'slate' | 'walnut' | 'olive';
}

const PREFS_KEY = 'chaturangam-prefs-v1';

const DEFAULT_PREFS: UserPrefs = {
  lastChessComUser: '',
  lastLichessUser: '',
  muted: false,
  showArrows: true,
  boardTheme: 'press',
};

export function loadPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPrefs> & { themeMigratedV2?: boolean };
    if (!parsed.themeMigratedV2) {
      const migrated: UserPrefs = {
        ...DEFAULT_PREFS,
        ...parsed,
        boardTheme: 'press',
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...migrated, themeMigratedV2: true }));
      return migrated;
    }
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(partial: Partial<UserPrefs>): UserPrefs {
  const next = { ...loadPrefs(), ...partial };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

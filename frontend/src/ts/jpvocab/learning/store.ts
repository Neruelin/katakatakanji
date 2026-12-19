// Familiarity store (SPEC.md): scores per word key, events batched in memory
// and flushed to localStorage every 10 s, at test end and when the page hides.
import { LEARNING_CONFIG } from "./config";
import type { FamiliarityStoreV1, LearningEvent, WordKey } from "./types";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type StoreDeps = {
  storage: () => StorageLike | undefined;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
};

export type ScoreChange = { before: number; after: number };

export type FamiliarityStore = {
  recordEvent(event: LearningEvent): void;
  getScore(key: WordKey): number;
  /** whether the word has a saved score or a pending event */
  hasScore(key: WordKey): boolean;
  flush(): void;
  startFlushTimer(): void;
  stopFlushTimer(): void;
  getScoreChanges(): Record<WordKey, ScoreChange>;
  resetFamiliarity(): void;
};

export function clampScore(score: number): number {
  return Math.min(
    LEARNING_CONFIG.maxScore,
    Math.max(LEARNING_CONFIG.minScore, score),
  );
}

/** Parse stored scores; anything missing or malformed gives an empty store. */
export function parseStore(raw: string | null): Record<WordKey, number> {
  if (raw === null) return {};
  try {
    const data = JSON.parse(raw) as Partial<FamiliarityStoreV1> | null;
    if (
      data === null ||
      typeof data !== "object" ||
      data.version !== 1 ||
      typeof data.scores !== "object" ||
      data.scores === null ||
      Array.isArray(data.scores)
    ) {
      return {};
    }
    const scores: Record<WordKey, number> = {};
    for (const [key, value] of Object.entries(data.scores)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        scores[key] = clampScore(Math.round(value));
      }
    }
    return scores;
  } catch {
    return {};
  }
}

export function createFamiliarityStore(deps: StoreDeps): FamiliarityStore {
  let scores: Record<WordKey, number> | undefined;
  const pending: LearningEvent[] = [];
  let timer: unknown;
  // scores of the current test's words before their first event
  let before: Record<WordKey, number> = {};

  function loaded(): Record<WordKey, number> {
    if (scores === undefined) {
      let raw: string | null = null;
      try {
        raw = deps.storage()?.getItem(LEARNING_CONFIG.storageKey) ?? null;
      } catch {
        raw = null;
      }
      scores = parseStore(raw);
    }
    return scores;
  }

  function applyTo(base: number, event: LearningEvent): number {
    return clampScore(base + LEARNING_CONFIG.deltas[event.kind]);
  }

  function getScore(key: WordKey): number {
    let score = loaded()[key] ?? LEARNING_CONFIG.defaultScore;
    for (const event of pending) {
      if (event.key === key) score = applyTo(score, event);
    }
    return score;
  }

  function flush(): void {
    if (pending.length === 0) return;
    const current = loaded();
    for (const event of pending) {
      current[event.key] = applyTo(
        current[event.key] ?? LEARNING_CONFIG.defaultScore,
        event,
      );
    }
    pending.length = 0;
    const data: FamiliarityStoreV1 = { version: 1, scores: current };
    try {
      deps.storage()?.setItem(LEARNING_CONFIG.storageKey, JSON.stringify(data));
    } catch {
      // quota / private mode: keep the scores in memory
    }
  }

  return {
    recordEvent(event) {
      if (!(event.key in before)) before[event.key] = getScore(event.key);
      pending.push(event);
    },
    getScore,
    hasScore(key) {
      return key in loaded() || pending.some((e) => e.key === key);
    },
    flush,
    startFlushTimer() {
      if (timer !== undefined) return;
      before = {};
      timer = deps.setInterval(flush, LEARNING_CONFIG.flushIntervalMs);
    },
    stopFlushTimer() {
      if (timer !== undefined) deps.clearInterval(timer);
      timer = undefined;
      flush();
    },
    getScoreChanges() {
      const out: Record<WordKey, ScoreChange> = {};
      for (const [key, value] of Object.entries(before)) {
        out[key] = { before: value, after: getScore(key) };
      }
      return out;
    },
    resetFamiliarity() {
      pending.length = 0;
      before = {};
      scores = {};
      try {
        deps.storage()?.removeItem(LEARNING_CONFIG.storageKey);
      } catch {
        // ignore
      }
    },
  };
}

const store = createFamiliarityStore({
  storage: () =>
    typeof localStorage === "undefined" ? undefined : localStorage,
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (handle) =>
    clearInterval(handle as ReturnType<typeof setInterval>),
});

let pageListeners = false;

function registerPageListeners(): void {
  if (pageListeners || typeof window === "undefined") return;
  pageListeners = true;
  window.addEventListener("pagehide", () => store.flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") store.flush();
  });
}

/** Queue an event; applied on the next flush. Dedupe is the caller's job. */
export function recordEvent(event: LearningEvent): void {
  registerPageListeners();
  store.recordEvent(event);
}

/** Score incl. pending deltas, clamped to [minScore, maxScore]. */
export function getScore(key: WordKey): number {
  return store.getScore(key);
}

/** Whether the word has a saved score or a pending event. */
export function hasScore(key: WordKey): boolean {
  return store.hasScore(key);
}

/** Apply pending deltas and write localStorage once. */
export function flush(): void {
  store.flush();
}

/**
 * Start the 10 s flush timer (test start); idempotent. Starting it while
 * stopped begins a new test for getScoreChanges.
 */
export function startFlushTimer(): void {
  registerPageListeners();
  store.startFlushTimer();
}

/** Stop the timer and flush (test end / restart). */
export function stopFlushTimer(): void {
  store.stopFlushTimer();
}

/** Score changes of the words with events since the test started. */
export function getScoreChanges(): Record<WordKey, ScoreChange> {
  return store.getScoreChanges();
}

/** Dev / testing: forget all scores and pending events. */
export function resetFamiliarity(): void {
  store.resetFamiliarity();
}

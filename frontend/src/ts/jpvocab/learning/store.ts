// Familiarity store API (contract). STUB: the scoring/sampling stream
// implements the bodies; signatures are fixed by SPEC.md.
import { LEARNING_CONFIG } from "./config";
import type { LearningEvent, WordKey } from "./types";

const pending: LearningEvent[] = [];

/** Queue an event; applied on the next flush. Dedupe is the caller's job. */
export function recordEvent(event: LearningEvent): void {
  pending.push(event);
}

/** Score incl. pending deltas, clamped to [minScore, maxScore]. */
export function getScore(_key: WordKey): number {
  return LEARNING_CONFIG.defaultScore;
}

/** Apply pending deltas and write localStorage once. */
export function flush(): void {
  pending.length = 0;
}

/** Start the 10 s flush timer (test start); idempotent. */
export function startFlushTimer(): void {
  // TODO scoring stream
}

/** Stop the timer and flush (test end / restart). */
export function stopFlushTimer(): void {
  flush();
}

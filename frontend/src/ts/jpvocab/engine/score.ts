/* oxlint-disable -- vendored jpvocab-engine, kept in its own style */
/** Per-token keystroke scoring for a sentence, built on createMatcher. */
import { createMatcher, type FeedResult, type Matcher } from "./matcher.js";
import type { Token } from "./types.js";

export interface WordScore {
  index: number;
  correct: number;
  incorrect: number;
  complete: boolean;
  /** correct / (correct + incorrect), 1 when nothing typed. */
  accuracy: number;
}

/** Score a single matcher's counters. */
export function scoreWord(m: Matcher, index = 0): WordScore {
  const s = m.state();
  const total = s.correct + s.incorrect;
  return {
    index,
    correct: s.correct,
    incorrect: s.incorrect,
    complete: s.complete,
    accuracy: total ? s.correct / total : 1,
  };
}

/** One matcher per token, with the current word pointer. Advance is up to the caller (e.g. on space or on complete). */
export interface SentenceSession {
  matchers: Matcher[];
  current: number;
  feed(key: string): FeedResult;
  /** Move to the next token; returns false at the end. */
  next(): boolean;
  scores(): WordScore[];
}

export function createSentenceSession(
  tokens: readonly Token[],
): SentenceSession {
  const matchers = tokens.map((t) => createMatcher(t.reading));
  const session: SentenceSession = {
    matchers,
    current: 0,
    feed(key) {
      const m = matchers[session.current];
      if (!m)
        return {
          accepted: false,
          kanaDone: "",
          pendingRomaji: "",
          complete: true,
        };
      return m.feed(key);
    },
    next() {
      if (session.current >= matchers.length - 1) {
        session.current = matchers.length;
        return false;
      }
      session.current++;
      return true;
    },
    scores: () => matchers.map((m, i) => scoreWord(m, i)),
  };
  return session;
}

import type { LearningEventKind } from "./types";

export const LEARNING_CONFIG = {
  storageKey: "jpvocab.familiarity.v1",
  minScore: 10,
  maxScore: 100,
  defaultScore: 50,
  deltas: { hint: 15, slow: 5, clean: -8 } satisfies Record<
    LearningEventKind,
    number
  >,
  /** first keystroke later than this after the word became active = slow */
  slowStartMs: 2500,
  /** longer than this = AFK, no slow event */
  slowDiscardMs: 30000,
  flushIntervalMs: 10000,
  /** sentence weight = (maxScore / 100) ** weightExponent */
  weightExponent: 2,
  /** a sentence's top word is forced to a blank from this score up */
  guaranteeBlankMinScore: 51,
} as const;

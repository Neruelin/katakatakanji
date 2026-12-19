import type { Token } from "../engine";

/** Dictionary form of a token: the key of its familiarity score. */
export type WordKey = string;

export type LearningEventKind = "hint" | "slow" | "clean";

export type LearningEvent = {
  kind: LearningEventKind;
  key: WordKey;
  /** test word index of the occurrence, for once-per-occurrence dedupe */
  wordIndex: number;
};

/** localStorage["jpvocab.familiarity.v1"] */
export type FamiliarityStoreV1 = {
  version: 1;
  scores: Record<WordKey, number>;
};

const KATAKANA_ONLY = /^[\u30A0-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]+$/;

export function wordKey(token: Token): WordKey {
  return token.lemma ?? token.surface;
}

/** Content words that get a familiarity score; katakana-only words never do. */
export function isTrackable(token: Token): boolean {
  if (!token.blankable) return false;
  if (token.pos === "punct" || token.pos === "particle") return false;
  return !KATAKANA_ONLY.test(token.surface);
}

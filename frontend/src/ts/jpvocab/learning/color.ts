// Familiarity color: tracked words with a score are tinted green (familiar)
// to red (unfamiliar), see the jpScored rules in test.scss.
import type { Token } from "../engine";
import { LEARNING_CONFIG } from "./config";
import { isTrackable, wordKey, type WordKey } from "./types";

export type ScoreLookup = {
  getScore: (key: WordKey) => number;
  hasScore: (key: WordKey) => boolean;
};

/**
 * Unfamiliarity of a token from 0 (min score) to 1 (max score), or undefined
 * for untracked tokens and tracked ones without a score yet.
 */
export function unfamiliarityOf(
  token: Token,
  lookup: ScoreLookup,
): number | undefined {
  if (!isTrackable(token)) return undefined;
  const key = wordKey(token);
  if (!lookup.hasScore(key)) return undefined;
  const { minScore, maxScore } = LEARNING_CONFIG;
  const ratio = (lookup.getScore(key) - minScore) / (maxScore - minScore);
  return Math.min(1, Math.max(0, ratio));
}

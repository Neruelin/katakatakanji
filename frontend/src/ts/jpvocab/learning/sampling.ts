// Sentence sampling (SPEC.md): weighted by the least familiar word, drawn
// without replacement within a test.
import type { Sentence, Token } from "../engine";
import { LEARNING_CONFIG } from "./config";
import { isTrackable, wordKey, type WordKey } from "./types";

export type ScoreOf = (key: WordKey) => number;

/** Highest score of the sentence's trackable tokens, default if none. */
export function sentenceMaxScore(
  tokens: readonly Token[],
  scoreOf: ScoreOf,
): number {
  let max: number | undefined;
  for (const token of tokens) {
    if (!isTrackable(token)) continue;
    const score = scoreOf(wordKey(token));
    if (max === undefined || score > max) max = score;
  }
  return max ?? LEARNING_CONFIG.defaultScore;
}

export function sentenceWeight(
  tokens: readonly Token[],
  scoreOf: ScoreOf,
): number {
  const score = Math.max(
    LEARNING_CONFIG.minScore,
    sentenceMaxScore(tokens, scoreOf),
  );
  return (score / 100) ** LEARNING_CONFIG.weightExponent;
}

/** Index drawn with probability weights[i] / sum; undefined if empty. */
export function weightedIndex(
  weights: readonly number[],
  random: () => number,
): number | undefined {
  let total = 0;
  for (const w of weights) total += w;
  if (weights.length === 0) return undefined;
  let r = random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i] as number;
    if (r < 0) return i;
  }
  return weights.length - 1;
}

/**
 * Weighted draw of a sentence not in `used` (adds it). When every sentence was
 * used, `used` is cleared and the draw is from the whole pool.
 */
export function drawSentence(
  sentences: readonly Sentence[],
  used: Set<string>,
  scoreOf: ScoreOf,
  random: () => number = Math.random,
): Sentence | undefined {
  let pool = sentences.filter((s) => !used.has(s.id));
  if (pool.length === 0) {
    used.clear();
    pool = [...sentences];
  }
  const index = weightedIndex(
    pool.map((s) => sentenceWeight(s.tokens, scoreOf)),
    random,
  );
  if (index === undefined) return undefined;
  const picked = pool[index] as Sentence;
  used.add(picked.id);
  return picked;
}

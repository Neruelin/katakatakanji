import { describe, expect, it } from "vitest";
import type { Sentence, Token } from "../../src/ts/jpvocab/engine";
import {
  drawSentence,
  sentenceMaxScore,
  sentenceWeight,
  weightedIndex,
} from "../../src/ts/jpvocab/learning/sampling";

function token(surface: string, blankable = true): Token {
  return {
    surface,
    reading: "よみ",
    pos: blankable ? "noun" : "particle",
    gloss: blankable ? "gloss" : null,
    lemma: null,
    jlpt: null,
    blankable,
  };
}

function sentence(id: string, ...surfaces: string[]): Sentence {
  return {
    id,
    level: "N5",
    text: surfaces.join(""),
    en: "",
    tokens: surfaces.map((s) => token(s, s !== "は")),
  };
}

const scores: Record<string, number> = { 駅: 100, 本: 10, 水: 50 };
const scoreOf = (k: string): number => scores[k] ?? 50;

describe("jpvocab sentence sampling", () => {
  it("weight = (max trackable score / 100)^2", () => {
    expect(sentenceMaxScore([token("本"), token("駅")], scoreOf)).toBe(100);
    expect(sentenceWeight([token("本"), token("駅")], scoreOf)).toBe(1);
    expect(sentenceWeight([token("水")], scoreOf)).toBe(0.25);
    // particles and katakana-only words are not tracked: default 50
    expect(
      sentenceWeight([token("は", false), token("テスト")], () => 100),
    ).toBe(0.25);
  });

  it("min weight is never zero", () => {
    expect(sentenceWeight([token("本")], scoreOf)).toBeCloseTo(0.01);
    expect(sentenceWeight([token("x")], () => 0)).toBeCloseTo(0.01);
  });

  it("weightedIndex follows the weights", () => {
    expect(weightedIndex([], () => 0)).toBeUndefined();
    expect(weightedIndex([1, 3], () => 0)).toBe(0);
    expect(weightedIndex([1, 3], () => 0.24)).toBe(0);
    expect(weightedIndex([1, 3], () => 0.26)).toBe(1);
    expect(weightedIndex([1, 3], () => 0.9999)).toBe(1);
  });

  it("draws without replacement, then refills", () => {
    const pool = [
      sentence("a", "駅"),
      sentence("b", "本"),
      sentence("c", "水"),
    ];
    const used = new Set<string>();
    const ids = [1, 2, 3].map(
      () => drawSentence(pool, used, scoreOf, () => 0.5)?.id,
    );
    expect(new Set(ids).size).toBe(3);
    expect(used.size).toBe(3);
    const next = drawSentence(pool, used, scoreOf, () => 0);
    expect(next?.id).toBe("a");
    expect([...used]).toEqual(["a"]);
  });

  it("favours unfamiliar sentences", () => {
    const pool = [sentence("hard", "駅"), sentence("easy", "本")];
    let seed = 1;
    const random = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let hard = 0;
    for (let i = 0; i < 2000; i++) {
      if (drawSentence(pool, new Set(), scoreOf, random)?.id === "hard") {
        hard++;
      }
    }
    // expected 1 / 1.01, about 99%
    expect(hard).toBeGreaterThan(1940);
    expect(hard).toBeLessThan(2000);
  });
});

import { describe, expect, it } from "vitest";
import type { BlankChoice, Token } from "../../src/ts/jpvocab/engine";
import {
  chooseBlanks,
  guaranteedBlankIndex,
  resetBlankCountdown,
} from "../../src/ts/jpvocab/state";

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

const sentence = [token("駅"), token("は", false), token("本"), token("水")];
const blanked = (choices: BlankChoice[]): boolean[] =>
  choices.map((c) => c.mode !== "normal");
const zero = (): number => 0;

describe("jpvocab guaranteed blank", () => {
  it("forces the top word from the threshold up", () => {
    const scores: Record<string, number> = { 駅: 40, 本: 70, 水: 60 };
    const scoreOf = (k: string): number => scores[k] ?? 50;
    expect(guaranteedBlankIndex(sentence, ["kanji"], scoreOf)).toBe(2);
    // interval 10, random 0: countdown 1, first content word blanks, gap 9
    resetBlankCountdown(10, zero);
    expect(
      blanked(chooseBlanks(sentence, 10, ["kanji"], zero, scoreOf)),
    ).toEqual([true, false, true, false]);
  });

  it("nothing forced below the threshold", () => {
    expect(guaranteedBlankIndex(sentence, ["kanji"], () => 50)).toBeUndefined();
    expect(guaranteedBlankIndex(sentence, ["kanji"], () => 51)).toBe(0);
  });

  it("ties go to the first token", () => {
    const scoreOf = (k: string): number => (k === "駅" ? 10 : 80);
    expect(guaranteedBlankIndex(sentence, ["kanji"], scoreOf)).toBe(2);
  });

  it("skips words without a usable blank kind, and katakana", () => {
    const noGloss = { ...token("本"), gloss: null };
    const scoreOf = (k: string): number => (k === "本" ? 90 : 60);
    expect(
      guaranteedBlankIndex([token("駅"), noGloss], ["english"], scoreOf),
    ).toBe(0);
    expect(
      guaranteedBlankIndex([token("テスト")], ["english"], () => 90),
    ).toBeUndefined();
  });

  it("interval off forces nothing", () => {
    resetBlankCountdown(0);
    expect(
      blanked(chooseBlanks(sentence, 0, ["kanji"], zero, () => 100)),
    ).toEqual([false, false, false, false]);
  });

  it("does not touch the countdown", () => {
    // interval 3, random 0: start countdown 1, gaps of 2 (3 - 1 jitter)
    const run = (scoreOf: (k: string) => number): boolean[] => {
      resetBlankCountdown(3, zero);
      return [1, 2].flatMap(() =>
        blanked(chooseBlanks(sentence, 3, ["kanji"], zero, scoreOf)).filter(
          (_, i) => i !== 1,
        ),
      );
    };
    expect(run(() => 50)).toEqual([true, false, true, false, true, false]);
    // 本 (2nd content word of each sentence) forced on top of the same rhythm
    const scoreOf = (k: string): number => (k === "本" ? 90 : 50);
    expect(run(scoreOf)).toEqual([true, true, true, false, true, false]);
  });
});

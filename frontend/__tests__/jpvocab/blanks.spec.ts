import { describe, expect, it } from "vitest";
import type { Token } from "../../src/ts/jpvocab/engine";
import { chooseBlanks, resetBlankCountdown } from "../../src/ts/jpvocab/state";

function token(surface: string, blankable = true): Token {
  return {
    surface,
    reading: "よみ",
    pos: blankable ? "noun" : "particle",
    gloss: blankable ? "gloss" : null,
    lemma: null,
    jlpt: blankable ? "N5" : null,
    blankable,
  };
}

// two content words and a particle
const sentence = [token("駅"), token("は", false), token("本")];

describe("jpvocab blanks", () => {
  it("counts the interval across sentences", () => {
    // random 0: the first blank on the first content word, no jitter
    const random = (): number => 0;
    resetBlankCountdown(3, random);
    const modes = [1, 2, 3].flatMap(() =>
      chooseBlanks(sentence, 3, ["kanji"], random)
        .filter((_, i) => i !== 1)
        .map((b) => b.mode !== "normal"),
    );
    // every second content word with a gap of 2 (3 - 1 jitter), carried over
    // the sentence ends
    expect(modes).toEqual([true, false, true, false, true, false]);
  });

  /** content word blank flags over three sentences, interval exact */
  function contentBlanks(interval: number): boolean[] {
    // random 0.99 would add +1 jitter: exact intervals must ignore it
    const random = (): number => 0.99;
    resetBlankCountdown(interval, random);
    return [1, 2, 3].flatMap(() =>
      chooseBlanks(sentence, interval, ["kanji"], random)
        .filter((_, i) => i !== 1)
        .map((b) => b.mode !== "normal"),
    );
  }

  it("interval 1 blanks every content word", () => {
    expect(contentBlanks(1)).toEqual([true, true, true, true, true, true]);
  });

  it("interval 2 blanks every other content word", () => {
    expect(contentBlanks(2)).toEqual([true, false, true, false, true, false]);
  });

  it("never blanks particles, and nothing with interval off", () => {
    resetBlankCountdown(1, () => 0);
    expect(chooseBlanks(sentence, 1, ["kanji"])[1]?.mode).toBe("normal");
    resetBlankCountdown(0);
    expect(
      chooseBlanks(sentence, 0, ["kanji"]).every((b) => b.mode === "normal"),
    ).toBe(true);
  });
});
